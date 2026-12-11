// Types for the tests of the app, which run the real handler.
import type { IncomingMessage, ServerResponse } from 'node:http'

export interface Remover {
  remove(bytes: Buffer, mime: string): Promise<Buffer>
}

export declare const MAX_PHOTO_BYTES: number
export declare function sniff(bytes: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | undefined
export declare function createApp(options: {
  key: string
  origin: string
  remover: Remover
  version: string
  maxBytes?: number
  maxDrain?: number
  maxWaiting?: number
  maxPixels?: number
  removeTimeoutMs?: number
  stuckWarnMs?: number
  log?: (line: string) => void
}): ((req: IncomingMessage, res: ServerResponse) => void) & {
  state(): { inLine: number; left: number; stuck: boolean }
}
