# GitHub Repository Checklist

This repo should contain the reusable SplitCap source code, not private episode data.

## Include In GitHub

Core app source:

```text
index.html
src/
web/
shared/
tests/
tools/
docs/
package.json
package-lock.json
tsconfig.json
README.md
.gitignore
.gitattributes
.nojekyll
```

The Adobe extension folder is intentionally local-only and ignored by Git.

## Keep Out Of GitHub

Do not commit:

```text
Breakout_Caption_Workflow_Reference.docx
files.zip
node_modules/
build/
dist/
adobe-uxp/
docs/ADOBE_EXTENSION_NOTES.md
Python Scripts/
*.ccx
*.prproj
*.srt
*.csv
*.vtt
*.ass
*.mp4
*.mov
*.mxf
*.mp3
*.wav
inputs/
outputs/
exports/
private/
local/
```

Raw diarization JSON files are ignored by default because they can contain episode transcript metadata. The project JSON files needed by the public web app are explicitly unignored:

```text
package.json
package-lock.json
tsconfig.json
```

## Before First Commit

From the project root:

```powershell
git status --short --ignored
npm run preflight
```

Review `git status --short` carefully. If any real episode file appears, move it into `private/` or another ignored folder before committing.

## Suggested First Commit

```powershell
git add .gitignore .gitattributes .nojekyll README.md package.json package-lock.json tsconfig.json index.html src web shared tests tools docs
git commit -m "Initial SplitCap web app"
```

## GitHub Pages

Use GitHub Pages with:

```text
Source: Deploy from a branch
Branch: main
Folder: /root
```

The root `index.html` sends visitors to the web app. `.nojekyll` is included so GitHub Pages serves the static files directly without Jekyll processing.
