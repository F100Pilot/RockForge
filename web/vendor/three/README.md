# three.js (vendored)

`three.module.js` and `three.core.js` copied unchanged from the npm package `three`
**0.186.1** (https://threejs.org), MIT licence (`LICENSE`, from the same package). Checked
byte-for-byte against `npm pack three@0.186.1`.

Used only by the 3D note highway (`web/highway3d.js`, Partitura → "Pista 3D"), which imports
them on first use — so the rest of the UI never loads them, and the app works offline and
inside the standalone `.exe` (the PyInstaller spec walks `web/`). Served by
`GET /vendor/three/{name}`, which answers these two file names and nothing else.

`addons/` holds eleven of the package's add-ons (`examples/jsm/…`, unchanged, same version):
the bloom passes (`postprocessing/EffectComposer.js`, `RenderPass.js`, `UnrealBloomPass.js`,
`OutputPass.js`, `ShaderPass.js`, `MaskPass.js`, `Pass.js`), the shaders they import
(`shaders/CopyShader.js`, `LuminosityHighPassShader.js`, `OutputShader.js`) and
`environments/RoomEnvironment.js` — the highway's "Gráficos" glow and reflections. They import
`three` by name; `web/index.html`'s import map points it at `/vendor/three/three.module.js`.
Served by `GET /vendor/three/addons/{group}/{name}`, which answers only those eleven.

To update: replace every file from the same `npm pack three@<version>` and the LICENSE with it.
