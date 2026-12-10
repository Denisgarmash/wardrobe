/**
 * Asks the browser not to evict the wardrobe when the device runs low on space.
 *
 * Browsers often refuse on a first visit and agree later, once the app is installed or used for a
 * while, so this is called on every start until it sticks.
 */
export async function ensurePersistent(): Promise<void> {
  try {
    const storage = navigator.storage
    if (!storage?.persisted || !storage.persist) return
    if (!(await storage.persisted())) await storage.persist()
  } catch {
    // Not being able to ask is not a reason to bother the user.
  }
}
