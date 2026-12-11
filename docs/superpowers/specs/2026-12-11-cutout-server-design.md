# Cut-out server on the home PC: design

## Why

Background removal inside the phone browser is too heavy: the app froze and
went blank on a Galaxy Z Fold 7. The owner has a strong Windows PC at home and
is fine with starting a server there only when adding new things.

## Goals

- Photos are cut out on the PC, at full model quality, in a few seconds.
- The app shows whether the server is reachable right now.
- The wardrobe works exactly as before when the server is off: adding,
  browsing, backup. Only cutting out waits.
- Nothing leaves the home network. No third-party tunnel, no account.

## Non-goals

- Access from outside the home Wi-Fi.
- Autofill from the photo and plain-language search. They come next, on the
  same server, each with its own design.

## Anti-goals

- A set-up step on every start (QR code, new address).
- The phone freezing or the app dying because of a cut-out.

## Approaches

1. Own domain and a real certificate (chosen by the owner). `pc.garderobchik.site`
   has a public DNS record that points to the PC's home address. The server
   serves HTTPS with a Let's Encrypt certificate obtained through a DNS
   challenge, so nothing is opened to the internet. Stable address, no third
   party in the data path.
2. Plain HTTP to the home address under Chrome's Local Network Access
   permission. Simplest, but not confirmed on the owner's Chrome and fails
   closed on other browsers. Kept as a fallback only.
3. A tunnel (Cloudflare, ngrok, Tailscale). Rejected: a third party in the
   path, and either a new address per start or an extra app on the phone.

## How it works

### Server (`server/` in this repository, Node, Windows)

- `start.bat`: renews the certificate when fewer than 30 days are left, then
  starts the server. One double-click.
- Certificate: `lego` with the Spaceship DNS provider, for
  `pc.garderobchik.site`. The Spaceship API key and secret live in
  `server/.env` on the PC only, never in the repository.
- `GET /health`: answers `{ ok, version }`. No key needed.
- `POST /cutout`: body is the photo (JPEG, PNG or WebP, at most 32 MiB),
  header `Authorization: Bearer <key>`. Answers a PNG with transparency.
  One photo at a time; the rest wait in line.
- The key is a random string made on first start and printed in the console.
  The owner types it into the app once.
- CORS allows only the app's address. The server answers only requests whose
  key matches; a wrong key gets 401.
- Model: the full-quality model of `@imgly/background-removal-node`, on the
  processor. Builder's call; may move to the graphics card later.

### App

- Settings: server address (prefilled `https://pc.garderobchik.site:8787`),
  key, and a status line: «Сервер на зв'язку» / «Сервер не відповідає».
- The status is checked when the app opens, when it comes back to the front,
  and every 30 seconds while Settings, Add or an item is open.
- A small status dot is shown on the Add screen and on an item.
- Adding a thing with the server on: the photo is saved at once, the cut-out
  arrives in the background and replaces the picture.
- Adding with the server off: the thing is saved with its original photo and
  marked as waiting.
- Item screen: «Вирізати фон». Settings: «Вирізати всім без фону», with
  progress and a stop button.
- Failures (server off, wrong key, bad photo) show a plain message and leave
  the original photo in place.

### Removed from the app

The on-device model, its worker, download consent, the cut-out queue with its
crash recorder, the model caches and the two packages behind them. Old model
caches are deleted on first start of the new version.

## Constraints and risks

- The PC needs a fixed home address (a reservation in the router).
- Some routers refuse public names that point to home addresses. If the
  owner's router does, the fix is a router setting or a private DNS on the
  phone; this is checked first, before the rest is built.
- Chrome may ask once for permission to reach the local network.
- The server is Windows-only code tested on the owner's PC by the owner;
  its logic is covered by tests that run anywhere.

## Left to the builder

Port, file layout, queue size, exact wording of messages, test structure.
