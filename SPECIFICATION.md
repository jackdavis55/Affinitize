# Plant Evaluation Evidence & Affinity Workspace

## 1. Purpose and boundaries
Build a desktop-first, mobile-friendly local prototype for evaluators to capture factual observations, extract atomic evidence, affinitize against illustrative performance criteria, and develop candidate Areas for Improvement (AFIs) and Strengths. This is not an official WANO product or validated methodology. All seed data is fictional. A theme is not automatically a finding; evaluator judgement is mandatory. A Strength requires demonstrated beneficial practice, not merely absence of gaps. No numeric threshold establishes a real AFI or Strength.

## 2. Technical architecture
Use React, TypeScript, Vite, React Flow (@xyflow/react), IndexedDB (Dexie), Zod, Vitest and Playwright. Use accessible CSS and responsive layouts. No backend, external AI, telemetry, external network calls at runtime or authentication claims in MVP. Store all records locally; warn that browser storage is not encrypted or suitable for sensitive plant data. Provide JSON export/import and reset with confirmation. Seed only on first launch. Use UUIDs for new records, readable display IDs, ISO timestamps and schema migrations. Keep data access behind repository interfaces for later approved enterprise deployment. Do not use real plant data.

## 3. Screens and navigation
- Overview: observation count, validated aspects, unassigned aspects, candidate AFIs and Strengths; distinguish unique events, observations and aspects.
- Observations: searchable/filterable table, New Observation button, edit/detail view, filters by function, date, polarity, criterion and status.
- Affinity board: left unassigned evidence tray; central pan/zoom canvas with coloured group containers; right selected evidence/criterion inspector. Gap cards amber, positive green, uncertain grey. Group labels show unique observations and aspect counts. Provide keyboard-accessible Move/Link menus as alternatives to drag/drop. Save group positions. Allow group creation, renaming, moving, merging and deletion with confirmation; deletion returns orphaned aspects to tray, never deletes evidence. A card may link to multiple groups; render references, not duplicate source records. Support selection and bulk assignment. Show mixed/contradictory evidence explicitly.
- Criteria library: searchable objectives and expected behaviours; inspect links to evidence. Allow custom criteria with version and source metadata. Seed criteria are illustrative, not official.
- Findings: separate AFI and Strength tabs, candidate detail, supporting and contrary evidence, significance, limitations, review history and approval controls. Click any evidence ID to open original observation. Export readable Markdown and JSON.

## 4. Raise and validate observations
New Observation form: date/time, observer, function, activity, general location, event ID (new or existing), factual narrative, applicable expectation/criterion, optional context and actual consequence. Require date, observer, function, activity and facts; permit unknown expectation explicitly. Save draft, edit, submit for validation. Keep facts separate from interpretations. Validation confirms source fidelity and expectation applicability; record reviewer, timestamp and rationale. Provide a split-evidence editor: select exact narrative text or enter a verified excerpt, add a concise aspect summary, polarity (gap/positive/uncertain), criterion links and validation status. Allow multiple aspects per observation and no aspects for a draft. Never silently alter facts. Edits to validated facts create a revision and flag linked aspects/findings for re-review. Archive rather than hard-delete linked records. Provide duplicate event warning and event linkage.

## 5. Affinitization workflow
1. Capture and validate source facts.
2. Extract atomic aspects and validate each against the source and applicable expectation.
3. Compare across functions and events; drag or link aspects into emerging themes. Keep unassigned and uncertain evidence visible.
4. Offer deterministic local suggestions based on shared criterion IDs, polarity and token overlap; display rationale and matching terms, not invented AI confidence. No automatic acceptance. Allow reject/undo. Suggestions may include a new group title based on criterion domain. Never treat a keyword match as proof.
5. Review group coherence, independent event count, breadth, counterexamples, significance and evidence limitations. Allow merge/split and reassign. Do not force all evidence into groups.
6. Promote reviewed groups to candidate AFI or Strength; copy links, not facts. Draft statement from evaluator input; optional local template uses selected group title and evidence summaries without inventing causes or consequences. AFI describes observed gap relative to expectation and actual/potential significance; Strength describes demonstrated beneficial practice, results and scope. Include contrary evidence and limitations. Contributing factors are hypotheses unless verified.
7. Reviewer can return candidate, approve or archive with rationale. Block approval if supporting evidence is missing, pending, stale, or if required statement, significance, limitations, reviewer and rationale are absent. Require explicit confirmation of evidence sufficiency; no arbitrary count threshold. Local reviewer identity is self-declared, not secure authentication.

