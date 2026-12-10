/** The caches of the background-removal engine and model that belong to an older version of the library. */
export function staleBgCaches(names: string[], version: string): string[] {
  return names.filter((name) => /^bg-(engine|model)/.test(name) && !name.endsWith(`-${version}`))
}

/** Frees the tens of megabytes an older model would otherwise keep after the library was upgraded. */
export async function removeStaleBgCaches(): Promise<void> {
  try {
    if (typeof caches === 'undefined') return
    for (const name of staleBgCaches(await caches.keys(), __BG_VERSION__)) await caches.delete(name)
  } catch {
    // Housekeeping only: nothing depends on it.
  }
}
