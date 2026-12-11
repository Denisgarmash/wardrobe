import { useEffect, useRef, useState } from 'react'
import { DEFAULT_SERVER_URL, serverBase, usableAddress } from '../../cutout/client'
import { useCutoutWork, useServerStatus } from '../../cutout/hooks'
import { dismissBulk, startBulk, stopBulk } from '../../cutout/work'
import { awaitsCutout } from '../../db/items'
import { patchSettings } from '../../db/settings'
import type { Item, Settings } from '../../domain/types'
import { things, uk } from '../../i18n/uk'
import { attempt } from '../attempt'
import { useToast } from '../toast'
import { ServerStatus } from './ServerStatus'

const s = uk.server

/** A whole key is saved this long after the last keystroke, so a pasted one works without leaving the field. */
const KEY_SAVE_MS = 600
/** What the server's key looks like: 32 random bytes in base64url. Anything else may be a key half typed. */
const WHOLE_KEY = /^[A-Za-z0-9_-]{43}$/

/** The cut-out server in settings: where it is, its key, whether it answers, and "cut out all". */
export function ServerRows({ settings, active }: { settings: Settings; active: Item[] }) {
  const toast = useToast()
  const status = useServerStatus()
  const { bulk } = useCutoutWork()
  const savedUrl = serverBase(settings.serverUrl)
  const savedKey = settings.serverKey ?? ''
  // What is being typed, until it is saved. After that the saved value is shown again.
  const [urlDraft, setUrlDraft] = useState<string | null>(null)
  const [keyDraft, setKeyDraft] = useState<string | null>(null)
  const url = urlDraft ?? savedUrl
  const key = keyDraft ?? savedKey

  /** What is typed and not saved yet, for the moment the screen is left without the field losing focus. */
  const unsaved = useRef<{ url: string | null; key: string | null }>({ url: null, key: null })
  const keyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  function urlPatch(typed: string): Partial<Settings> | null {
    const next = serverBase(typed)
    return next === savedUrlRef.current ? null : { serverUrl: next === DEFAULT_SERVER_URL ? undefined : next }
  }

  function keyPatch(typed: string): Partial<Settings> | null {
    const next = typed.trim()
    return next === savedKeyRef.current ? null : { serverKey: next || undefined }
  }

  const savedUrlRef = useRef(savedUrl)
  const savedKeyRef = useRef(savedKey)
  useEffect(() => {
    savedUrlRef.current = savedUrl
    savedKeyRef.current = savedKey
  }, [savedUrl, savedKey])

  async function saveUrl() {
    if (unsaved.current.url === null) return
    const patch = urlPatch(unsaved.current.url)
    unsaved.current.url = null
    if (patch) await attempt(toast, () => patchSettings(patch))
    setUrlDraft(null)
  }

  /** Saves the key. The field keeps what was typed while it has the focus, so typing is not disturbed. */
  async function saveKey(done: boolean) {
    clearTimeout(keyTimer.current)
    if (unsaved.current.key === null) return
    const typed = unsaved.current.key
    const patch = keyPatch(typed)
    if (patch) await attempt(toast, () => patchSettings(patch))
    if (unsaved.current.key !== typed) return
    if (done) {
      unsaved.current.key = null
      setKeyDraft(null)
    }
  }

  // Leaving the screen with the back gesture takes the field away without a blur.
  useEffect(
    () => () => {
      clearTimeout(keyTimer.current)
      // The key is kept: leaving is the end of typing it. An address that was not confirmed is dropped:
      // the key would be sent to wherever the letters typed so far happen to point.
      const typedKey = unsaved.current.key
      const patch = typedKey === null ? null : keyPatch(typedKey)
      if (patch) void patchSettings(patch).catch(() => {})
      // The result of a finished run is for this visit only.
      dismissBulk()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const waiting = active.filter(awaitsCutout).length
  const refused = active.filter((item) => item.cutoutStatus === 'failed').length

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
          onChange={(e) => {
            // Saved only when the whole address is there: the key is sent to it.
            unsaved.current.url = e.target.value
            setUrlDraft(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void saveUrl()
          }}
          onBlur={() => void saveUrl()}
        />
      </label>
      {urlDraft === null && !usableAddress(savedUrl) && (
        <p className="progress" role="alert">
          {s.httpsOnly}
        </p>
      )}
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
          onChange={(e) => {
            unsaved.current.key = e.target.value
            setKeyDraft(e.target.value)
            clearTimeout(keyTimer.current)
            // A part of a key is not saved while it is being typed: it would be sent to the server as it is.
            if (WHOLE_KEY.test(e.target.value.trim())) keyTimer.current = setTimeout(() => void saveKey(false), KEY_SAVE_MS)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void saveKey(false)
          }}
          onBlur={() => void saveKey(true)}
        />
      </label>
      <ServerStatus status={status} />

      {savedKey && !bulk?.running && (
        <button type="button" className="set" disabled={waiting === 0} onClick={startBulk}>
          <span>
            {s.all}
            <small>{waiting > 0 ? s.allHint(things(waiting)) : refused > 0 ? s.allRefused(things(refused)) : s.allNone}</small>
          </span>
          <span className="arr">›</span>
        </button>
      )}
      {bulk?.running && (
        <div className="set">
          <span>{s.progress(bulk.done + bulk.failed, bulk.total)}</span>
          <button type="button" className="btn sec small" disabled={bulk.stopping} onClick={stopBulk}>
            {bulk.stopping ? s.stopping : s.stop}
          </button>
        </div>
      )}
      {bulk && !bulk.running && (
        <p className="progress" role="status">
          {bulk.error
            ? `${s.errors[bulk.error]} ${s.ended(bulk.done)}`
            : bulk.stopped
              ? s.stopped(bulk.done, bulk.total)
              : s.finished(bulk.done, bulk.failed)}
        </p>
      )}
    </section>
  )
}
