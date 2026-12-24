import { useState } from 'react'
import { Crown } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import type { KingSettings } from '@shared/king'
import type { HarnessId } from '@shared/types'

export const field =
  'rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary'
export const primary =
  'rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40'
export const secondary =
  'rounded-lg border border-border px-3 py-2 text-xs hover:bg-accent disabled:opacity-40'

export function KingSettingsPanel() {
  const king = useAppStore((s) => s.king)
  const harnesses = useAppStore((s) => s.harnesses)
  const skills = useAppStore((s) => s.skills)
  const [edit, setEdit] = useState<KingSettings>()
  const [error, setError] = useState('')
  if (!king) return null
  const value = edit ?? king.settings
  const current = harnesses.find((h) => (value.harness ? h.id === value.harness : h.installed))
  return (
    <section className="space-y-3 text-xs">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Crown className="size-4 text-primary" /> King of the Monkeys
      </h2>
      <div className="space-y-3 rounded-xl border border-border bg-card p-4">
        <p className="text-muted-foreground">
          Assisted mode · Project access is read-only. Starting a workflow requires confirmation.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <label>
            Harness
            <select
              className={field + ' mt-1 w-full'}
              value={value.harness ?? ''}
              onChange={(e) =>
                setEdit({
                  ...value,
                  harness: (e.target.value as HarnessId) || undefined,
                  model: ''
                })
              }
            >
              <option value="">Automatic</option>
              {harnesses.map((h) => (
                <option key={h.id} value={h.id} disabled={!h.installed}>
                  {h.label}
                  {!h.installed ? ' · Not installed' : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            Model
            <input
              className={field + ' mt-1 w-full'}
              list="king-models"
              placeholder="CLI default"
              value={value.model}
              onChange={(e) => setEdit({ ...value, model: e.target.value })}
            />
          </label>
          <datalist id="king-models">
            {current?.models?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </datalist>
        </div>
        <label className="block">
          Custom instructions
          <textarea
            className={field + ' mt-1 w-full'}
            rows={3}
            placeholder="Describe your planning preferences…"
            value={value.instructions}
            onChange={(e) => setEdit({ ...value, instructions: e.target.value })}
          />
        </label>
        <details>
          <summary className="cursor-pointer">
            User skills · {value.skillIds.length} selected
          </summary>
          <div className="mt-2 max-h-40 overflow-auto">
            {skills
              .filter((s) => s.source === 'user')
              .map((s) => (
                <label className="flex gap-2 py-1" key={s.id}>
                  <input
                    type="checkbox"
                    checked={value.skillIds.includes(s.id)}
                    onChange={(e) =>
                      setEdit({
                        ...value,
                        skillIds: e.target.checked
                          ? [...value.skillIds, s.id]
                          : value.skillIds.filter((id) => id !== s.id)
                      })
                    }
                  />
                  {s.name}
                </label>
              ))}
          </div>
        </details>
        <p className="text-muted-foreground">
          External MCP servers are disabled to keep project access scoped.
        </p>
        {error && <p role="alert">{error}</p>}
        <button
          className={primary}
          disabled={!edit || king.busy}
          onClick={() =>
            void window.api
              .kingCommand(king.revision, { type: 'settings', settings: value })
              .then(() => {
                setEdit(undefined)
                setError('')
              })
              .catch((e) => setError(String(e)))
          }
        >
          Save King settings
        </button>
      </div>
    </section>
  )
}
