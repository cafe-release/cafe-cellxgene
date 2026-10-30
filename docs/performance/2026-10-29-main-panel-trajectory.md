# Main-panel trajectory closure — 2026-10-29

## Changes
- Normalize stored trajectory coordinates with the full cell embedding bounds, using the same isotropic scale and centering as cellxgene.
- Resolve umap/X_umap aliases; initialize plugin context using the actual host layout.
- Attach trajectory SVG geometry under model-transformation-group, inheriting host model, camera, projection and viewport transforms. No independent fit-to-trajectory scaling.
- Keep the DOM overlay capability separate from the host Redux bridge, which can be replaced at host startup.
- Use plugin trajectory state; ignore superseded async requests; milestone/waypoint modes render distinct geometry.
- A host without the required model transform is not treated as aligned.

## Gates passed
- Client: 120 passed, 1 opt-in live test skipped.
- Server: 124 passed.
- Production build succeeded (existing Danfo dependency/size warnings remain).
- Native cellxgene launched in an isolated overlay at 5018; original host source and 5006/5005 services untouched.
- Actual pancreas UMAP: 8 milestone nodes, 7 edges. Waypoint mode: 0 nodes/edges, 7 paths.
- Plugin PCA/UMAP choice switched the host layout.
- Browser DOM confirmed geometry is a g under model-transformation-group.
- Real wheel zoom changed camera scale from 1 to 1.648721218; dragging changed camera translation from (-.024922,-.024922) to (.205581,.109538), with trajectory geometry inheriting both transforms.
- Live API used X_umap bounds [-12.512244,-5.403876], scale 22.161869, translation [0,.226806].

## Reproduction
Use the project launcher with --cafe-project-root pointing to this repository and --cafe-host-root pointing to the runtime host. Use a new temporary --cafe-overlay-dir and a free port. Native cellxgene here supports --open (opt-in), not --no-browser.
CLI data flags for read-only visualization validation: --disable-annotations --disable-gene-sets-save.
