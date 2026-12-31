# CareerLine

**Make Your Next Move Visible.** A DAYLINE application.

CareerLine is a local-first Windows desktop app for organising a job search. It is designed to help you prepare applications; you always submit them yourself.

> **Status: version 0.1.0, early and incomplete.** Source code only. No `CareerLine.exe` has been built, and the app has not yet been launched in Electron.

## CV matching

Upload a PDF, DOCX or TXT CV, then choose Ollama, OpenAI, Azure OpenAI or Anthropic in AI settings. Correct the extracted profile and confirm it, then evaluate each job. A match counts only if its quoted evidence appears in the CV or your confirmed profile. Scores belong to one CV version. The model can still misjudge relevance, so read the evidence.

Not built: resume tailoring, match filters, automatic job discovery. Scanned CVs are not supported.

## Features

| Available in the source | Planned |
|---|---|
| CV upload, versions and verified profile | Per-task model choice |
| Ollama, OpenAI, Azure OpenAI and Anthropic scoring | Resume and cover letter tools |
| Profiles, manual job entry, duplicate detection | Discovery, interviews, export, backup |

## Job platforms

For Naukri, IIMJobs, Indeed, LinkedIn and Hirist, CareerLine uses assisted import: you copy in the job details yourself. It does not scrape these sites, fill their forms or submit applications.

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

The workflow has not been run yet, and the pinned dependency versions are unverified. There is no lockfile.

## Using CareerLine

1. Enter a profile name and select **Add profile**.
2. Under **Add a job**, enter the title and company. The link and description are optional.
3. Select **Save job**.
4. Change the status as your application progresses.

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
| `index.html` | Page shell and styles |
| `test/` | Data layer tests |
| `.github/workflows/` | Windows build |

## Testing

Four data and CV tests passed on Linux with Node 22. Type checking, interface testing and Windows testing have not been done.

## Troubleshooting

| Problem | What to do |
|---|---|
| "Save job" is disabled | Add a profile first |
| "This job is already saved" | Look for it in the current profile |
| Data cannot be saved | Move the app to a folder you can write to |

## Credits and licence

CareerLine is planned to build on [career-ops](https://github.com/career-ops-hq/career-ops) by Santiago Fernández de Valderrama, released under the MIT licence. Version 0.1.0 includes none of its code. Its licence notice would be included once code is reused.

CareerLine is for now is an independent project and is not an official career-ops release. CareerLine's own licence has not been chosen.
