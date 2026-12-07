# Security

## Trust model

`mcp-web-search` sits between three parties:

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
  tests, or local env files.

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
  with privileges. The npm publish job runs only on `v*` tags, with `id-token: write`
  scoped to that job and `--provenance`.
- The Dependabot auto-merge workflow uses `pull_request_target` but does **not** check
  out or execute PR code; it only reads update metadata and enables GitHub auto-merge.
  Auto-merge still requires the CI checks to pass — **enable branch protection on `main`
  requiring the CI `build` checks** so this gate is enforced.

## Reporting

Please open a private security advisory on the GitHub repository for any suspected
vulnerability.
