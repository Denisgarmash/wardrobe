/// <reference lib="webworker" />
// Runs the background-removal model off the main thread, so the app stays responsive while it works.

export interface RemoveRequest {
  id: number
  bytes: ArrayBuffer
  mime: string
}

export type RemoveResponse = { id: number; bytes: ArrayBuffer; mime: string } | { id: number; error: string }

self.onmessage = async (event: MessageEvent<RemoveRequest>) => {
  const { id, bytes, mime } = event.data
  try {
    // Loaded on first use: the library and its model are large and many sessions never need them.
    const { removeBackground } = await import('@imgly/background-removal')
    const result = await removeBackground(new Blob([bytes], { type: mime }), {
      model: 'isnet_quint8',
      output: { format: 'image/webp', quality: 0.9 },
    })
    const out = await result.arrayBuffer()
    const response: RemoveResponse = { id, bytes: out, mime: result.type || 'image/webp' }
    self.postMessage(response, { transfer: [out] })
  } catch (e) {
    const response: RemoveResponse = { id, error: e instanceof Error ? e.message : String(e) }
    self.postMessage(response)
  }
}
