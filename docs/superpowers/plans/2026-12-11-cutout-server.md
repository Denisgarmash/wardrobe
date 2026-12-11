# Cut-out server: implementation plan

**Goal:** photos are cut out on the owner's home PC; the app talks to it over HTTPS on the home network and no longer runs a model on the phone.

**Spec:** `docs/superpowers/specs/2026-12-11-cutout-server-design.md`

**Architecture:** a small Node server in `server/` of this repository (plain `node:https`, no framework, no build step) with the remover behind an interface. The app gets a `src/cutout/` module: an HTTP client, a server-status store and a worker that cuts out one thing at a time. Everything under `src/bg/` goes away.

## Global constraints

- Server: Node 22 or newer, must run on Windows, tests with `node --test` and no installed packages.
- Address `https://pc.garderobchik.site:8787`; allowed origin `https://denisgarmash.github.io`.
- Photo limit 32 MiB; JPEG, PNG or WebP only.
- No secrets, home addresses or personal details in the repository.
- Every behaviour has a test that failed first.

## Review focus

1. A request with a wrong or missing key must never reach the remover.
2. A body larger than the limit must be refused without being held in memory.
3. The server being off must never block adding a thing or lose its photo.
4. A failed cut-out must leave the original photo and a plain message.
5. Old backups (with `bgRemoval` in settings) must still import.

## Tasks

### 1. Server: HTTP handler (`server/src/app.js`, `server/test/app.test.js`)

`createApp({ key, origin, remover, version, maxBytes?, maxWaiting? }) -> (req, res) => void`

- `GET /health` → 200 `{ ok: true, version }`; with an `Authorization` header also `keyOk: boolean`.
- `POST /cutout` → 200 `image/png`; 401 wrong or missing key; 415 not a JPEG, PNG or WebP (header and first bytes); 413 over the limit; 422 the remover could not process the photo; 503 too many waiting.
- `OPTIONS` → 204 with CORS headers for the allowed origin only.
- One photo in the remover at a time, the rest wait in order.
- `Remover = { remove(bytes: Buffer, mime: string): Promise<Buffer> }`.

### 2. Server: key, certificate, start (`key.js`, `cert.js`, `remover.js`, `index.js`, `start.bat`, `.env.example`, `README.md`)

- `loadOrCreateKey(file) -> { key, created }`: 32 random bytes, base64url.
- `daysLeft(pem, now) -> number`, `needsRenewal(pem | undefined, now, minDays = 30) -> boolean`.
- `legoArgs({ domain, email, path }) -> string[]` for lego v5: `run --accept-tos --email … --dns spaceship --domains … --path … --renew-days 30 --no-random-sleep`. Credentials `SPACESHIP_API_KEY`, `SPACESHIP_API_SECRET` come from `server/.env`.
- `index.js`: read `.env`, renew when needed, start HTTPS on 8787, print the key. A failed renewal with a still valid certificate is a warning, not a stop.
- `start.bat`: installs packages on first run, then `node src/index.js`.

### 3. App: client and status (`src/cutout/client.ts`, `src/cutout/status.ts`)

- `checkServer(url, key?) -> 'on' | 'off' | 'key'`, 4 s limit.
- `cutOut(url, key, photo) -> StoredImage`, throws `CutoutError` with `code: 'offline' | 'key' | 'photo' | 'server'`.
- Status store: checked on start, on return to the front, and every 30 s while a screen that shows it is open.
- Settings gain `serverUrl`, `serverKey`; `bgRemoval`, `bgModelConsent`, `cutoutDeaths`, `bgAutoDisabled` go.

### 4. App: cutting out (`src/cutout/work.ts`, screens)

- `cutOutItem(id)`: one at a time across the app; result re-encoded to WebP with transparency and stored with its thumbnail.
- Add: the thing is saved first; when the server is on, the cut-out follows in the background. Otherwise the thing waits (`pending`).
- Item: «Вирізати фон», status dot. Settings: address, key, status line, «Вирізати всім без фону» with progress and stop.
- A server or key failure stops a bulk run; a bad photo marks that thing failed and the run goes on.

### 5. Removal

`src/bg/`, `useCutoutQueue`, `ModelConsent`, `BgDisabledNotice`, the two packages, the model caches in `vite.config.ts`. `bg-engine*` and `bg-model*` caches are deleted at start. Backups: `bgRemoval` is no longer written and is ignored when read.

### 6. Checks

`npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `node --test` in `server/`, `npm audit`. CI runs the server tests too.
