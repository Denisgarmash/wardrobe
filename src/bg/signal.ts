// A way for the screens to tell the cut-out queue that another try is worthwhile, without holding the queue.

const listeners = new Set<() => void>()

export function onCutoutRetry(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Call after something made waiting or failed cut-outs worth another go: a request by hand, an import. */
export function requestCutoutRetry(): void {
  for (const listener of listeners) listener()
}
