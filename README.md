# Layered Avatar Builder

Mobile first avatar builder in three stages, loaded by iframe inside a survey platform.

## Run

```
npm install
npm run dev        # http://localhost:5173/?etapa=1
npm run build      # type check + production build in dist/
```

## Assets (illustrator PNGs)

All PNGs go in `client/public/assets/layers/`, same canvas size, transparent background, each piece already in its final position.

File names:

| Pattern | Example | Meaning |
| --- | --- | --- |
| `categoria_pieza_color.png` | `cabello_largo_negro.png` | piece with a color variant |
| `categoria_pieza.png` | `fondo_playa.png` | piece without color variants |
| `categoria_pieza_color__parte.png` | `cabello_largo_negro__atras.png` | extra part at another depth |

Categories that take their color from skin (`cuerpo`, `cara`) use the skin tone id as color: `cuerpo_medio_tono2.png`.

Categories, labels, depth (`z`), stage and skin tones live in `assets.config.json`. After adding or renaming PNGs:

```
npm run manifest
```

It rebuilds `client/public/assets/manifest.json` and warns about wrong sizes or names.

`npm run placeholders` regenerates the temporary placeholder art (deletes the PNGs in the layers folder first).

## URL

`?etapa=1|2|3` opens a stage. The user ID and saving come in step 2.