## 6. Data model and invariants
Use the supplied JSON files as seed fixtures. Preserve IDs and relationships. Observation -> many Aspects; Aspect <-> Group many-to-many; Group <-> Finding many-to-many; Aspect <-> Criterion many-to-many. Finding stores explicit supporting aspect IDs, optional contraryAspectIds, statement, significance, limitations, contributingFactors, reviewHistory and status. Add revision, createdAt, updatedAt, archivedAt and audit entries as needed; normalize optional fields on import. Observation status draft/submitted/validated/archived; aspect pending/validated/stale/archived; group emerging/reviewed; finding candidate/inReview/approved/archived. Group type afi/strength/mixed. Validate referential integrity and unique IDs on import, reject invalid data atomically. Count distinct observationId and eventId separately; never sum duplicated memberships as unique evidence. Audit create/edit/validate/link/unlink/merge/promote/review/export actions with local actor and timestamp. Undo board mutations. Seed review history is empty and findings are candidates only; mark seeded validation as fictional demonstration metadata.

## 7. Seed scenario
16 observations, 17 aspects, five groups, four candidate AFIs and one candidate Strength. OBS-001 has two aspects linked to different criteria/groups; OBS-016 is uncertain and remains unassigned. STR-001 has exactly three supporting aspects from OBS-013, OBS-014 and OBS-015, three distinct events and functions. All findings are illustrative; the training-based examples do not establish plant-wide performance. Criteria are independently authored and replaceable with authorised content.

## 8. Visual design
Professional neutral background, navy navigation, spacious cards, pastel affinity containers, clear evidence IDs and visible status text. Desktop three-pane board; on mobile use stacked tray/board/inspector and list-based assignment. No colour-only meaning. Provide keyboard navigation, visible focus, accessible names, reduced-motion support and empty/error states. Board interactions must work with actual data, not static mock-ups.

## 9. Acceptance tests
- First launch loads 16 observations, 17 aspects, 16 validated aspects, one unassigned pending aspect, five groups, four candidate AFIs and one candidate Strength.
- STR-001 links exactly three distinct source observations/events; all links open correct source facts.
- Raise OBS-NEW via form, save draft, reload, validate, extract two aspects and link them to separate groups; counts update without double-counting the observation.
- Link an aspect to two groups; unique evidence count remains unchanged; unlink one membership without losing the other.
- Move a card via drag/drop and keyboard menu; undo; reload and confirm persistence.
- Suggest a group with an explanation; reject without mutation; accept explicitly and audit the change.
- Merge/split groups and preserve evidence links; flag affected findings for review.
- Promote a reviewed group to candidate; reject approval with pending/stale evidence; approve a complete candidate with explicit reviewer rationale.
- Revise source facts; linked evidence and findings require re-review.
- Export/import round trip preserves relationships; malformed or dangling IDs fail without data loss; reset requires confirmation.
- Run unit tests for validation, counts, suggestion scoring, status transitions and integrity; browser tests for main workflow and mobile capture.

## 10. Delivery and non-goals
Deliver runnable source, README with install/run/test commands, architecture notes, seed files, tests and a short known-limitations list. No production security, multi-user collaboration, official WANO content, real plant integration or external LLM in MVP. Future deployment requires approved hosting, identity, RBAC, encryption, retention, secure audit, offline sync and information classification review.
