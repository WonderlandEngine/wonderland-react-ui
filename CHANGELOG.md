# Change Log

All notable changes to the *Wonderland React UI* library will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [???]

### Added

- TypeScript support for the host elements in JSX (`<container>`, `<mesh>`, `<roundedRectangle>`, `<nineSlice>`, `<text3d>`), with typed props and `Object3D` refs, exported as `HostElements`. Works with `@types/react` 18 and 19.
- `borderSize` in `RoundedRectangleProps`, which the renderer already supported.
- A one-time console warning when a `Panel` or `Panel9Slice` has no material from its props or `MaterialContext`.

### Fixed

- Update text alignment on reused components when React props change or are removed.
- Apply changed and removed Yoga styles on React updates and keep keyed children in layout order.
- Preserve component state across renderer calls for the same UI component, deliver render callbacks, and release the Yoga tree and config on unmount.
- Remove screen input listeners on deactivation, use canvas-relative pointer coordinates, and include nested layout offsets in world-space collider bounds.
- Synchronize text properties on updates, invalidate measurements when font or wrapping inputs change, and keep rounded panel outlines aligned with fill geometry.
- Ignore stale image loads after source changes or unmount, report texture load failures, and keep zero-progress fills hidden without a forced minimum width.
- Release pressed buttons when a pointer exits the button or canvas or is cancelled (per XR controller in world space), preserve keyed child moves, and report unsupported multiple root host elements clearly.
- Release pressed buttons and clear hover state when a world-space cursor leaves the UI, since the cursor no longer reports the release there, and when a screen-space pointer is cancelled. This includes elements that only handle `onUp`.
- Report `onHover` for a touch that presses before it moves, and no longer report `onUnhover` without a preceding `onHover`.
- Free the generated meshes of panels, images and 9-slices when they are unmounted, lose their border or change `resolution`. Equal ones now share a mesh, so don't modify the mesh of a UI object directly.
- Reuse the cloned materials of unmounted components, because Wonderland Engine can't destroy materials, so that repeatedly opening and closing a UI no longer uses more memory. Components no longer clone a material that they don't use: `Panel` clones one for its border only if it has a `borderSize` or `borderColor`, and none if the material is passed as a prop.
- Accept every React 18 version from 18.2.0 as a peer dependency. Requiring exactly 18.3.0 made npm refuse to install the library next to React 18.3.1.

### Change

- Combine the two demo projects (`examples/example_worldspace` and `examples/example_screenspace`) into one folder, `examples/demo`, with shared assets and code. It now holds five projects: the world-space and screen-space demos, an orthographic version of each, and a world-space demo with PhysX.
- Update only the scene objects whose props or layout changed in a layout pass, instead of repositioning every node and regenerating its mesh on each update.
- Measure unchanged text only once instead of on every layout pass. Text nodes no longer keep their measured size as their width and height style.
- Catch 2 possible NaN values coming from getComputedWidth and getComputedHeight. Because of this, the scale becomes NaN initially. Any code that depends on that might break.
- Add Z-scale for meshes. Scale is almost the same for X and Y. Z is not used in 2D UIs, but when the value is set to 1 for a mesh the meshes can get skewed/warped. This was not noticeable until now because only planes were rendered. I set the Z equal to the X scale for now.

## [0.2.2] - 2024-11-27

### Add

- Add support for React DevTools

## [0.2.0] - 2024-11-22

### Change

- [Breaking] Text alignment corrections. Note that this can make existing texts shift a bit. The following corrections are made:
  - Correct align text to the right
  - Text takes up the correct space based on height defined in the font (capHeight).
- Update example project

## [0.1.11] - 2024-11-21

### Change

- Fix an issue where the Yoga layout engine got loaded for each individual ReactUiBase component.
- Remove hardcoded values internally on progress bar and made the minimum length based on the rounding

### Add

- Add optional `dt` parameter to update method definition for ReactUiBase Component
