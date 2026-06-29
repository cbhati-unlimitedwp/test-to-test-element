# Captured baselines

Place **Phase 0** regression snapshots here. See [docs/BASELINE_CAPTURE.md](../../docs/BASELINE_CAPTURE.md) for naming and procedure.

Run `cd backend && npm run snapshot-baselines` to populate **`synthetic/`** (fingerprints + full responses + `index.json`). Tests in `backend/tests/syntheticBaselines.test.js` guard fingerprints. Add team-approved real Figma captures at this folder root when ready.
