import { patchSettings } from '../../db/settings'
import type { WardrobeKind } from '../../domain/types'
import { uk } from '../../i18n/uk'

async function choose(kind: WardrobeKind) {
  await patchSettings({ kind })
  // Ask the browser not to evict the wardrobe when the device runs low on space.
  await navigator.storage?.persist?.().catch(() => false)
}

export function Onboarding() {
  return (
    <main className="screen centred">
      <h1>{uk.onboarding.title}</h1>
      <p className="muted">{uk.onboarding.hint}</p>
      <button type="button" className="btn pri" onClick={() => void choose('women')}>
        {uk.kinds.women}
      </button>
      <button type="button" className="btn pri" onClick={() => void choose('men')}>
        {uk.kinds.men}
      </button>
    </main>
  )
}
