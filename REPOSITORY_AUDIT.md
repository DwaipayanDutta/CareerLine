# CareerLine: repository audit and architecture proposal

Date: 30 December 2026. Status: **BLOCKED** at Phase 3 (approval needed). No application code has been written.

## Method and limits
- The repository was **not cloned**: the build shell has no network. Pages were read through web fetch (stored copies dated Oct to Nov 2026, so they may lag `main`).
- Read: README, ARCHITECTURE.md, LICENSE, TRADEMARK.md, docs/SUPPORTED_JOB_BOARDS.md.
- **Not read:** any source file, DATA_CONTRACT.md, package manifests, lockfiles, `web/`, `dashboard/`, `plugins/`, tests, evals. Directory pages refused automated access.
- "VERIFIED" below means stated in upstream documentation, not traced in code.

## Findings
| Area | Upstream path | Class | Evidence |
|---|---|---|---|
| Scoring (1 to 5) and evaluation blocks | `modes/_shared.md`, `modes/oferta.md` | VERIFIED as documented; REUSABLE as prompts | ARCHITECTURE.md |
| Model execution | AI CLI; `ollama-eval.mjs`, `openai-eval.mjs`, `gemini-eval.mjs` | MODIFICATION REQUIRED | The main flow runs inside an AI CLI, which end users must not need |
| Anthropic and Azure OpenAI adapters | none documented | NEW IMPLEMENTATION | Azure compatibility with `openai-eval.mjs` is UNVERIFIED |
| Job discovery | `scan.mjs`, `providers/` | REUSABLE for public ATS and feeds | Core excludes login-gated sources |
| Naukri, IIMJobs, Indeed, LinkedIn, Hirist search | none | NEW IMPLEMENTATION, restricted (below) | None appears in the supported-board table |
| LinkedIn alert import | `linkedin-import.mjs` | REUSABLE (code UNVERIFIED) | README: paste an alert email |
| CV and cover letter PDF | `generate-pdf.mjs`, `generate-cover-letter.mjs`, `templates/` | MODIFICATION REQUIRED | Uses Playwright and Chromium |
| DOCX export; PDF and DOCX import | not documented | NEW IMPLEMENTATION | |
| Application assistance | `modes/apply.md` | MODIFICATION REQUIRED | Never submits |
| Tracking | `data/applications.md`, `reports/` | MODIFICATION REQUIRED | Files are canonical; SQLite is only a derived index |
| Multiple profiles | `CAREER_OPS_ROOT` data directory | REUSABLE idea | One data root per profile |
| Desktop UI | `dashboard/` (Go terminal UI), `web/` (alpha) | NEW IMPLEMENTATION; `web/` UNVERIFIED | README |

## Licence and name
- MIT, Copyright (c) 2026 Santiago Fernández de Valderrama. Ship the notice with the app.
- TRADEMARK.md: "career-ops" and its visual identity are not licensed. "Based on career-ops" is allowed. Do not use "Powered by career-ops" or the name in the product name.

## Platform restrictions
| Platform | Finding | Source quality | Proposed capability |
|---|---|---|---|
| Naukri | Terms bar automated crawling and extraction | Third-party summaries; confirm on naukri.com | Manual import, open in browser |
| IIMJobs | Technical exclusion of robots; users must not circumvent | Official: https://www.iimjobs.com/terms | Manual import, open in browser |
| Hirist | Same clause; one version also restricts deep links | Official: https://www.hirist.tech/terms and related pages | Manual import; **deep-link legality needs review** |
| Indeed | Bots and scrapers barred without written permission | Third-party quotes of Indeed terms | Manual import |
| LinkedIn | Scripts, crawlers and browser extensions barred | Third-party quotes of User Agreement 8.2 | Manual import, pasted alert email |

No official job-seeker search API was found for Naukri, LinkedIn or Indeed; IIMJobs and Hirist APIs were not researched. Written permission or a licensed data source could change this. This is not legal advice.

## Proposed architecture: Electron, TypeScript, React
- **Why:** Career-Ops scripts are Node modules, so they can run in the app without a second runtime. Electron's `safeStorage` uses DPAPI on Windows. Its built-in PDF printing can likely replace Playwright, avoiding a second browser (needs a fidelity test).
- **Packaging:** a zipped folder containing `CareerLine.exe`, built on a GitHub Actions Windows runner.
- **Trade-offs:** large download and higher memory use; Electron needs regular security updates.
- **Rejected:** Tauri (Rust plus a Node sidecar); Python rewrite (discards reuse); Go terminal dashboard (not a desktop GUI). `web/` is deferred until inspected.
- **Runtime dependencies:** none for the core app; Ollama or a cloud key optional. WebView2 not needed.
- **Build dependencies:** Node.js, npm, Electron, a packager, Windows runner.

## Decisions required
1. **Five platforms:** assisted import only (paste a description or link, alert email, open in browser). Scheduled discovery would cover permitted employer ATS and public feeds, **not** these five. This narrows confirmed Decision 6.
2. **Shell:** Electron as above.
3. **Storage:** SQLite as the primary store with CSV/JSON export. This departs from upstream's files-canonical rule, so upstream tools will not read CareerLine data directly.
4. **Portable credentials:** DPAPI ties keys to one Windows account. After moving a copy, the user re-enters API keys.
