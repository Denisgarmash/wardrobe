import { useState } from 'react'
import { DEFAULT_SERVER_URL, serverBase } from '../../cutout/client'
import { useCutoutWork, useServerStatus } from '../../cutout/hooks'
import { startBulk, stopBulk } from '../../cutout/work'
import { patchSettings } from '../../db/settings'
import type { Item, Settings } from '../../domain/types'
import { things, uk } from '../../i18n/uk'
import { attempt } from '../attempt'
import { useToast } from '../toast'
import { ServerStatus } from './ServerStatus'

const s = uk.server

/** The cut-out server in settings: where it is, its key, whether it answers, and "cut out all". */
export function ServerRows({ settings, active }: { settings: Settings; active: Item[] }) {
  const toast = useToast()
  const status = useServerStatus()
  const { bulk } = useCutoutWork()
  const savedUrl = serverBase(settings.serverUrl)
  const savedKey = settings.serverKey ?? ''
  // What is being typed, until the field is left. After that the saved value is shown again.
  const [urlDraft, setUrlDraft] = useState<string | null>(null)
  const [keyDraft, setKeyDraft] = useState<string | null>(null)
  const url = urlDraft ?? savedUrl
  const key = keyDraft ?? savedKey

  async function saveUrl() {
    const next = serverBase(url)
    if (next !== savedUrl) await attempt(toast, () => patchSettings({ serverUrl: next === DEFAULT_SERVER_URL ? undefined : next }))
    setUrlDraft(null)
  }

  async function saveKey() {
    const next = key.trim()
    if (next !== savedKey) await attempt(toast, () => patchSettings({ serverKey: next || undefined }))
    setKeyDraft(null)
  }

  const waiting = active.filter((item) => item.cutoutStatus !== 'done').length

  return (
    <section className="server" aria-label={s.title}>
      <div className="set" style={{ borderBottom: 0 }}>
        <span>
          {s.title}
          <small>{s.hint}</small>
        </span>
      </div>
      <label>
        <div className="lbl">{s.url}</div>
        <input
          className="field"
          type="url"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={url}
          onChange={(e) => setUrlDraft(e.target.value)}
          onBlur={() => void saveUrl()}
        />
      </label>
      <label>
        <div className="lbl">{s.key}</div>
        <input
          className="field"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder={s.keyPlaceholder}
          value={key}
          onChange={(e) => setKeyDraft(e.target.value)}
          onBlur={() => void saveKey()}
        />
      </label>
      <ServerStatus status={status} />

      {savedKey && !bulk?.running && (
        <button type="button" className="set" disabled={waiting === 0} onClick={startBulk}>
          <span>
            {s.all}
            <small>{waiting === 0 ? s.allNone : s.allHint(things(waiting))}</small>
          </span>
          <span className="arr">›</span>
        </button>
      )}
      {bulk?.running && (
        <div className="set">
          <span>{s.progress(bulk.done + bulk.failed, bulk.total)}</span>
          <button type="button" className="btn sec small" onClick={stopBulk}>
            {s.stop}
          </button>
        </div>
      )}
      {bulk && !bulk.running && (
        <p className="progress" role="status">
          {bulk.error
            ? s.errors[bulk.error]
            : bulk.stopped
              ? s.stopped(bulk.done, bulk.total)
              : s.finished(bulk.done, bulk.failed)}
        </p>
      )}
    </section>
  )
}
