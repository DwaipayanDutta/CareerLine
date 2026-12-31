---
name: careerline-map
description: "Map the CareerLine workspace: list project files, identify code modules and symbols, and trace their relationships. Use when asked to map, inventory, explore, or list everything in CareerLine."
user-invocable: true
argument-hint: "[overview | files | symbols | flows | changes]"
---

# CareerLine workspace map

Create a fresh, evidence-based map of this workspace when invoked. This is a local, read-only codebase map; it does not use SpannerCG, a cloud service, or a persistent index.

## Scope and safety

1. Resolve the CareerLine root from this skill's location: walk upward to the nearest directory containing both `package.json` and `src/`.
2. Include source and project files under that root, including untracked files. If a nested directory contains its own `package.json` and source tree (for example a downloaded reference project), identify it as a separate project and map it separately rather than blending its modules into CareerLine.
3. Do not follow symlinks outside the workspace. Do not read or print secrets, `.env` files, API keys, personal CVs, job-application records, local databases, or other user data. Report excluded data directories by path only when relevant.
4. Exclude generated/dependency directories from source analysis and exhaustive file lists: `.git/`, `node_modules/`, `dist/`, `build/`, `out/`, `coverage/`, `release/`, and caches. Also exclude personal/runtime data directories and secret files. State these exclusions so “all files” means all in-scope project files, not private or generated data.
5. Do not modify the workspace or create an index/map file unless the user explicitly asks to save one.

## CareerLine architecture reference

Use this as a starting point, then verify it against the current files before relying on it:

- `src/app.tsx` composes the React UI, including AI settings, CV, job scan/tools, and platform panels.
- `src/preload.ts` exposes the narrow `cl` IPC bridge; `src/main.ts` handles the `api` IPC channel and connects UI actions to app services.
- `src/store.ts` and `src/store-types.ts` own SQLite persistence and shared job/status types.
- `src/ai.ts` provides model clients; `src/cv.ts` handles CV extraction, profile parsing, and job-match evaluation; `src/docs.ts` drafts documents and exports CSV.
- `src/boards.ts` scans supported ATS boards; `src/platforms.ts` builds search links and parses user-provided alerts for Naukri, IIMJobs, Indeed, and LinkedIn.
- `src/insights.ts` computes follow-ups, funnel stats, posting signals, and closure checks.
- `test/` contains focused tests for AI, CV, insights, platforms, storage, and guards. Treat CV fixture files as test assets, not user records.

## Change-aware mapping

- At the start of each map, inspect `git status --short` and the relevant tracked diffs. Include modified, added, removed, and renamed files in a **Workspace changes** section, separating tracked edits from untracked files or directories.
- For `changes`, inspect staged and unstaged diffs separately and include untracked paths; use recent commit history only for already-committed work, keeping it distinct from the pending changes.
- Describe only changes supported by the diff or tests. A documentation update is evidence of what the documentation claims, not by itself proof that implementation code changed or that a test passed.
- Never overwrite or clean up user edits. Treat unrelated worktree changes as read-only context.
- Refresh the architecture reference when verified code changes make it stale; do not assume the reference is exhaustive.

### Recent project changes

Use this as context, not as a substitute for checking the current diff:

- `src/cv.ts` and `test/guards.test.ts` include changes for more reliable job requirement extraction, evidence-based CV matching, and regression checks.
- `src/docs.ts` filters unsupported claims from generated resumes and avoids treating the target role or employer as the candidate's experience.
- `docs/TEST_REPORT.md` records three retests with the same model, CV, and job: scoring returned 50/100 with Python, Kafka, and Spark matched, and the draft omitted the unsupported claim that the candidate held the target Globex role. It also notes a remaining risk that generated text could combine two individually true facts incorrectly.
- A recent project update revised `README.md`, `IMPLEMENTATION_STATUS.md`, `docs/TEST_REPORT.md`, and `index.html`; the temporary diagnostic runner `real.tmp.ts` was removed.
- The currently observed uncommitted manifest update changes `package.json` and `package-lock.json` from version `0.1.0` to `0.2.0`. Its packaging command excludes `data`, `release`, `test`, `.claude`, and `.github`.

These notes reflect the workspace when this skill was updated and may become stale. Recheck source, tests, documentation, and Git state before reporting any of them as current.

## Choose the requested view

Read `$ARGUMENTS`:

- Empty or `overview`: explain each project, its main areas, and the most important connections; include counts and enumerate every in-scope file path, grouped by project and directory.
- `files`: enumerate every in-scope file path, grouped by project and directory. Do not silently truncate; if the host output limit is reached, say so and continue in numbered batches.
- `symbols`: map source files to their important exported or externally used functions, classes, types, components, and entry points. Include source line numbers when available.
- `flows`: trace requested behavior across UI, preload/bridge, application logic, storage, and tests. If the user does not name a behavior, show the major flows supported by evidence.
- `changes`: report all current staged, unstaged, and untracked changes, then summarize relevant recent commits and their affected files. Do not claim a complete historical changelog unless the user specifies the range or base revision.
- Any other argument: treat it as the user's specific mapping question and answer with the relevant files, symbols, and relationships.

## Build the map

- Use file discovery and content search to inventory the tree; do not rely only on Git's tracked-file list.
- For behavior changes, follow the code path and inspect the relevant tests; distinguish implemented behavior from reported or planned behavior.
- Read project manifests, README and architecture notes first. Then inspect source entry points and follow imports, IPC messages, exported types, database calls, and tests to establish relationships.
- Use symbol/reference tools when available; otherwise search source declarations and imports. Distinguish direct references from inferred purpose.
- Describe edges explicitly, for example `app.tsx -> preload.ts (window API) -> main.ts (IPC handler) -> store.ts (SQLite)`.
- Cite every substantive claim with a workspace file path and line number where available. If a file or relationship was not inspected, label it unknown rather than guessing.
- For an exhaustive file listing, include every in-scope file and separately state the count and excluded categories. For other views, provide a concise map and offer the exhaustive file view only if requested.
