# tilheini.ch

Personal landing page of Til Heini. A static site: plain HTML, CSS and JavaScript modules,
no build step, no external requests, no cookies.

The page is the blueprint of a Kubernetes platform. Scrolling flies around a 3D paper model
that builds itself in eight areas of work (the "sync"), followed by the home cluster with its
repositories and live apps, experience, certifications and contact. All text lives in
`index.html`; the model is decoration on top.

## Run it locally

ES modules do not load from `file://`, so serve the folder with any static server:

```sh
npx http-server . -p 8080 -c-1     # or: python3 -m http.server 8080
```

Then open http://localhost:8080.

## Deploy

Copy the whole folder to any static host (GitHub Pages, Netlify, Cloudflare Pages, S3,
nginx, or an nginx container on a cluster) and point the domain at it. There is nothing
to compile. All paths are relative, so the site also works from a sub-folder. `build/`,
`LICENSES/` and this file do not need to be served.

Suggested caching: long cache for `fonts/` and `icons/`; short or no cache for `index.html`,
`css/site.css` and `js/`, including `js/vendor/`: the bundle keeps its name when it changes.

## Where things are

| Path | What it is |
| --- | --- |
| `index.html` | All content and copy. The eight skill areas are the `article.station` blocks; the home cluster is `section#cluster`. |
| `css/site.css` | Layout and look. Colours and fonts are the custom properties at the top. |
| `js/timeline.js` | The area table (`AREAS`) and the one number `t` that scroll position maps to (0 hero, 1 to 8 areas, 9 synced, 10 contact). |
| `js/main.js` | Page behaviour: scroll mapping, top bar, status block, plain view, pod demo. |
| `js/kit.js` | Small 3D toolkit: palette, the "printing" material, geometry batching, icon decals. |
| `js/world.js` | The 3D model: hub, eight areas, camera path, pods and their self-healing. |
| `js/vendor/three.bundle.min.js` | three.js r187, only the parts in use (see below). |
| `icons/` | Official Kubernetes icons used on the page and in the model. |
| `icons/tools/` | Tool logos, each in its own colours, all in the same 64 x 64 box (see below). |
| `fonts/` | Inter, one variable file with all weights (see "Type"). |
| `build/` | Not served: the entry file of the three.js bundle, the logo generator and the logo source files. |

### Changing content

- Text, tools and bullet points: edit `index.html`. Nothing else needs to change.
- The logos on a card: the `<div class="logos">` row at the top of its `.sheet`. The row of
  white logo tokens on the 3D sheet in front of each area comes from `logos` in `AREAS`
  (`js/timeline.js`); keep the two in step.
- The two quotes under the Swisscom entry are complete sentences from the reference letter,
  word for word and in German. Do not translate, shorten or reword them; to change them,
  copy other whole sentences from the letter.
- Links to the live apps and the repositories: `section#cluster` in `index.html`. A live
  app without a page to open (the game servers) is a `div.live-card.live-card-plain`.
  A private repository (`homeserver`) has no link, because visitors would get a 404.
- An area's order or name: keep `data-key` / `data-area` (1 to 8) in step with `AREAS`
  in `js/timeline.js` and the matching block in `js/world.js`. The number of areas is
  `AREAS.length`; the model lays out that many plates around the hub. The synced and contact
  sections carry `data-key` 9 and 10, and the wheel in the status block lists the areas too.
- Colours: `--sheet` (Kubernetes blue, `#326ce5`) and friends in `css/site.css`, and `PAL`
  in `js/kit.js` for the model.

### Type

- One typeface, Inter, shipped with the site as one variable file (`fonts/inter-var.woff2`,
  latin subset, weights 100 to 900 plus the optical-size axis, so large sizes switch to the
  display cut by themselves). Every device draws the same letters in the same place; no
  system font is used unless the file fails to load.
- Nothing is set in capitals: no `text-transform: uppercase`, and no monospace labels.
  Monospace is left for the two bits of terminal output only (the pod log line and the pod tip).
- Optical margins: large letters carry a gap on their left, so the name and the big headings
  are pulled left until their first stroke starts where the text below starts. The two
  numbers for the name (`.name span`) belong to the words "Til" and "Heini" in Inter;
  measure again if the name, the font or its weight changes.
- Arrows are drawn in CSS (`.arrow`), not typed as characters, so they look the same on
  every device and never turn into emoji.

### Layouts

- Wide screens: text cards on the left, model on the right.
- Phones and portrait windows ("stacked"): model on top, cards rise from below. The media
  query for this exists twice and must stay in step: in `css/site.css` and as `STACKED`
  in `js/main.js`. Labels in the model marked `minor` are left out in this layout.
- "Plain view" (button in the top bar): no scroll journey, everything as a normal page.
  It is the default for readers who prefer reduced motion, when WebGL 2 is missing, and
  when JavaScript is off.
- Phones: nothing may be wider than the screen, or the browser opens the page zoomed in.
  After a change, check widths from 320 to 430 px and also short heights (600 to 800 px) with
  device emulation (Playwright or the browser's developer tools). This list has to be empty:
  `[...document.querySelectorAll('h1,h2,h3,p,a,button')].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1)`.
  Comparing `scrollWidth` with `innerWidth` cannot fail, because the page clips what sticks out.
  Rules that size things by window height must not apply to portrait windows.

## Tool logos

Each file in `icons/tools/` is one tool's own logo in its own colours, cropped to the drawing
and centred in a 64 x 64 box so that all of them line up. On the cards they are plain images.
On the 3D model the same files are drawn onto white tiles and onto the white tokens in front
of each area (`loadIcon` in `js/kit.js`), so every colour reads on the blue sheet.

`build/make-logos.py` writes the files from the sources in `build/logos-src/`. It needs
Python 3 and nothing else:

```sh
python3 build/make-logos.py
```

To add a logo: put a clean SVG into `build/logos-src/`, add a line to `LOGOS` in the script
(label, the box of the drawing in the file's own units, size, and a brand colour if the file
has one colour only), run the script, then use `icons/tools/NAME.svg` in `index.html` and in
`AREAS`. Where each logo comes from is listed in `LICENSES/tool-logos.md`.

## Rebuilding the three.js bundle

Only needed to change the three.js version or to use more of it.

```sh
mkdir three-build && cd three-build
npm init -y && npm install three@0.187.0 esbuild
cp ../build/three-entry.js .
npx esbuild three-entry.js --bundle --format=esm --minify --target=es2020 \
  --legal-comments=inline --outfile=../js/vendor/three.bundle.min.js
```

If the code starts using another three.js class, add its name to `build/three-entry.js` first.

## Licences

- Site code and text: © Til Heini.
- three.js: MIT, see `LICENSES/three.js-MIT.txt`.
- Font: Inter (variable, latin subset, from Fontsource 5.3.1), SIL Open Font License 1.1,
  see `LICENSES/Inter-OFL.txt`.
- Icons: Kubernetes Icons Set from https://github.com/kubernetes/community/tree/master/icons,
  licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: files
  optimised with SVGO and given width and height attributes. Kubernetes is a registered
  trademark of The Linux Foundation.
- Tool logos: see `LICENSES/tool-logos.md` for the source and terms of each one. They name
  the tools Til works with; the names and logos belong to their owners.
