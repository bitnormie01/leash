# Leash — retrospective verification plan

**BLOCKED — verification-only pending; no implementation dispatch authorized.** Original historical plans are under history.

**Goal:** Verify existing product without signing or changing code.
**Architecture:** Current public checkout 4faba11d30bad3c82fa1fdb092fc9f2327730698; no new implementation.
**Tech Stack:** Existing README/package pins.
**Source spec:** docs/superpowers/specs/2026-12-23-leash-as-built-design.md

### Task 1: Run JavaScript unit suite

**Files:** None — verification-only, no source changes.
**Effort:** low
**Model tier:** fast
**Provides:** none
**Requires:** none
**Allow empty:** true

- [ ] **Step 1: Confirm the isolated checkout and prerequisites**
      Verify source is the reviewed base or its docs-only successor, dependencies installed from pinned lockfile, no funds or secret access.
- [ ] **Step 2: Inspect current entry point**
      Read its source and test script; confirm command is within keyless scope. Stop if any live mutation or unexpected source modification is required.
- [ ] **Step 3: Run verification**
      Run: `npm test`
      Expected: pass 8
- [ ] **Step 4: Record actual result**
      Check exit code, compare stdout to expected acceptance. No worktree change expected; do not commit generated files.
- [ ] **Step 5: Commit only if an authorized documentation update is needed**
      Message: `docs: record leash verification 1`


### Task 2: Verify existing public Testnet receipts without keys

**Files:** None — verification-only, no source changes.
**Effort:** low
**Model tier:** fast
**Provides:** none
**Requires:** none
**Allow empty:** true

- [ ] **Step 1: Confirm the isolated checkout and prerequisites**
      Verify source is the reviewed base or its docs-only successor, dependencies installed from pinned lockfile, no funds or secret access.
- [ ] **Step 2: Inspect current entry point**
      Read its source and test script; confirm command is within keyless scope. Stop if any live mutation or unexpected source modification is required.
- [ ] **Step 3: Run verification**
      Run: `npm run verify`
      Expected: verified. 3 purchases, 3 refusals
- [ ] **Step 4: Record actual result**
      Check exit code, compare stdout to expected acceptance. No worktree change expected; do not commit generated files.
- [ ] **Step 5: Commit only if an authorized documentation update is needed**
      Message: `docs: record leash verification 2`
