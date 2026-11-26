# Affinitize

Affinitize is a local evaluation workspace for fictional training data. Capture and validate observations, extract evidence, compare it on an affinity board and develop candidate Areas for Improvement (AFIs) and Strengths.

## Run locally

Use Node.js 22.12 or later and npm.

```sh
npm install
npm run dev
```

Open the URL printed by Vite. The first launch seeds 16 observations, 17 evidence aspects, five affinity groups, four candidate AFIs and one candidate Strength. The workspace is tied to the browser profile and URL origin.

```sh
npm run typecheck
npm run build
npm test
npx playwright install chromium
npm run test:e2e
```

Playwright starts a loopback Vite server on port 4173 and uses isolated Chromium browser contexts. Set `AFFINITIZE_TEST_URL` to test a server you have already started.

## Demo workflow

1. Select **New observation**, enter the source facts and save a draft. Reuse an event ID to link observations of the same event. An empty event field creates a new event reference.
2. Submit the observation and record a source review. Select text in the factual narrative, then choose **Add aspect**, or enter an exact excerpt directly. Validate each aspect against the source and stated expectation.
3. Open the **Affinity board** and drag evidence to a group or use the inspector’s **Move** and **Link** controls. A drag between groups moves that reference. Control-drag or Command-drag adds a reference. The browse list provides access to all evidence and groups on smaller screens. Use the inspector’s coordinate fields to move groups by keyboard.
4. Review the group's independent events, functions and counterexamples before promotion. Promote a reviewed group and draft the finding with significance and limitations. Record a review rationale and confirm sufficiency to approve.
5. Open any finding evidence link to see the original observation. Use **Data & audit** to export the workspace, import a backup or reset to the fictional dataset.

## Architecture

- The canonical fixtures are [sample_evaluation.json](sample_evaluation.json) and [evaluation_criteria.json](evaluation_criteria.json). The seed step preserves their record IDs, source facts and relationships. Seed validation metadata is marked as fictional. New records receive UUIDs and readable display IDs.
- [src/domain.ts](src/domain.ts) defines the Zod schemas, migration, integrity checks and count and approval rules. [src/workflows.ts](src/workflows.ts) handles revisions, validation, group membership and review transitions. Suggestions score shared criteria, token overlap and matching polarity. Their scores measure similarity for sorting only.
- [src/repository.ts](src/repository.ts) exposes the repository interface and stores a versioned workspace snapshot in Dexie/IndexedDB. Mutations validate and commit atomically with an audit entry. Board undo is persisted across reloads and retains up to 30 changes. Changes to observations, criteria or findings clear the undo stack to protect later work from being overwritten. Imports replace the snapshot after successful validation. The audit records local actor names and timestamps.
- React renders the screens, and React Flow provides the board canvas, pan and zoom. The application uses no backend, external AI, telemetry or external runtime requests.

## Limitations

- The dataset and criteria are fictional. The prototype has no official WANO status. Evaluators decide whether evidence supports a finding and how broadly it applies.
- IndexedDB and exports are unencrypted. Use fictional data only. Reviewer names are self-declared, and the audit is editable through workspace replacement. Clearing browser data removes the local workspace.
- The prototype is single-user. The test suite covers Chromium desktop and mobile emulation. Multi-user review, secure identity and audit, retention and enterprise deployment are outside this prototype.
