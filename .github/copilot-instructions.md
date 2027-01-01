# Copilot instructions for wonderland-react-ui

`CLAUDE.md` in the repository root is the full, maintained guide; this is a summary of it.

## What this is

`@wonderlandengine/react-ui`: a custom React renderer (`react-reconciler`) that draws UI into the
Wonderland Engine scene graph instead of the DOM. Yoga (`yoga-layout`) computes flexbox layout;
the renderer turns the results into `Object3D`s with mesh and text components.

- `packages/react-ui/` — the published library and the only npm workspace.
- `examples/demo/` — a standalone npm project (not a workspace) with five Wonderland Editor
  projects (`ReactUi_*.wlp`) that consume the library via `file:../../packages/react-ui`.

## Where to look

- `packages/react-ui/js/renderer.ts` — nearly all logic: `ReactUiBase` (the Wonderland component
  users subclass), the reconciler `HostConfig`, input handling and the layout pass.
- `packages/react-ui/js/components/*.tsx` — public components (Button, Text, Panel, Panel9Slice,
  Image, ProgressBar, Container, Row, Column, Plane), re-exported from `js/components.ts`.
- `packages/react-ui/js/helpers/` — pure helpers; the main unit-test targets.
- `packages/react-ui/js/utils.ts` — `parseColor` and other utilities.

## Commands

From the repo root:

- `npm run bootstrap`, `npm run build` — install and build the library.
- `npm run test:types` — JSX type tests for the host elements.
- `npm run test:unit` — Vitest unit tests (`packages/react-ui/test/unit/**/*.test.ts`).
- `npm run build:examples` — package the demo projects (needs a signed-in Wonderland Editor and
  `npm --prefix examples/demo ci` first).
- `npm run test:e2e` — Playwright tests against the packaged demos.

## Conventions

- Follow the [Wonderland Engine guidelines](wonderland-instructions.md).
- Host tags are `container`, `mesh`, `roundedRectangle`, `nineSlice`, `text3d`. `HostElements` in
  `renderer-types.ts` types them for JSX (checked by `npm run test:types`); the library's own
  components emit them with `React.createElement('tag', ...)`.
- `render()` in a `ReactUiBase` subclass must wrap its tree in
  `<MaterialContext.Provider value={this}>`.
- Source imports use explicit `.js` extensions (NodeNext).
- Each unit test file in `test/unit/` mirrors a source file under `js/`.
- Record user-visible changes in `CHANGELOG.md`.
