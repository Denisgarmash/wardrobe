import { Loading } from '../components/Loading'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { patchSettings } from '../../db/settings'
import type { ThemeChoice, WardrobeKind } from '../../domain/types'
import { things, uk } from '../../i18n/uk'
import { BackupRows } from '../components/BackupRows'
import { SubScreen } from '../components/SubScreen'
import { formatBytes } from '../formatBytes'
import { useCustomTypes, useItems, usePlaces, useSettings } from '../hooks'

const THEMES: ThemeChoice[] = ['auto', 'light', 'dark']
const KINDS: WardrobeKind[] = ['women', 'men']

function Segmented<T extends string>(props: {
  options: T[]
  value: T | undefined
  label: (option: T) => string
  onChange: (option: T) => void
}) {
  return (
    <span className="seg">
      {props.options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={props.value === option}
          onClick={() => props.onChange(option)}
        >
          {props.label(option)}
        </button>
      ))}
    </span>
  )
}

/** How much space the app's data takes, when the browser can tell. */
function useStorageUsage(): number | undefined {
  const [usage, setUsage] = useState<number>()
  useEffect(() => {
    let alive = true
    void navigator.storage
      ?.estimate?.()
      .then((estimate) => {
        if (alive) setUsage(estimate.usage)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  return usage
}

export function Settings() {
  const settings = useSettings()
  const active = useItems('active')
  const discarded = useItems('discarded')
  const places = usePlaces()
  const customTypes = useCustomTypes()
  const usage = useStorageUsage()

  if (!settings || !active || !discarded || !places || !customTypes) return <Loading />

  const total = active.length + discarded.length

  return (
    <SubScreen title={uk.settings.title} back="/">
      <div className="set">
        <span>{uk.settings.theme}</span>
        <Segmented
          options={THEMES}
          value={settings.theme}
          label={(t) => uk.settings.themes[t]}
          onChange={(theme) => void patchSettings({ theme })}
        />
      </div>
      <div className="set">
        <span>{uk.settings.kind}</span>
        <Segmented
          options={KINDS}
          value={settings.kind}
          label={(k) => uk.kinds[k]}
          onChange={(kind) => void patchSettings({ kind })}
        />
      </div>
      <Link className="set" to="/settings/types">
        <span>
          {uk.settings.ownTypes}
          <small>{customTypes.map((t) => t.name).join(', ') || uk.settings.none}</small>
        </span>
        <span className="arr">›</span>
      </Link>
      <Link className="set" to="/settings/places">
        <span>
          {uk.settings.places}
          <small>{places.map((p) => p.name).join(', ') || uk.settings.none}</small>
        </span>
        <span className="arr">›</span>
      </Link>
      <div className="set">
        <span>
          {uk.settings.bg}
          <small>{uk.settings.bgHint}</small>
        </span>
        <button
          type="button"
          className="switch"
          role="switch"
          aria-checked={settings.bgRemoval}
          aria-label={uk.settings.bg}
          onClick={() => void patchSettings({ bgRemoval: !settings.bgRemoval, bgAutoDisabled: undefined, cutoutDeaths: 0 })}
        />
      </div>
      <Link className="set" to="/discarded">
        <span>
          {uk.settings.discarded}
          <small>
            {things(discarded.length)} · {uk.settings.discardedHint}
          </small>
        </span>
        <span className="arr">›</span>
      </Link>
      <BackupRows currentCount={total} />
      <div className="set" style={{ borderBottom: 0 }}>
        <span>
          {uk.settings.storage}
          <small>
            {things(total)}
            {usage !== undefined && ` · ${formatBytes(usage)}`}
          </small>
        </span>
      </div>
    </SubScreen>
  )
}
