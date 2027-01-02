# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`@wonderlandengine/react-ui`: a custom React renderer (via `react-reconciler`) that draws UI into the
Wonderland Engine scene graph instead of the DOM. Yoga (`yoga-layout`) computes flexbox layout; the
renderer turns layout results into Wonderland `Object3D`s with mesh/text components.

Layout:

- `packages/react-ui/` — the published library and the only npm workspace (all source and tests
  live here).
- `examples/demo/` — one standalone npm project (own lockfile; **not** a workspace, removed in
  c5c45ba; don't re-add it) holding five Wonderland Editor projects that consume the library via
  `file:../../packages/react-ui` and share `assets/`, `static/`, `cache/` and `js/react-ui.tsx`:
  `ReactUi_worldspace.wlp`, `ReactUi_screenspace.wlp` (perspective, with VR) and
  `ReactUi_orthographic_worldspace.wlp`, `ReactUi_orthographic_screenspace.wlp` (orthographic
  view, orbital camera, UI pipelines with depth function `always`), plus
  `ReactUi_worldspace_physx.wlp` (world space with PhysX enabled). `react-ui.tsx` gives the
  panel a fixed size in screen space, because there the root spans the canvas.
  - Each project has its own entry point, `entries/<name>/index.js`, outside the components'
    source path `js/`: the Editor rewrites the `wle:auto-*` blocks of an entry point inside `js/`
    for whichever project it packages. It also regenerates an unused `js/index.js` component
    index on every package run (gitignored).
  - `npm run build:wl` packages all five into `deploy/<name>/`; `build:wl:<name>` packages one.
  - `wonderland-editor` is the bin of the project's own `@wonderlandengine/cli` devDependency,
    which then locates the installed `WonderlandEditor`.
  - The projects are in Wonderland Engine 1.6.1 format, matching `@wonderlandengine/api` 1.6.x.
    To upgrade them, open each `.wlp` in the Editor window and save it (File > Save): packaging
    and `--windowless` runs migrate the project only in memory and never write it back.

## Commands

From the repo root:

- `npm run bootstrap` — install the library workspace (does not install the examples).
- `npm run build` — `tsc` the library into `packages/react-ui/dist`.
- `npm run test:unit` — the library's unit tests; `npm run test:types` — the JSX type tests.
- `build:examples` (runs the demo's `build:wl`) and `update-reactui` run inside `examples/demo`
  via `npm --prefix`; `build-all`, `build:dev` and `build-all:dev` chain them after the library
  build. They need the demo installed first (`npm --prefix examples/demo ci`).

To build an example (same order as `.github/workflows/github-pages.yml`): root `npm run
bootstrap` and `npm run build`, then inside `examples/demo` `npm run bootstrap` and `npm run build:wl` (or `build:wl:<name>`).

From `packages/react-ui/`:

- `npm run test:unit` — Vitest (happy-dom), runs `test/unit/**/*.test.ts`.
- Single file: `npx vitest run test/unit/utils.test.ts`; single test: add `-t "<test name>"`.
- `npm run test:unit:watch`, `npm run watch` (tsc watch).
- `npm run test:ci` — build + unit tests.

The tests need Node `^20.19.0 || >=22.12.0` (vite 7 via vitest 3; happy-dom 18 needs >=20).
CI (`.github/workflows/npm-build.yml`) runs `npm ci`, `npm run build`, `npm run test:types` and
`npm run test:unit` on Node 22. The
GitHub Pages workflow packages `examples/demo/ReactUi_worldspace.wlp` with the editor Docker image and runs
`npm run test:e2e` against it before deploying.

`web-test-runner.config.js` exists (symlinks the Wonderland `deploy` folder, looks for
`test/**/*.test.js`), but there is no script for it and no such tests currently.

Browser tests (Playwright, `test/e2e/`) run every demo project packaged into
`examples/demo/deploy/<name>`, each as a Playwright project named `<name>` on its own port
(`--project=<name>` selects one), in headless Chromium with software WebGL (SwiftShader): they click **Add Item**/**Remove** on the canvas and
check Wonderland's live scene, plus visual regression tests against the baselines in
`test/e2e/__screenshots__` (`<name>-*.png`; one shared set for every OS; up to 100 differing
pixels allowed). The click tests are `fixme` for `orthographic_worldspace`: the components'
`Cursor` casts rays as if the view were perspective (WonderlandEngine/components#77).
They cover desktop interactions, not WebXR. From the repo root, with Node 20+ and a signed-in
Wonderland Editor installed:

```sh
npm ci
npm run build
npm --prefix examples/demo ci
npm --prefix examples/demo run build:wl
npx playwright install chromium
npm run test:e2e
```

- Rebuild the library and repackage the example after changing source. If the CLI can't find the
  Editor, set `WONDERLAND_EDITOR_PATH` to its executable.
- Only packaging needs the Editor: to test an existing package, set `WLE_DEPLOY_DIR` to the
  directory containing its `index.html` and `WLE_PROJECT` to its name (default `worldspace`; the
  GitHub Pages workflow does this and only deploys if the tests pass).
- The PhysX project needs its Cursors' `rayCastMode` set to `physx`: with PhysX enabled,
  `ReactUi` (`rayCastMode` auto) creates a PhysX collider that a collision-mode Cursor misses.
- **When a visual change is intended**, run `npm run test:e2e:update`, check the new images in
  `test/e2e/__screenshots__`, and commit them.
- Under SwiftShader, Wonderland keeps its loading screen until the canvas is resized, so the
  tests briefly resize the viewport and hide the HTML VR button before capturing.

Root `package.json` has an npm 12 `allowScripts` policy (dependency install scripts are blocked
unless listed): `esbuild` allowed by name, `fsevents` denied. Manage it with
`npm install-scripts ls|approve|deny|prune`.

## Architecture

Nearly all logic is in `packages/react-ui/js/renderer.ts`:

- **`ReactUiBase`** (abstract Wonderland `Component`) — users subclass it, implement `render()`
  returning JSX, and attach it to an object. `render()` must wrap its tree in
  `<MaterialContext.Provider value={this}>` (as both examples do); `ReactUiBase` does not provide
  it, and without it panels get no material and `Image` throws. Overrides of `init`, `start`,
  `update`, `onActivate` or `onDeactivate` must call `super` (`start()` is async:
  `await super.start()`). Editor properties: `space` (world/screen), the three base materials
  (`textMaterial`, `panelMaterial`, `panelMaterialTextured`), `width`/`height` (Yoga root size and
  initial world-space collider size; overwritten from the canvas in screen space), `scalingMode`
  (`ScalingType`) with `manualWidth`/`manualHeight` (screen space only), `rayCastMode`
  (auto/collision/physx; see `_usePhysx()`), `collisionGroup`.
  `start()` loads Yoga asynchronously (`initializeRenderer()`), then mounts the tree.
  `update()` calls `updateLayout()` only when `needsUpdate` is set.
- **Screen space** reparents the component's object to the active view and recomputes scale from
  the inverse projection on viewport resize. **World space** creates a collider object
  (`CollisionComponent` or `PhysXComponent`) plus a `CursorTarget` sized to the UI bounds.
- **Input** has two paths, both dispatched by hit-testing Yoga nodes
  (`forEachElementUnderneath`, `emitEvent`):
    - World space: `@wonderlandengine/components` `Cursor`/`CursorTarget` events (onClick, onMove,
      onUp, onDown), converted with `getCursorPosition`; these handlers are wrapped in
      `reconcilerInstance.batchedUpdates`.
    - Screen space: DOM `click`/`pointermove`/`pointerdown`/`pointerup` listeners on
      `engine.canvas` (capture phase, the `callbacks` map), converted with `_dpiAdjust(e.clientX)`.
- **`HostConfig`** — the reconciler host. Each host instance is a `NodeWrapper` (Yoga node +
  `Object3D` + props + `dirty` flag), registered in a per-root `Context`. The `Object3D` is
  created eagerly: `createInstance` → `applyToYogaNode` → `applyLayoutToSceneGraph(..., true)`.
  `commitUpdate` passes `nextProps` to `applyToYogaNode`, which diffs them against the stored
  `wrapper.props`, applies changed values to Yoga, then stores them; it also flags `needsUpdate`.
  `prepareUpdate` skips updates when `propsEqual`.
- **Layout pass**: `updateLayout()` → Yoga `calculateLayout` → `applyLayoutToSceneGraph`
  positions objects and builds meshes per tag. It visits the whole tree but updates only nodes
  that are `dirty` (set when props change or a child moves, cleared by the pass), have a
  missing or destroyed object, or that Yoga reports a new layout for (always the root);
  `viewportChanged` forces every node and is cleared after the pass. `applyToYogaNode` runs
  when props change (create/commit) and, before `calculateLayout`, for nodes whose object is
  missing or destroyed (text is measured through its object); it creates a missing object
  eagerly and otherwise leaves scene changes to this pass. Text nodes use a Yoga measure function backed by
  `TextComponent.getBoundingBox()`; it returns the size (writing it into the node's
  style would dirty the tree on every pass) and marks the wrapper `dirty`, so the pass restores
  the `wrapWidth` that measuring changed, and `applyToYogaNode` calls `markDirty()` when
  text, font size, wrapping or material change.

Intrinsic host tags: `container`, `mesh`, `roundedRectangle`, `nineSlice`, `text3d` (not
`text`, which collides with SVG). `HostElements` in `renderer-types.ts` types them for JSX by
augmenting both `React.JSX` (automatic runtime, `@types/react` 18.2.8+ and 19) and the global
`JSX` namespace (older types); `test/types/` checks this with `npm run test:types` (tsc only,
also in CI). The components still emit host tags with `React.createElement('tag', ...)`. Panel
and Panel9Slice log a one-time warning (`components/warn.ts`) when they have no material from
props or `MaterialContext`. The public components in `js/components/*.tsx` wrap these tags: Panel,
Panel9Slice and Image clone context materials when no material is passed; Text and Image
**mutate** a caller-supplied material (`setColor`, `flatTexture`) rather than cloning it;
Container/Row/Column/Plane neither clone nor color; Button keeps hover/active state.
Cloned materials come from `useMaterialClone` (`components/use-material-clone.ts`): the engine
can't destroy materials, so a clone goes back to a pool per base material when its component
unmounts, and its parameters are reset to the base's when it is reused. Never put a caller's
material into it. (React strict mode renders each new component twice and drops the first
render's clones, so in development they still grow.)

Mesh generation lives in `components/rounded-rectangle-mesh.ts` and `components/nine-slice.ts`.
Generated meshes come from `ctx.meshes` (`helpers/mesh-cache.ts`), a reference-counted cache per
root: nodes with equal parameters share a mesh, a sole owner's mesh is rewritten in place, and the
last release destroys it. The key must contain everything that the geometry depends on. Each
`NodeWrapper` holds its `fill` and `border` entries in `meshes` until `destroyTreeForNode`, also
while its object is recreated. A caller's `props.mesh` never gets into the cache, which would write
into it or destroy it.

Pure helpers (positioning, mesh transforms, text, prop comparison) are in `js/helpers/` and are
the main unit-test targets.

Package exports: `.` → `dist/index.js` (renderer + utils), `./components` →
`dist/components.js`. A new component needs a re-export from `js/components.ts`; a new
top-level entry point needs an `exports` entry in `packages/react-ui/package.json` (`files`
already globs `dist/**`). Source imports use explicit `.js` extensions (NodeNext).

Units: layout values are "pixel-like" units multiplied by `comp.scaling`; each child is offset
by `Z_INC` in local z (so depth accumulates through parenting), plus an optional `z` prop.
Colors accept hex strings, numeric RGBA (`0xff00ffff`) or `Float32Array` (`parseColor` in
`js/utils.ts`).

## Conventions

Code style follows `.github/wonderland-instructions.md`. (`.github/copilot-instructions.md` is a
short summary of this file for Copilot; keep it in step when paths or commands change.) Key
points:

- Prettier with `@wonderlandengine/prettier-config`; 4-space indent, 92-char lines.
- Always use braces, `===`, `const` over `let`, template strings, explicit access modifiers;
  avoid `any`. Private members are prefixed with `_`.
- Wonderland components: register/unregister event handlers in `onActivate`/`onDeactivate` using
  arrow-function properties; validate required properties in `start()` and throw with the
  component name (in `ReactUiBase` subclasses, then `await super.start()`); never reference
  children by index; use typed `getComponent(MeshComponent)` rather than string names in new
  code.
- Each unit test file in `test/unit/` mirrors a source file under `js/`.
- Record user-visible changes in `CHANGELOG.md` (Keep a Changelog format).
