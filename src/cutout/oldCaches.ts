/** The caches of the model that used to run on the phone itself. */
export function oldModelCaches(names: string[]): string[] {
  return names.filter((name) => /^bg-(engine|model)/.test(name))
}

/** Frees what the on-device model left behind: tens of megabytes of caches and its crash note. */
export async function removeOldModelLeftovers(): Promise<void> {
  try {
    localStorage.removeItem('wardrobe.cutting')
  } catch {
    // No storage, nothing to remove.
  }
  try {
    if (typeof caches === 'undefined') return
    for (const name of oldModelCaches(await caches.keys())) await caches.delete(name)
  } catch {
    // Housekeeping only: nothing depends on it.
  }
}
