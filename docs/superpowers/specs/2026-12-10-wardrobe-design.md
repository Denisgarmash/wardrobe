# Wardrobe — design

Date: 2026-12-10
Status: draft, waiting for the owner's approval

## Intent

The owner has a very large wardrobe and forgets what is in it and where each
thing lies. The app is a personal inventory of clothes and shoes: open it,
see everything you own as a grid of photos, narrow it down with filters, and
read where the thing is stored.

It is for the owner first. Friends may use it too: each friend opens the same
link, installs it, and keeps their own separate wardrobe on their own phone.

## Goals

- See all owned clothes and shoes as a photo grid, with search and filters.
- Know where each thing is stored.
- Add a thing in two taps, because the wardrobe is large and a slow form
  means the catalogue never gets filled.
- Mark a thing as thrown away, with a way to undo.
- Work with no server, no account and no cost. Work offline.
- Survive a phone change or a browser data wipe through a backup file.

## Non-goals (first version)

- Outfits, looks, "what to wear today", weather.
- Accounts, sync between devices, seeing another person's wardrobe.
- Virtual try-on.
- Recognising the type of a thing from the photo.
- Adding many things at once from the gallery.
- Any interface language other than Ukrainian.

## Anti-goals

- A photo or any wardrobe data leaving the device. Nothing is uploaded; the
  only network traffic is the app's own files and the background-removal
  model.
- An add flow that makes the user wait or fill in a long form.
- Losing data silently.

## Approaches

1. **Vite + React + TypeScript, static single-page app (chosen).** The app
   has no server side at all, so a plain static build is the natural fit:
   fast builds, PWA and offline through one plugin, free hosting anywhere.
2. **Next.js.** Familiar to the owner from another project, but its strength
   is the server side, which this app does not have. It would be used in
   static-export mode only, with extra complexity and no gain.
3. **No framework.** No dependencies, but the grid, filters and forms would
   take about twice as long to write by hand.

The owner chose a PWA over a native Android app (works on iPhones too,
shared by a link, no store) and local storage over a server (no cost, no
accounts, photos stay private). The framework choice is the designer's call.

## Decided by the owner

- PWA, everything stored locally on the device.
- Each thing has: photo, type, purpose (going out / home), colour, size,
  season, comment.
- Shoes are included.
- Women's / men's is selectable.
- A thing can be thrown away.
- The user can add their own types of things, beyond the built-in list.
- Background removal is included, done in the way described below.
- Two colour themes with a switch in settings: a light one (warm off-white)
  and a dark one (black). Both use the same orange accent, about `#ff7a1a`,
  for buttons, the "+" button and selected chips. The switch has three
  positions: auto (follows the phone), light, dark. The "auto" position is
  the designer's addition. Text on orange is dark, for contrast (designer's
  call). Reference mockup:
  `.superpowers/brainstorm/*/content/themes-v2.html`.
- One wardrobe is one person's.
- Size: about 300 things, up to 500 with jewellery. Jewellery is part of the
  wardrobe.
- The code lives in a public repository on the owner's GitHub account.

## The thing (item)

| Field | Notes |
|---|---|
| Photo | Required. Compressed on add (long side about 1280 px) plus a small thumbnail for the grid. |
| Cut-out photo | Optional, produced by background removal. |
| Type | Required. From a built-in list, grouped: tops, bottoms, dresses and skirts, outerwear, shoes, home and sleepwear, underwear, accessories, jewellery, other. The user can add their own types; these appear in a separate "own" group. |
| Purpose | Going out / home. Optional. |
| Colour | One of about 12 named colours. Suggested from the photo, the user corrects it. Optional. |
| Size | Free text ("M", "32/34", "43"), because clothes and shoes use different scales. Optional. |
| Season | Any of winter, spring, summer, autumn; several allowed. Optional. |
| Place | Where it is stored. Picked from the user's own list of places; a new place can be typed in right in the form. Optional. Designer's proposal, from the owner saying he forgets where things lie. |
| Comment | Free text. Optional. |
| State | Active or thrown away. |

Only photo and type are required. Everything else can be filled in later.

**Own types.** A new type can be typed in right in the add form, next to the
built-in ones, and is then offered like any other type, in filters too. Own
types are managed in settings: rename, delete. Deleting an own type moves its
things to the built-in type "other"; the things stay. Built-in types cannot
be renamed or deleted. Own types are part of the backup file. How own types
are stored and where they sit in the list is the designer's call.

