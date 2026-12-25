# Dependency patches

Applied by pnpm on install (`patchedDependencies` in the root `package.json`).

## workers-og@0.0.27

The library ships as one minified file, so the patch itself is unreadable.
It makes three changes near the end of `dist/index.js`:

- **Set up yoga once.** The published version creates a new layout engine on
  every render and swaps it in globally. A render already in progress then
  mixes nodes from two engines and fails with "Expected null or instance of
  Node, got an instance of Node".
- **Free each image.** `new Resvg(svg).render().asPng()` never released the
  parsed SVG or the canvas, so an isolate's memory grew with every image.
- **Set up resvg once**, without logging "Already initialized" each time.

To change it: `pnpm patch workers-og@0.0.27`, edit, then `pnpm patch-commit`.
