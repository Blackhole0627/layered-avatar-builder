# Layered Avatar Builder

Mobile first avatar builder plus a short personality test, in three stages, loaded by iframe inside a survey platform. Each user's avatar, answers and progress are saved on the server by the user ID in the URL, so they can leave and come back. At the end the result is shown and the avatar is available as a PNG for download and sharing.

## Run

```
npm install
npm run build      # type check + production build in dist/
npm start          # server on http://127.0.0.1:3000/?id=demo
npm run dev        # client only with hot reload (no saving)
```

Requires Node 24 (uses the built-in `node:sqlite`).

## URL

| Parameter | Meaning |
| --- | --- |
| `id` | User ID from the host platform (required). Letters, numbers and `. _ @ -`, up to 100 characters. The name can be changed with `ID_PARAM`. |
| `etapa` | `1`, `2` or `3`: runs only that stage (avatar pieces + its questions). Without it, all stages run in a row. |

Example: `https://<domain>/?id=12345&etapa=2`

`?id=demo` starts from zero on every visit (it creates a new `demo-…` user each time), for demos and tests.

## Messages to the host page

When embedded, the app sends `postMessage` events to the parent window:

| `type` | Extra fields | When |
| --- | --- | --- |
| `ready` | `stage` | the app loaded |
| `stage-complete` | `stage` | the user finished a stage (avatar + questions saved) |
| `complete` | `result`, `avatarUrl` | the result screen is shown |

All messages carry `source: 'avatar'`.

## API

| Route | |
| --- | --- |
| `GET /api/session/<id>` | saved avatar, answers, progress, missing questions, result |
| `PUT /api/session/<id>` | save changes (`avatar`, `answers`, `progress`); returns the same as GET |
| `GET /api/test` | questions without scoring data |
| `GET /avatar/<id>.png` | final avatar PNG (`?download=1` to download) |

The scoring matrix stays on the server. The result is recalculated whenever an answer changes and is shown only when all questions are answered.

## Content (kept out of the repo)

- `content/test.json`: questions, options with their personality code, personalities and tie-break order. See `content/test.example.json` for the format.
- Artwork: imported with `npm run import -- "<folder>"` and `npm run manifest` (below).
- Answer images: `npm run test-images -- "<folder>"` converts them to WebP. Name them `p1_a.png`, `p1_b.png`... (`p1.png` for an image on the question itself).

## Assets (illustrator PNGs)

All PNGs share one canvas size, transparent background, each piece already in its final position. Import the illustrator's folder with:

```
npm run import -- "<folder with PNGs>"
npm run manifest
```

The import copies the files into `client/public/assets/layers/` using the naming below; the mapping rules from the illustrator's file names are in `assets.config.json` under `import`.

| Pattern | Example | Meaning |
| --- | --- | --- |
| `categoria_pieza_color.png` | `cabello_largo_negro.png` | piece with a color variant |
| `categoria_pieza.png` | `fondo_playa.png` | piece without color variants |
| `categoria_pieza_color__parte.png` | `cabello_largo_negro__atras.png` | extra part at another depth |

Categories with `colorFrom` take their color from another category (for example skin tones): `cuerpo_base_tono2.png`. Categories marked `fixed` are always drawn and get no tab. Categories, labels, depth (`z`), stage and skin tones live in `assets.config.json`.

## Server

One-time setup on Ubuntu 24.04 (Node 24, Caddy with automatic HTTPS, firewall, swap, daily database backups):

```
scp deploy/setup.sh root@<ip>:
ssh root@<ip> bash setup.sh <domain>
```

Deploy (builds locally and restarts the service):

```
DEPLOY_HOST=root@<ip> SSH_KEY=~/.ssh/<key> bash deploy/deploy.sh
```

Settings go in `/opt/avatar/avatar.env` on the server:

| Variable | Default | |
| --- | --- | --- |
| `ID_PARAM` | `id` | name of the user ID parameter in the URL |
| `FRAME_ANCESTORS` | (none) | if set, only these origins may embed the app |

Data lives in `/var/lib/avatar/avatar.db`; backups in `/var/lib/avatar/backups/`.
