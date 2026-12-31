# CareerLine

**Make Your Next Move Visible.** A DAYLINE application.

CareerLine is a local-first Windows desktop app for organising a job search. It is designed to help you prepare applications; you always submit them yourself.

> **Status: version 0.2.0, early and incomplete.** [Website](https://dwaipayandutta.github.io/CareerLine/) · [Windows downloads](https://github.com/DwaipayanDutta/CareerLine/releases). The app is not signed.

## CV matching

Upload a PDF, DOCX or TXT CV, then choose Ollama, OpenAI, Azure OpenAI or Anthropic in AI settings. Correct the extracted profile and confirm it, then evaluate each job. Requirements are read from the job text. A skill named in your CV counts as met; anything else needs a quote from your CV, and a one-word requirement must be named there.

A drafted resume leaves out sentences that use words your CV does not have, and lists them for you. It cannot tell if two true facts were joined wrongly, so read it before sending. Scores belong to one CV version. The model can still misjudge relevance, so read the evidence.

Scanned CVs are not supported.

## Features

| Area | What works |
|---|---|
| CV | PDF, DOCX and TXT upload, versions, verified profile |
| Scoring | Ollama, OpenAI, Azure OpenAI or Anthropic; one job or all unscored jobs |
| Scanning | Greenhouse, Lever, Ashby, Workable, Recruitee, SmartRecruiters, Breezy HR, BambooHR and Teamtailor; paste a careers link; keyword, exclude and location filters; watched boards |
| Posting checks | Age, possible repost, pay mentioned, short description, closure check |
| Drafts | Resume, cover letter, application email, form answers, LinkedIn note, follow-up, company research, interview prep, STAR stories, skill gap plan; PDF export |
| Tracker | Statuses, history, notes, follow-up reminders, progress counts, common missing requirements, CSV export |
| Data | Backup to a single database file |

**Not built:** scheduled or background scans, automated restore, DOCX export, saved drafts, per-task model choice, filling application forms and salary research.

To restore a backup, close CareerLine and copy the backup over `data/careerline.db`. AI settings and keys are not in the backup.

## Job platforms

For Naukri, IIMJobs, Indeed and LinkedIn, CareerLine can:
- open your search on the site in your browser (IIMJobs takes a keyword only, and not every keyword has a page)
- add jobs from a pasted job alert email or job links
- recognise a job's link, remove tracking and avoid saving it twice

Then open the saved job and paste its description so it can be scored. Alert links that pass through a tracking address cannot be read.

CareerLine does not log in to these sites, collect from them, fill their forms or submit applications. For Hirist, add jobs by hand.

## Requirements

- To build: Node.js 22, npm and an internet connection
- To package for Windows: Windows 10 or 11 (x64), or the included GitHub Actions workflow

## Run from source

```bash
npm install
npm test
npm start
```

## Build the Windows app

**On Windows:** run `npm run package`. The app appears in `release/CareerLine-win32-x64/`.

**With GitHub Actions:**
1. Push the contents of this folder to the root of a repository.
2. Open the **Actions** tab and check the `windows-release` run.
3. Download the `CareerLine-Windows-Portable` artifact.

The workflow has not been verified. With Node 26, Electron 38 may unpack incompletely; use Node 22.

## Using CareerLine

1. Enter a profile name and select **Add profile**.
2. Scan an employer's job board, or enter a job under **Add a job**.
3. Upload your CV, confirm the profile, then evaluate jobs.
4. Change the status as your application progresses. Follow-up reminders start at **Submitted**.

Links must start with `https://`.

## Your data

- Data is stored in SQLite at `data/careerline.db`, beside the packaged app or in the source folder during development.
- **The database is not encrypted.** Profiles separate records but are not password protected.
- Before replacing or rebuilding the app folder, close CareerLine and copy `data/` somewhere safe.
- With Ollama, CV and job text stay on this computer. Cloud providers receive them only after you tick the consent box, and may charge you. API keys are encrypted for your Windows account.

## Project layout

| Path | Contents |
|---|---|
| `src/main.ts` | Electron window and app actions |
| `src/preload.ts` | Bridge between the screen and the app |
| `src/app.tsx` | React interface |
| `src/store.ts` | SQLite storage and duplicate detection |
| `src/store-types.ts` | Status list and shared types |
| `src/boards.ts` | Job board scanning |
| `src/platforms.ts` | Search links and alert import for Naukri, IIMJobs, Indeed and LinkedIn |
| `src/insights.ts` | Follow-ups, progress counts and posting checks |
| `src/docs.ts` | Drafts and CSV export |
| `app.html` | App page shell and styles |
| `index.html`, `site/` | Website served by GitHub Pages; not part of the app |
| `test/` | Automated tests |
| `.github/workflows/` | Windows build |

## Testing

`npm test` covers storage, scanning, scoring rules and reminders, using stand-in replies for job boards and models. The app has been launched on Windows 11 and a live Greenhouse scan run. The packaged build has been launched and scoring tried with a small local model. Not every screen has been reviewed.

## Troubleshooting

| Problem | What to do |
|---|---|
| "Save job" is disabled | Add a profile first |
| "This job is already saved" | Look for it in the current profile |
| Data cannot be saved | Move the app to a folder you can write to |

## Licence

CareerLine's licence has not been chosen.
