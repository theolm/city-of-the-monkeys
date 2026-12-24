import { isValidElement, memo, useMemo } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { splitMarkdownBlocks } from '@/lib/markdown/split-blocks'
import {
  CALLOUT_TYPES,
  remarkCallouts,
  type CalloutType
} from '@/lib/markdown/remark-callouts'
import { chatUrlTransform } from '@/lib/markdown/url-transform'
import { BlockLiveContext, MarkdownEnvContext } from './markdown-context'
import { CodeBlock } from './CodeBlock'
import { MermaidBlock } from './MermaidBlock'
import { MarkdownImage } from './MarkdownImage'
import { MarkdownLink } from './MarkdownLink'
import { Callout } from './Callout'

const REMARK_PLUGINS = [remarkGfm, remarkCallouts]
const CALLOUT_SET = new Set<string>(CALLOUT_TYPES)

function extractCodeText(children: React.ReactNode): string {
  if (typeof children === 'string') return children
  if (Array.isArray(children)) return children.map(extractCodeText).join('')
  if (isValidElement<{ children?: React.ReactNode }>(children)) {
    return extractCodeText(children.props.children)
  }
  return ''
}

const MARKDOWN_COMPONENTS: Components = {
  pre({ children }) {
    if (isValidElement<{ className?: string; children?: React.ReactNode }>(children)) {
      const className = children.props.className ?? ''
      const langMatch = /language-([^\s]+)/.exec(className)
      const lang = langMatch?.[1]
      const code = extractCodeText(children.props.children).replace(/\n$/, '')

      if (lang?.toLowerCase() === 'mermaid') {
        return <MermaidBlock code={code} />
      }
      return <CodeBlock code={code} lang={lang} />
    }
    return <pre>{children}</pre>
  },

  img({ src, alt, title }) {
    return <MarkdownImage src={src} alt={alt} title={title} />
  },

  a({ href, title, children }) {
    return (
      <MarkdownLink href={href} title={title}>
        {children}
      </MarkdownLink>
    )
  },

  blockquote({ children, ...rest }) {
    const rawCallout = (rest as Record<string, unknown>)['data-callout']
    if (typeof rawCallout === 'string' && CALLOUT_SET.has(rawCallout)) {
      return <Callout type={rawCallout as CalloutType}>{children}</Callout>
    }
    return <blockquote>{children}</blockquote>
  }
}

const MarkdownBlock = memo(function MarkdownBlock({
  source,
  live
}: {
  source: string
  live: boolean
}): React.JSX.Element {
  return (
    <BlockLiveContext.Provider value={live}>
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        urlTransform={chatUrlTransform}
        components={MARKDOWN_COMPONENTS}
      >
        {source}
      </ReactMarkdown>
    </BlockLiveContext.Provider>
  )
})

type ChatMarkdownProps = {
  content: string
  sessionId: string | null
  streaming?: boolean
}

/**
 * Rich chat Markdown renderer with top-level block memoization. Completed blocks stay
 * frozen while only the trailing block re-parses during streaming.
 */
export const ChatMarkdown = memo(function ChatMarkdown({
  content,
  sessionId,
  streaming = false
}: ChatMarkdownProps): React.JSX.Element {
  const blocks = useMemo(() => splitMarkdownBlocks(content), [content])
  const env = useMemo(() => ({ sessionId }), [sessionId])

  return (
    <MarkdownEnvContext.Provider value={env}>
      <div className="chat-prose">
        {blocks.map((block, index) => (
          <MarkdownBlock
            key={index}
            source={block}
            live={streaming && index === blocks.length - 1}
          />
        ))}
      </div>
    </MarkdownEnvContext.Provider>
  )
})
