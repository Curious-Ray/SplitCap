# SplitCap

SplitCap turns a mixed multi-speaker SRT file into separate per-speaker SRT files. It supports the workflow captured in `Breakout_Caption_Workflow_Reference.docx`: JSON diarization is preferred, and CSV transcript ranges are available for older episodes.

## Project Layout

```text
SplitCap/
  src/
    shared/
    web/
  shared/splitcap-core.js
  web/
  tests/
  docs/
```

- `src/`: TypeScript source of truth for the shared engine and browser app.
- `shared/splitcap-core.js`: generated browser/Node splitter engine used by tests and GitHub Pages.
- `web/`: static browser app for GitHub Pages or local use.
- `adobe-uxp/`: local-only Premiere Pro UXP panel, ignored by Git so it does not go live on GitHub.
- `tests/`: Node tests for the core parsing and splitting logic.
- `Python Scripts/`: original one-off Python scripts kept as local reference and ignored by default.

## GitHub Upload

Before uploading, read:

- `docs/GITHUB_REPO_CHECKLIST.md`
- `docs/PRIVACY.md`

The repository should contain the TypeScript source, generated static website files, tests, and documentation. The Adobe extension folder, real episode inputs, generated SRTs, Premiere projects, media files, `.docx` workflow references, zip files, packaged `.ccx` builds, and the original one-off Python scripts should stay local unless you intentionally want them public.

Run the preflight check:

```powershell
npm run preflight
```

This folder is initialized as a Git repository on the `main` branch. Before committing:

```powershell
git status --short --ignored
npm run preflight
```

Then add only the public project files:

```powershell
git add .gitignore .gitattributes .nojekyll README.md package.json package-lock.json tsconfig.json index.html src web shared tests tools docs
git commit -m "Initial SplitCap web app"
```

For GitHub Pages, use:

```text
Source: Deploy from a branch
Branch: main
Folder: /root
```

## Web App

Run locally:

```powershell
npm run build
npm run serve:web
```

Then open:

```text
http://localhost:4173/web/
```

The web app accepts one JSON or CSV speaker map plus one or more `.srt` files. It creates individual speaker downloads and a ZIP download in the browser.

## Local-Only Extension

The Premiere Pro extension lives in `adobe-uxp/`, but that folder is ignored by Git so it is not uploaded to GitHub or served by GitHub Pages. Local extension notes are also ignored by default.

## Tests

```powershell
npm test
```

Build and syntax check:

```powershell
npm run check
```

## Input Formats

JSON:

```json
{
  "speakers": [{ "id": "uuid", "name": "Nathan" }],
  "segments": [{ "speaker": "uuid", "start": 7.62, "duration": 22.86 }]
}
```

CSV:

```csv
Speaker Name,Start Time,End Time
Nathan,00:00:00:00,00:00:05:12
George AI,00:00:05:13,00:00:12:00
```

CSV timecodes default to 25 fps.
