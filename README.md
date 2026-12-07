# Layered Avatar Builder

Mobile first avatar builder in three stages, loaded by iframe inside a survey platform.

## Run

```
npm install
npm run dev        # http://localhost:5173/?etapa=1
npm run build      # type check + production build in dist/
```

## Assets (illustrator PNGs)

The artwork is not stored in this repository. All PNGs share one canvas size, transparent background, each piece already in its final position. Import the illustrator's folder with:

```
npm run import -- "<folder with PNGs>"
npm run manifest
```

The import copies the files into `client/public/assets/layers/` using the naming below; the mapping rules from the illustrator's file names are in `assets.config.json` under `import`.

File names:

| Pattern | Example | Meaning |
| --- | --- | --- |
| `categoria_pieza_color.png` | `cabello_largo_negro.png` | piece with a color variant |
| `categoria_pieza.png` | `fondo_playa.png` | piece without color variants |
| `categoria_pieza_color__parte.png` | `cabello_largo_negro__atras.png` | extra part at another depth |

Categories with `colorFrom` take their color from another category (for example skin tones): `cuerpo_base_tono2.png`. Categories marked `fixed` are always drawn and get no tab.

Categories, labels, depth (`z`), stage and skin tones live in `assets.config.json`. After adding or renaming PNGs:

```
npm run manifest
```

It rebuilds `client/public/assets/manifest.json` and warns about wrong sizes or names.

## URL

`?etapa=1|2|3` opens a stage. The user ID and saving come in step 2.
