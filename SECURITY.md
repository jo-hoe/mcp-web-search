# Security

## Trust model

`mcp-websearch` sits between three parties:

- **The operator** configures the backend via environment variables
  (`SEARCH_BASE_URL`, `SEARCH_API_KEY`, …) and is trusted. The server performs no
  validation of whether the configured base URL points somewhere appropriate — that is
  the operator's responsibility.
- **The backend** (the OpenAI-compatible `/chat/completions` endpoint) is
  **semi-trusted**: it may return malformed or hostile data.
- **The MCP client** (and the user/LLM driving it) issues tool calls.

## Secret handling

- `SEARCH_API_KEY` is used **only** to build the `Authorization: Bearer` header. It is
  never logged, never written to stdout (which is reserved for the MCP protocol), and
  never included in error messages or structured content.
- Startup/configuration errors name the environment *variable* to set, never its value.
- The published npm tarball ships only `dist/`, `README.md`, and `LICENSE` — no source,
  tests, or local env files. The Docker image bakes in no secret — the key is supplied at
  `docker run` time.

### How to provide the API key (best → simplest)

The server only reads `SEARCH_API_KEY` from its environment; how that value gets there is
up to you. In rough order of preference:

1. **Client environment-variable interpolation.** Most MCP clients can expand a variable
   so the literal key never lives in the committed config file:
   - VS Code / Cline: `"SEARCH_API_KEY": "${env:SEARCH_API_KEY}"`
   - Generic `${SEARCH_API_KEY}` where supported.

   The real key then lives in your shell profile or OS environment. **Support varies by
   client** — if a client does *not* expand the reference, the literal string is sent
   as-is and the request fails, which is a safe, obvious failure.
2. **OS keychain / secret manager, injected at launch.** Keep the key in a managed store
   and inject it only for the server process, never on disk in cleartext:
   - 1Password CLI: `op run -- npx @jo-hoe/mcp-websearch` (with `SEARCH_API_KEY=op://vault/item/field`)
   - Doppler: `doppler run -- npx @jo-hoe/mcp-websearch`
   - HashiCorp Vault, AWS Secrets Manager / SSM, etc.
3. **A git-ignored env file.** A `.env` loaded by your shell/direnv, or Docker's
   `--env-file`. Same plaintext-at-rest tradeoff as an inline value, but centralized and
   kept out of version control.
4. **Inline value in the config `env` block** (`"SEARCH_API_KEY": "sk-..."`). Simplest,
   and the conventional MCP default, but it is **plaintext at rest** — only acceptable if
   the config file is never committed and is readable only by you.

### Docker specifics

- Prefer `docker run --env-file key.env` (git-ignored) or Docker/Compose **secrets** over
  inline `-e SEARCH_API_KEY=...`, which is visible in `docker inspect` and your shell
  history.
- **Never** put the key in the image: no `ENV SEARCH_API_KEY=` and no `COPY .env` — image
  layers are permanent and anyone who can pull the image can read them. This project's
  `.dockerignore` excludes `.env*` for that reason.

### General

- Use a **scoped, rotatable** key with least privilege, so a leak is cheap to revoke.
- Never commit a config file or `.env` containing a real key; `chmod 600` local secret
  files.

## Backend-supplied content

Citations (`title`, `url`) come from the semi-trusted backend. Rendering returns
**markdown** to the MCP client; final sanitization for display is the client's
responsibility. As defense-in-depth the server nonetheless:

- permits only `http:`/`https:` URL schemes. A citation whose URL is unparseable or uses
  another scheme (e.g. `javascript:`, `data:`) is **dropped at parse time** — it appears
  neither in the rendered `### Sources` list, nor in the inline marker rewrite, nor in
  the structured `citations` output.
- escapes markdown-breaking characters (`[`, `]`, `\`, newlines) in citation labels, and
  percent-encodes spaces and parentheses in URL targets so they cannot close the link.

For well-formed input this is a no-op and does not change the rendered output.

## Upstream error bodies

When the backend returns a non-OK HTTP status, up to 500 characters of its response body
are included in the surfaced error message to aid debugging. If your backend may place
sensitive data in error bodies, treat the tool's error text accordingly.

## CI/CD

- GitHub Actions are pinned to commit SHAs.
- CI runs on `pull_request` (no secrets, no write token) so untrusted PR code never runs
  with privileges. The npm release job runs only on `v*` tags, with `id-token: write` scoped to
  that job. It uses npm **trusted publishing** (OIDC — no long-lived token) and only **stages**
  the release (`npm stage publish --provenance`); a maintainer must approve it with 2FA before it
  is publicly installable. The trusted publisher grants the staged-publish permission only —
  direct `npm publish` is disabled — so a compromised workflow cannot publish to the public
  registry on its own.
- The Dependabot auto-merge workflow uses `pull_request_target` but does **not** check
  out or execute PR code; it only reads update metadata and enables GitHub auto-merge.
  Auto-merge still requires the CI checks to pass — **enable branch protection on `main`
  requiring the CI `build` checks** so this gate is enforced.

## Reporting

Please open a private security advisory on the GitHub repository for any suspected
vulnerability.