Women's / men's is a setting of the wardrobe, not a field of the thing. It is
asked once on first launch, can be changed in settings, and decides which
types are offered (for example dresses and skirts). Changing it never hides
or alters things already saved. Designer's call: each person has their own
wardrobe, so asking it per thing would be an extra tap every time.

## Screens

**Wardrobe (home).** A grid of photos, newest first. Under each photo: type
and place. On top: a search box and filters for type, season, colour, place
and purpose. Filters combine (all must match). Search looks in the comment,
the type name and the place name. A counter shows how many things match. A
round "+" button adds a thing.

```
🔍 пошук…
[Тип ▾] [Сезон ▾] [Колір ▾] [Місце ▾] [На вихід|Домашнє]
48 речей

┌─────┐ ┌─────┐ ┌─────┐
│ 📷  │ │ 📷  │ │ 📷  │
└─────┘ └─────┘ └─────┘
 Худі    Джинси  Кроси
 шафа    комод   балкон

                    [ + ]
```

**Add.** Take a photo with the camera or pick one from the gallery, tap the
type, tap save: two taps after the photo. All types are visible on one
screen as chips under group headings, with the recently used ones first, so
there is no separate step for picking a group. Save is an explicit button,
not automatic on the type tap (designer's call: a wrong tap should not
create a thing). The optional fields are on the same screen below, collapsed out
of the way. After saving there is a "one more" button that goes straight
back to the camera. Place and purpose keep the last used values, because
things are usually photographed one shelf at a time.

**Thing.** The large photo, all fields, edit, and "Throw away". If a cut-out
exists, a toggle switches between the cut-out and the original photo for
this thing.

**Thrown away.** The archive of thrown-away things. Each can be restored or
deleted for good (with a confirmation). Thrown-away things never show in the
wardrobe grid.

**Settings.** Theme (auto / light / dark); women's / men's; own types (rename, delete); the list of places (add, rename, delete — a
deleted place is cleared from its things, the things stay); background
removal on or off; export and import; how much storage the app uses.

## Background removal

- Runs on the device, in the browser, with a ready-made library. No server.
- Never blocks adding: the thing is saved at once with the original photo,
  the cut-out is made in the background and replaces the picture in the grid
  when it is ready.
- The work queue survives closing the app: unfinished things are picked up
  on the next launch.
- The model is a download of tens of megabytes. It is fetched the first time
  it is needed, after the user agrees to the download, and is then kept for
  offline use.
- The model may be served from the app's own host or from a public CDN,
  whichever the host's file-size limits allow. Either way it is a download
  only; no photo is sent anywhere. Designer's call.
- If the cut-out is bad, one tap on the thing returns the original.
- A switch in settings turns it off entirely, for slow phones.
- If the library fails or the phone cannot run it, the thing simply keeps its
  original photo. No error screen.

## Storage and backup

- Things, places, settings and photos live in the browser's IndexedDB.
- On first launch the app asks the browser to keep its storage persistent.
- **Export** writes the whole wardrobe (data and photos, thrown-away things
  included) into one zip file the user can save or send anywhere.
- **Import** reads such a file and replaces the current wardrobe with it,
  after a confirmation that names how many things will be replaced. Merging
  two wardrobes is not supported.
- If things were added or changed and there was no export for 30 days, the
  app shows a small, dismissible reminder to make a backup.
- A failed save (for example, storage full) is shown to the user plainly and
  the thing stays in the form, so nothing is lost silently.

## Constraints

- Static files only, served over HTTPS. Hosted on GitHub Pages from the
  public repository (designer's call: free, and the repository is already
  there).
- Scale: built and tested for 1,000 things, twice the expected maximum.
  Export and import must work at that size on a phone without running out of
  memory. The owner's phone is assumed to be a recent Android; this was not
  confirmed.
- Installable to the home screen on Android and iPhone; works offline after
  the first load.
- Interface in Ukrainian. Phone first; must also be usable on a laptop.
- Lives in its own repository at `~/projects/wardrobe`, separate from the
  owner's other projects.
- The licence of the background-removal library must allow this use. The
  repository is public, so an AGPL library is acceptable; the app's own
  licence must then be compatible with it.

## Left to the builder

- The exact lists of types for women's and men's, and the colour palette.
- Libraries: IndexedDB wrapper, zip, PWA plugin, background removal, styling.
- How the colour is suggested from the photo.
- Compression format and exact sizes.
- Visual design, within the screens described above.
- Test approach: unit tests for storage, filters, export and import; a few
  end-to-end checks of the main flows.
