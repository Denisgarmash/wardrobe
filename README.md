# Wardrobe

A personal inventory of clothes and shoes: a photo grid with filters that shows what you own and where it lies. The interface is in Ukrainian.

Everything is stored on your device, in the browser's own database. There is no account and no server, and no photo is ever uploaded. The app installs to the home screen and works offline.

## What it does

- Add a thing from the camera or the gallery. Only the photo and the type are required.
- Optional fields: where it is stored, purpose (going out or home), colour (suggested from the photo), size, season, comment.
- Search and filter the grid by type, season, colour, place and purpose.
- Add your own types and places.
- Throw a thing away, and restore it from the archive.
- Cut the background out of photos with a small server on your own PC at home (see `server/README.md`, in Ukrainian). Without the server the app works the same, the photos just keep their background.
- Export the whole wardrobe to one zip file and import it on another device. Import replaces the current wardrobe.
- Light and dark themes.

## Run it

Needs Node 24.

```sh
npm install
npm run dev
```

## Check it

```sh
npm run typecheck
npm run lint
npm test          # unit and component tests
npm run e2e       # end-to-end tests against the production build (first run: npx playwright install chromium)
```

## Deploy

A push to `main` runs the checks, builds the app and publishes it to GitHub Pages (`.github/workflows/deploy.yml`). The app is served from `/wardrobe/`; change `base` in `vite.config.ts` and the paths in `index.html` if the repository has another name.

## Where things are

- `src/domain` holds the types, the catalogue of clothes and the filter logic.
- `src/db` holds storage: IndexedDB through Dexie.
- `src/media` compresses photos and suggests a colour.
- `src/cutout` talks to the cut-out server: its status and sending photos to it.
- `server` is the cut-out server for a home PC (Node).
- `src/backup` exports and imports.
- `src/ui` holds the screens and components.
- `src/i18n/uk.ts` holds every text the user sees.
- `docs/superpowers` holds the design and the implementation plan.

## Licence

AGPL-3.0-or-later. The cut-out server uses [@imgly/background-removal-node](https://github.com/imgly/background-removal-js), which is under the same licence.
