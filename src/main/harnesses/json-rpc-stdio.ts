import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'

export type JsonRpcId = number | string

export type JsonRpcRequestMessage = {
  jsonrpc: '2.0'
  id: JsonRpcId
  method: string
  params?: unknown
}

export type JsonRpcNotificationMessage = {
  jsonrpc: '2.0'
  method: string
  params?: unknown
}

export type JsonRpcResponseMessage = {
  jsonrpc: '2.0'
  id: JsonRpcId
  result?: unknown
  error?: { code: number; message: string; data?: unknown }
}

type PendingCall = {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer?: ReturnType<typeof setTimeout>
}

export type JsonRpcStdioHandlers = {
  onNotification?: (method: string, params: unknown) => void
  onRequest?: (method: string, params: unknown) => Promise<unknown>
  onStderr?: (line: string) => void
  onExit?: (code: number | null, signal: NodeJS.Signals | null) => void
}

export class JsonRpcStdioClient {
  private readonly child: ChildProcessWithoutNullStreams
  private readonly pending = new Map<JsonRpcId, PendingCall>()
  private nextId = 1
  private closed = false
  private stderrTail: string[] = []

  constructor(
    executablePath: string,
    args: string[],
    options: { cwd: string; env: Record<string, string> },
    private readonly handlers: JsonRpcStdioHandlers = {}
  ) {
    this.child = spawn(executablePath, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ['pipe', 'pipe', 'pipe']
    })

    const stdoutReader = createInterface({ input: this.child.stdout })
    stdoutReader.on('line', (line) => {
      const trimmed = line.trim()
      if (!trimmed) return
      this.handleLine(trimmed)
    })

    const stderrReader = createInterface({ input: this.child.stderr })
    stderrReader.on('line', (line) => {
      this.stderrTail.push(line)
      if (this.stderrTail.length > 40) {
        this.stderrTail.shift()
      }
      this.handlers.onStderr?.(line)
    })

    this.child.on('error', (error) => {
      this.failAllPending(new Error(`Failed to start process: ${error.message}`))
    })

    this.child.on('exit', (code, signal) => {
      this.closed = true
      const tail = this.stderrTail.slice(-6).join('\n').trim()
      const suffix = tail ? `\n${tail}` : ''
      this.failAllPending(
        new Error(`Process exited (code=${code ?? 'null'}, signal=${signal ?? 'null'})${suffix}`)
      )
      this.handlers.onExit?.(code, signal)
    })
  }

  get isClosed(): boolean {
    return this.closed
  }

  get recentStderr(): string {
    return this.stderrTail.slice(-8).join('\n').trim()
  }

  request<T = unknown>(method: string, params?: unknown, timeoutMs = 120_000): Promise<T> {
    if (this.closed) {
      return Promise.reject(new Error(`Cannot send '${method}': transport is closed`))
    }
    const id = this.nextId++
    const message: JsonRpcRequestMessage = {
      jsonrpc: '2.0',
      id,
      method,
      ...(params !== undefined ? { params } : {})
    }

    return new Promise<T>((resolve, reject) => {
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              this.pending.delete(id)
              reject(new Error(`RPC request '${method}' timed out after ${timeoutMs}ms`))
            }, timeoutMs)
          : undefined

      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timer
      })

      this.writeLine(message)
    })
  }

  notify(method: string, params?: unknown): void {
    if (this.closed) return
    const message: JsonRpcNotificationMessage = {
      jsonrpc: '2.0',
      method,
      ...(params !== undefined ? { params } : {})
    }
    this.writeLine(message)
  }

  async dispose(): Promise<void> {
    if (this.closed) return
    this.closed = true
    this.failAllPending(new Error('Transport disposed'))
    try {
      this.child.stdin.end()
    } catch {
      // ignore
    }
    this.child.kill('SIGTERM')
    await new Promise<void>((resolve) => {
      const killTimer = setTimeout(() => {
        try {
          this.child.kill('SIGKILL')
        } catch {
          // ignore
        }
        resolve()
      }, 1_500)
      this.child.once('exit', () => {
        clearTimeout(killTimer)
        resolve()
      })
    })
  }

  private writeLine(payload: unknown): void {
    if (this.closed || !this.child.stdin.writable) return
    this.child.stdin.write(`${JSON.stringify(payload)}\n`)
  }

  private handleLine(line: string): void {
    let parsed: Record<string, unknown>
    try {
      const raw = JSON.parse(line)
      if (typeof raw !== 'object' || raw === null) return
      parsed = raw as Record<string, unknown>
    } catch {
      // Ignore non-JSON log lines emitted on stdout
      return
    }

    const hasId = 'id' in parsed && (typeof parsed.id === 'number' || typeof parsed.id === 'string')
    const hasMethod = typeof parsed.method === 'string'

    if (hasId && !hasMethod) {
      // Response to our request
      const id = parsed.id as JsonRpcId
      const pending = this.pending.get(id)
      if (!pending) return
      this.pending.delete(id)
      if (pending.timer) clearTimeout(pending.timer)

      if ('error' in parsed && parsed.error && typeof parsed.error === 'object') {
        const err = parsed.error as { code?: number; message?: string }
        pending.reject(new Error(err.message || `RPC error (${err.code ?? 'unknown'})`))
      } else {
        pending.resolve(parsed.result)
      }
      return
    }

    if (hasId && hasMethod) {
      // Incoming request from server (e.g. permission approval)
      const id = parsed.id as JsonRpcId
      const method = parsed.method as string
      const params = parsed.params
      if (!this.handlers.onRequest) {
        this.writeLine({
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not handled: ${method}` }
        })
        return
      }
      void this.handlers
        .onRequest(method, params)
        .then((result) => {
          this.writeLine({ jsonrpc: '2.0', id, result })
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err)
          this.writeLine({
            jsonrpc: '2.0',
            id,
            error: { code: -32000, message }
          })
        })
      return
    }

    if (hasMethod) {
      // Notification
      this.handlers.onNotification?.(parsed.method as string, parsed.params)
    }
  }

  private failAllPending(error: Error): void {
    for (const [, call] of this.pending) {
      if (call.timer) clearTimeout(call.timer)
      call.reject(error)
    }
    this.pending.clear()
  }
}
