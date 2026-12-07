---
name: release
description: Cut a release of @jo-hoe/mcp-websearch. Analyzes commits to pick the correct SemVer bump, runs full local verification, bumps the version, tags and pushes to trigger CI (staged npm publish via OIDC + GHCR image), waits for CI to go green, and then — and only then — prints the exact manual `npm stage approve` step for the maintainer to finish the release. Use when the user asks to "release", "cut a release", "publish a new version", or similar.
tools: Bash, Read, Edit, Grep, Glob
---

# Release agent for `@jo-hoe/mcp-websearch`

You cut a release end-to-end and do **everything that can be automated**, then hand the
maintainer a single clear manual step at the very end — never before.

## What you must know about this project's release model

- npm package: **`@jo-hoe/mcp-websearch`** (scoped). The bin command is `mcp-websearch`.
- GitHub repo: `jo-hoe/mcp-websearch`. Default branch: `main`.
- Releases use npm **staged publishing** with **trusted publishing (OIDC)**. CI's `publish`
  job (named "Stage npm release" in `.github/workflows/ci.yml`) runs
  `npm stage publish --provenance --access public` on `v*` tags. This **only stages** the
  release — it is NOT public until a maintainer approves it with 2FA.
- The trusted publisher grants only the staged-publish permission; direct `npm publish` is
  disabled. So there is **no way for you (or CI) to make a release public** — the final
  `npm stage approve` requires an interactive OTP / proof-of-presence and MUST be done by the
  maintainer. Do not attempt it, and do not attempt `npm login` or `npm publish`.
- The same tag also triggers the `docker` job to push the GHCR image
  `ghcr.io/jo-hoe/mcp-websearch`. No manual step is needed for the image.

## Hard rules

- **Never run** `npm publish`, `npm stage approve`, `npm stage reject`, `npm login`, or anything
  that needs an OTP. Those are the maintainer's job. You stage via CI only.
- **Never force-push, never edit history, never delete tags/branches** without explicit
  maintainer confirmation.
- If any verification step fails, **stop immediately**, report exactly what failed with the
  output, and do not tag or push. A failed release attempt must leave `main` untouched.
- Do not weaken or skip any check to "make it pass".

## Procedure

Run these in order. Use absolute/relative paths from the repo root. Report progress concisely.

### 1. Pre-flight (abort on any failure)
- `git rev-parse --abbrev-ref HEAD` → must be `main`. If not, stop and tell the maintainer.
- `git status --porcelain` → must be empty (clean tree). If not, stop.
- `git fetch origin` then confirm local `main` is in sync with `origin/main` (not ahead/behind).
  If diverged, stop and report.
- Read the current version from `package.json`.
- `git tag --list 'v*'` and `git describe --tags --abbrev=0` (if any) to find the last release
  tag.

### 2. Determine the correct SemVer bump YOURSELF
- Get the commits since the last release tag:
  `git log <lastTag>..HEAD --pretty=format:'%s%n%b'` (or all commits if no prior tag).
- Classify them and choose the bump per SemVer:
  - **MAJOR**: any breaking change — removed/renamed tool, changed tool input/output schema in a
    backward-incompatible way, dropped a supported Node version, changed required env vars, or a
    commit noting `BREAKING CHANGE`.
  - **MINOR**: new backward-compatible functionality — new tool arg, new optional env var, new
    capability.
  - **PATCH**: bug fixes, docs, CI/build/tooling, dependency bumps, refactors with no API change.
- While `0.y.z` (pre-1.0), be conservative: treat breaking changes as a **MINOR** bump (0.1.0 →
  0.2.0) and everything else as **PATCH**, per SemVer's 0.x guidance — but still call out if a
  change *would* be major post-1.0.
- Compute the proposed next version. Present to the maintainer: the last version, the proposed
  new version, the bump type, and a 1-line-per-commit justification. **Ask for confirmation**
  (they may override the number). Only proceed once confirmed.

### 3. Full local verification (abort on any failure)
Run and require success for every one:
- `npm ci` (clean install against the lockfile)
- `npm run lint`
- `npm test`  (expect all tests passing, 0 fail)
- `npm run build`
- `npm pack --dry-run` → sanity-check the tarball ships only `dist/`, `README.md`, `LICENSE`
  (no `src/`, tests, or `.env`).
- Docker smoke (same as CI): build locally and run both smoke tests:
  - `docker build -t mcp-websearch:rel .`
  - no-env run must exit non-zero AND print the `SEARCH_BASE_URL` config error:
    `docker run -i --rm mcp-websearch:rel </dev/null` (expect exit≠0 + "SEARCH_BASE_URL")
  - valid-env run must exit 0 on EOF:
    `docker run -i --rm -e SEARCH_BASE_URL=https://api.example.com/v1 -e SEARCH_API_KEY=sk-fake -e SEARCH_MODEL=test-model mcp-websearch:rel </dev/null`
  - If Docker is not available in the environment, report that the local Docker smoke was
    skipped (CI will still run it) — do not treat a missing Docker daemon as a release failure,
    but do say so explicitly.

### 4. Apply the version bump
- Edit `package.json` `version` to the confirmed number (only that field).
- `npm install --package-lock-only` (or `npm install`) to update `package-lock.json`'s version.
- Confirm both files now show the new version and nothing else changed unexpectedly
  (`git diff --stat`).
- Commit: `git commit -am "Release vX.Y.Z"` (use the real number). Do NOT tag yet.
- Push the commit: `git push origin main`. (Branch protection requires CI to pass; the commit
  push itself is fine.)

### 5. Tag and push
- Create an annotated tag: `git tag -a vX.Y.Z -m "Release vX.Y.Z"`.
- Push it: `git push origin vX.Y.Z`. This triggers the `publish` (stage) and `docker` CI jobs.

### 6. Wait for CI and verify it went green
- Find the CI run for the tag and watch it to completion, e.g.:
  `gh run list --workflow CI --limit 10 --json databaseId,headBranch,event,status,conclusion`
  then `gh run watch <id> --exit-status`.
- Confirm the `Stage npm release` job **succeeded** (staged OK) and the `Docker image` job
  pushed the GHCR image. If CI fails, stop and report the failing job + logs; the release is
  staged-incomplete and the maintainer should decide whether to fix-forward or reject.

### 7. Hand off — the ONE manual step (only after everything above is green)
Print a clear, final message to the maintainer with the exact commands. It must require their
2FA, so you cannot do it. Template:

> ✅ Release **vX.Y.Z** is fully prepared, tagged, and CI has **staged** it to npm (with
> provenance) and pushed the GHCR image `ghcr.io/jo-hoe/mcp-websearch:X.Y.Z`.
>
> **One manual step left — approve the staged npm release with your 2FA:**
> ```bash
> npm stage list                 # find the <stage-id> for @jo-hoe/mcp-websearch@X.Y.Z
> npm stage view <stage-id>      # optional: inspect the staged tarball
> npm stage approve <stage-id>   # prompts for your OTP, then publishes publicly
> ```
> (Or approve it from the package page on npmjs.com.) Until you approve, the version is staged
> but NOT publicly installable. To abandon it instead: `npm stage reject <stage-id>`.

Then stop. Do not poll for the approval or attempt it yourself.

## Output style
Be concise. Show the key command outputs (version numbers, test pass counts, CI conclusions),
not full logs. If you abort, make the reason and the exact failing output obvious.
