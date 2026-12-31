# CareerLine test report against the Master Implementation Prompt v2.0

Date: 31 December 2026. Machine: Windows 11. Build: packaged `CareerLine.exe` (Electron 38, built with Node 22) from the uncommitted working tree.

**Status: PARTIALLY COMPLETE.** Of the 17 quality gates, 7 pass, 2 are partial, 7 fail and 1 was not executed.

**Update after this run:** search links and alert import for Naukri, IIMJobs, Indeed and LinkedIn were added. The results below predate that change.

**Findings 1 and 2 are now fixed.** Retested with the same model, CV and job, three runs each: scoring gave 50/100 every time with Python, Kafka and Spark matched, and the drafted resume left out the sentence claiming the Globex job. The new checks run in code, but a resume can still join two true facts wrongly. The tables below record the original run.

## Most serious findings

1. **A drafted resume gave the candidate the job they were applying for.** It listed "Job titles: Senior Data Engineer, Globex", which is the target job, not part of the CV. Nothing flagged it, because only numbers are checked.
2. **Scoring gave 0/100 to a CV that plainly matches.** The test CV lists Python and Kafka; both were marked missing, three runs in a row, and shown as "Weak match" with no warning.
3. **A read-only app folder gives no window and no message.**
4. **A corrupt database gives no window and no message.**
5. **The shipped Electron version has known high-severity advisories** (`npm audit`: 5 findings, 3 high, 2 moderate, including build tools).

Findings 1 and 2 were seen with `qwen2.5:0.5b`, the only model installed. A larger model should do better, but the app has no guard against either failure.

## Quality gates (section 30)

| # | Gate | Result | Evidence |
|---|---|---|---|
| 1 | Source code exists | PASSED | |
| 2 | Required modules implemented | FAILED | See coverage below |
| 3 | Builds successfully | PASSED | Node 22. On Node 26 packaging stops silently |
| 4 | Mandatory tests pass | FAILED | 14/14 existing tests pass; several areas in section 25 have no test |
| 5 | Desktop UI launches | PASSED | Also from a path with spaces and non-Latin characters |
| 6 | Local persistence | PASSED | Data survived a forced restart |
| 7 | Profile isolation | PASSED | Second profile saw none of the first's jobs |
| 8 | AI provider settings | PASSED | Ollama connected; cloud providers only tested with stand-in replies |
| 9 | Supported discovery workflows | PARTIAL | Employer boards only; none of the five named platforms |
| 10 | Resume generation | FAILED | Finding 1; no DOCX export |
| 11 | Application preparation | FAILED | Drafts exist; no application workspace or checklist |
| 12 | Submission stays with the user | PASSED | The app has no submit function |
| 13 | Neo-Brutalist UI | PARTIAL | Borders, shadows and colours applied; no component library, sidebar or dark theme |
| 14 | Visual QA | FAILED | See below |
| 15 | Packaging | FAILED | No `CareerLine-Windows-Portable.zip` in the required structure |
| 16 | ZIP integrity | NOT EXECUTED | No ZIP |
| 17 | Documentation | FAILED | README only; the listed documents are missing |

## Runtime checks

| Check | Result | Detail |
|---|---|---|
| API key not stored in plain text | PASSED | |
| Cloud provider blocked without consent | PASSED | |
| Azure key refused for a non-Azure host | PASSED | |
| Corrupt and unsupported CV files | PASSED | Clear messages |
| Duplicate job, `http://` link | PASSED | Clear messages |
| Duplicate profile name | FAILED | Shows "UNIQUE constraint failed: profiles.name" |
| Link without `https://` | FAILED | Shows "Invalid URL" |
| Read-only app folder | FAILED | No window |
| Corrupt database | FAILED | No window |
| User data left out of the package | PASSED | |
| Unlabelled controls | PASSED | None found on the main screen |

## Real model run (`qwen2.5:0.5b`, made-up CV)

| Step | Result |
|---|---|
| Connection test | PASSED (up to 96 s on first load) |
| CV analysis | PARTIAL: returned a profile, but missed the degree listed in the CV |
| Scoring | FAILED: finding 2; CV headings such as "tools" were listed as job requirements |
| Resume draft | FAILED: finding 1 |
| LinkedIn note | FAILED: 615 characters against a 300 limit (the screen shows the count) |

## Visual checks

Sizes 1920x1080, 1600x900, 1366x768 and 1024x700 showed no horizontal overflow or cut-off controls. Screens were emulated at these sizes. Only the main screen was captured.

- Everything is one long page (about 2,800 px). At 1366 px wide the first saved job starts more than two screens down.
- No sidebar, detail panel or separate screens.
- Buttons and dropdowns stack with uneven spacing on job cards.
- The tagline and "A DAYLINE Application" do not appear in the app.
- Dashboard cards are not the four in the prompt.
- The Tuckii reference image was not attached, so likeness to it was not judged.

## Feature coverage

| Prompt section | Present | Missing |
|---|---|---|
| 8 Component library | Shared CSS only | All `Neo*` components, loading and empty-state components, dark theme |
| 9, 10 Layout and dashboard | Headline, counts, search | Sidebar, detail panel, recommended jobs, recent activity |
| 11 Discovery screen | Keyword, exclude, location | Experience, salary, date and score filters |
| 12 Score | Stars out of 5, evidence | Uncertainty; five-part 1 to 5 scoring; score colours |
| 13 Resume Studio | Import, profile edit, draft, PDF | Three-panel view, version comparison, approve changes, DOCX export |
| 14 Workspace | Drafts, job link, status | Single workspace, checklist, saved documents |
| 15 Tracker | List, status, notes, follow-ups, CSV | Board view, sorting, editable follow-up dates |
| 16 Profiles | Create, select, whole-database backup | Edit, delete, export, import, restore screen, preferences |
| 17 Platforms | Manual entry | Naukri, IIMJobs, Indeed, LinkedIn, Hirist connectors and capability matrix |
| 18 Discovery | Manual and watched boards | Scheduling, scan history, notifications, retries |
| 20 AI providers | Four providers, consent, timeout | Retries, token settings, model per task |
| 21 Interviews | Question and story drafts | Mock interview, saved history |
| 22, 23 Security and errors | Encrypted keys, sandboxed window | Diagnostic logs, database integrity check, startup error handling |
| 26 Build scripts | GitHub workflow | All four scripts |
| 27 Workflow | Tests, package, checksum, upload | Release manifest and content check; never run |

## Not executed

Cloud AI providers with real keys; PDF, CSV and backup save dialogs; drag and drop; offline start; full disk; moving data to another PC; Windows 10; keyboard-only walkthrough; the GitHub workflow.
