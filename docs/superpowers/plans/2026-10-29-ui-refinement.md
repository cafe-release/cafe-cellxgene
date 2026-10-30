# Cafe module UI refinement implementation plan

User approved the design in chat on 2026-10-29 and requested execution in this session.

**Goal:** Fix Plot selection/preview synchronization, simplify module navigation and label Agent honestly as a local preview.
**Architecture:** Keep the existing Redux store, API and module boundaries. Add one `showMilestones` boolean shared by preview and overlay; subscribe context refresh to actual selection changes. Reorganize existing UI without new scientific algorithms.
**Stack:** React 18, Redux, SVG, Jest/Testing Library; existing Flask backend.

## Constraints

- No external model requests; Agent stays local-only in the UI.
- Preserve unrelated dirty files and original host source; package assets are synchronized from production builds.
- Test each node before committing; no remote push.
- The main overlay Show switch does not hide the independent preview.

## 1. Plot

Files: `client/src/lib/appProvider.jsx`, `client/src/lib/overlayRenderer.js`, `client/src/reducers/trajectory.js`, `client/src/components/plot/DynamicPanel/{TrajectorySetting,TrajectoryPreview}.jsx`.

- [ ] Add failing tests to `client/__tests__/lib/appProviderLayout.test.jsx` for store-only selection changes and latest-request wins; add renderer/preview tests for node visibility and waypoint-only input.
- [ ] Run `cd client && npm test -- --runInBand __tests__/lib/appProviderLayout.test.jsx __tests__/lib/overlayRenderer.test.js __tests__/components/plot/TrajectoryPreview.test.jsx`; confirm regression failures.
- [ ] Add `showMilestones: true`; dispatch `updateCafeTrajectory({showMilestones: checked})` from the checkbox. Both renderers omit node circles/labels when false without dropping lines/paths.
- [ ] Replace the non-subscribing provider effect with a store subscription and selection request key. Invalidate older requests, expose loading/error, and never merge a stale response.
- [ ] Accept waypoint-only previews and fit combined node/curve coordinates with one aspect-preserving scale.
- [ ] Rerun focused and full client tests, build and synchronize frontend assets; commit Plot changes.

## 2. Data / Method / Explorer

Files: `client/src/components/data/index.jsx`, `client/src/components/method/index.jsx`, `client/src/components/explorer/{index,Intergration}.jsx`, `client/src/styles.css`.

- [ ] Add failing layout assertions to `client/__tests__/components/layoutPanels.test.jsx`: validation card last; one method selector/runtime/run toolbar; Downstream Analysis contains Driver Gene, GRN, Enrichment, Pathway without an Integration parent.
- [ ] Run `cd client && npm test -- --runInBand __tests__/components/layoutPanels.test.jsx` and confirm failures.
- [ ] Move AnnDataValidation to the end (already collapsed). Move Runtime and submit button into the Method toolbar; keep Parameters and Job separate; use one result visualize button.
- [ ] Wrap DriverGene and the three integration cards in Downstream Analysis; retain existing result rendering and empty states.
- [ ] Rerun full client tests, build/synchronize assets and commit layout changes.

## 3. Agent local preview

Files: `client/src/components/agent/index.jsx`, `server/cafe_services/agent.py`, corresponding frontend/backend tests.

- [ ] Add failing tests for the Local Preview heading and supported actions only; topic-specific local responses must preserve authoritative facts and never call a model.
- [ ] Replace misleading analysis templates with Trajectory Overview, Stored Metrics and Preview Limitations. Clearly state that this is not an implemented reasoning agent.
- [ ] Keep requests in local mode; return relevant sections per topic rather than repeating the complete summary for every template.
- [ ] Run `PYTHONPATH=.:server /root/miniconda3/envs/cafe/bin/python -m pytest server/tests -q` and `cd client && npm test -- --runInBand`; build/synchronize server and frontend package assets; commit.

## Acceptance

- [ ] Isolated native host 5018: switch trajectory and layout; confirm preview and host use the selection, hidden nodes leave curves/edges intact, style sliders update preview.
- [ ] Check compact Method toolbar and Data/Downstream order in the browser.
- [ ] Check Agent Local Preview actions and distinct local facts/limitations; save screenshot evidence.
- [ ] Report commit IDs, actual test counts, runtime URL and remaining boundaries.
