# The film table (`/film`)

A trial page: every roll in the photo manifest is a canister on a dark table.
Static files like the rest of the site; no build step to serve it.

| Piece | Where |
| --- | --- |
| Page, styles | `film/index.html`, `assets/film/film.css` |
| State, motion, input | `assets/film/film.js` |
| Film strip shader | `assets/film/strip.js` |
| Props, canisters, light | `assets/film/table.js` |
| Depth of field, bloom, grain | `assets/film/post.js` |
| Opened photo | `assets/film/viewer.js` |
| Label and edge-print art | `assets/film/labels.js` |
| Models (camera, canisters, props), Blender side | `scripts/film/models.py` |
| Positions, camera, label colours | `assets/film/layout.json` (read by Blender too) |

New rolls in the manifest appear by themselves with a generated label. Add an
entry under `rolls` in `layout.json` to choose its design. `data.js` mirrors the
curation constants in `assets/js/portfolio.js`; keep them in sync.

## Preview

    python3 -m http.server 8000     # port 8000: the photo host's CORS allows only this one
    open http://localhost:8000/film/

## Rebuild the models

1. Serve the repo and open `/scripts/film/textures.html`. It draws the labels and
   film cells as JSON of PNG data URLs; save each to `<tex>/<name>.png`.
2. Get `wood_table_worn` (diff, nor_gl, arm; 2k JPG; CC0) from polyhaven.com as
   `<wood>/wood_table_worn_<map>.jpg`.
3. Run Blender 5.3 twice. Baking and rendering in one process crashes Cycles on Metal.

       blender -b --python scripts/film/build_scene.py -- --textures <tex> --wood <wood> --blend film-table.blend --export
       blender -b --python scripts/film/build_scene.py -- --textures <tex> --wood <wood> --blend film-table.blend --render still.png

`--look x,y,z,tx,ty,tz,fov` with `--render` checks a model from any angle. The camera follows
the proportions of a Nikon F3HP with our own lettering; canisters always read 36 EXP.
Printed art lives in `labels.js`; `ATLAS` in `models.py` mirrors `printAtlas()`.

The page works within the site's CSP: no inline scripts, no `blob:` URLs (so the
`.glb` carries no textures), no WASM decoders.
