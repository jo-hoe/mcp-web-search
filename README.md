# @jo-hoe/mcp-websearch

[![npm version](https://img.shields.io/npm/v/@jo-hoe/mcp-websearch.svg)](https://www.npmjs.com/package/@jo-hoe/mcp-websearch)
[![npm downloads](https://img.shields.io/npm/dm/@jo-hoe/mcp-websearch.svg)](https://www.npmjs.com/package/@jo-hoe/mcp-websearch)
[![CI](https://github.com/jo-hoe/mcp-websearch/actions/workflows/ci.yml/badge.svg)](https://github.com/jo-hoe/mcp-websearch/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/@jo-hoe/mcp-websearch.svg)](./LICENSE)

A small, generic **stdio [MCP](https://modelcontextprotocol.io) server** that exposes a single
tool, `web_search`. The tool forwards your query to **any OpenAI-compatible
`/chat/completions` endpoint** and returns a concise, citation-enriched markdown answer.

Published on npm as **`@jo-hoe/mcp-websearch`** — run it with zero install via `npx`.

## Quick start

Point your MCP client at the package and give it a search-capable backend. For Claude Code or
any client that reads `.mcp.json`:

```json
{
  "mcpServers": {
    "web-search": {
      "command": "npx",
      "args": ["-y", "@jo-hoe/mcp-websearch"],
      "env": {
        "SEARCH_BASE_URL": "https://api.example.com/v1",
        "SEARCH_API_KEY": "${SEARCH_API_KEY}",
        "SEARCH_MODEL": "your-model"
      }
    }
  }
}
```

That's it — the client launches the server on demand. Fill in your own OpenAI-compatible
endpoint and a **search-capable model**; see
[What to expect from different backends](#what-to-expect-from-different-backends) for why that
choice matters (and a concrete [Perplexity example](#backend-example-a-perplexity-search-model)),
and [MCP client configuration](#mcp-client-configuration) for more clients and key-handling
options.

---

## What it is

- One tool: `web_search` — read-only, queries the open web via your configured backend.
- Runnable with zero install via `npx`.
- Node 18+, ESM, uses the built-in `fetch` (no HTTP client dependency).
- Dependencies kept minimal: the official MCP SDK and `zod` (used by the SDK for
  typed tool schemas).

## What to expect from different backends

The answer quality depends entirely on whether the backend model actually searches the
web — this server only forwards the query and formats whatever comes back.

- **Search-native backends (e.g. Perplexity `sonar`): great.** These models search live
  and return a `citations` array (and often `search_results`), which this server renders
  into a `### Sources` list and inline `[[n](url)]` links.
- **Standard OpenAI chat models (e.g. `gpt-4o`): poor for this use case.** A plain
  `/chat/completions` call with a general model does **not** search the web or return
  citations — it answers only from training data, so results are stale and sourceless. To
  search via OpenAI you need a search-specific model (e.g. `gpt-5-search-api`) or the
  Responses API, which is outside the chat-completions shape this server targets.

In short: point this server at a backend whose model performs retrieval, or you get a
plain, uncited answer.

## Install / run

```bash
npx @jo-hoe/mcp-websearch
```

Or install it globally and run the `mcp-websearch` command directly:

```bash
npm install -g @jo-hoe/mcp-websearch
mcp-websearch
```

The server communicates over stdio and is meant to be launched by an MCP client,
not run interactively.

### Run from source (without npm)

To use the server from a local checkout — e.g. before a release, or to run a
development build:

```bash
git clone https://github.com/jo-hoe/mcp-websearch.git
cd mcp-websearch
npm install
npm run build
```

Then point your MCP client at the built entry with `node` instead of `npx`:

```json
{
  "mcpServers": {
    "web-search": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-websearch/dist/index.js"],
      "env": {
        "SEARCH_BASE_URL": "https://api.example.com/v1",
        "SEARCH_API_KEY": "${SEARCH_API_KEY}",
        "SEARCH_MODEL": "your-model"
      }
    }
  }
}
```

### Run with Docker

A distroless image is published to the GitHub Container Registry. The server speaks over
stdio, so run it with stdin attached (`-i`) and supply configuration via environment
variables:

```bash
docker run -i --rm \
  -e SEARCH_BASE_URL=https://api.example.com/v1 \
  -e SEARCH_API_KEY="$SEARCH_API_KEY" \
  -e SEARCH_MODEL=your-model \
  ghcr.io/jo-hoe/mcp-websearch
```

To launch it from an MCP client, use `docker` as the command:

```json
{
  "mcpServers": {
    "web-search": {
      "command": "docker",
      "args": [
        "run", "-i", "--rm",
        "-e", "SEARCH_BASE_URL",
        "-e", "SEARCH_API_KEY",
        "-e", "SEARCH_MODEL",
        "ghcr.io/jo-hoe/mcp-websearch"
      ],
      "env": {
        "SEARCH_BASE_URL": "https://api.example.com/v1",
        "SEARCH_API_KEY": "${SEARCH_API_KEY}",
        "SEARCH_MODEL": "your-model"
      }
    }
  }
}
```

> Passing `-e SEARCH_API_KEY` (name only) forwards the value from the client's `env` block
> without baking it into the `args`. For other ways to supply the key — `--env-file`,
> Docker secrets, secret managers — see
> [SECURITY.md](./SECURITY.md#docker-specifics). The image never contains a key.

To build the image locally instead of pulling it, see [Run from source](#run-from-source-without-npm)
and `docker build -t mcp-websearch .`.

## Configuration (environment variables)

| Variable               | Required | Description                                                                 |
| ---------------------- | -------- | --------------------------------------------------------------------------- |
| `SEARCH_BASE_URL`      | yes      | Base URL of the OpenAI-compatible API (e.g. `https://api.example.com/v1`).  |
| `SEARCH_API_KEY`       | yes      | Bearer token sent as `Authorization: Bearer <key>`.                         |
| `SEARCH_MODEL`         | no\*     | Default model name. \*Required unless every call passes a `model` argument. |
| `SEARCH_SYSTEM_PROMPT` | no       | Overrides the built-in concise-answer system prompt.                        |

If `SEARCH_API_KEY` (or `SEARCH_BASE_URL`) is missing, the tool raises an error naming
the variable to set. If neither `SEARCH_MODEL` nor a per-call `model` is provided, it
raises a clear configuration error.

## Tool: `web_search`

| Parameter    | Type                                    | Required | Sent to backend as     |
| ------------ | --------------------------------------- | -------- | ---------------------- |
| `query`      | string                                  | yes      | user message content   |
| `max_tokens` | integer                                 | no       | `max_tokens`           |
| `recency`    | `"day" \| "week" \| "month" \| "year"`  | no       | `search_recency_filter`|
| `domains`    | string[]                                | no       | `search_domain_filter` |
| `model`      | string                                  | no       | `model` (overrides default) |

Every optional parameter is **omitted from the outbound request body when not provided**.

**Returns** an MCP tool result with:

- **text content**: the markdown answer, with a `### Sources` block appended when
  citations are present.
- **structured content**: `{ answer, citations: [{ title?, url }], model? }`.
- **usage metadata**: `{ prompt_tokens, completion_tokens, total_tokens }` when the
  backend response includes a `usage` block.

### Citations

The server renders citations from whichever shape the backend returns (structured is
checked first):

- **Structured** (`message.extensions.citations`): a `### Sources` list of
  `<n>. [<title>](<url>)`. A citation with no title uses its url as the link text.
- **Plain urls** (`<response>.citations`): inline numeric markers like `[1]` in the
  answer are rewritten to `[[1](url)]`, and a `### Sources` list of `<n>. [<url>](<url>)`
  is appended. Markers are matched as whole integers, so rewriting `[1]` never corrupts
  `[10]` or `[11]`; a marker with no matching url is left untouched.
- **Neither**: the raw answer is returned with no `### Sources` block and an empty
  citation list.

## MCP client configuration

### `.mcp.json` (Claude Code / generic)

```json
{
  "mcpServers": {
    "web-search": {
      "command": "npx",
      "args": ["-y", "@jo-hoe/mcp-websearch"],
      "env": {
        "SEARCH_BASE_URL": "https://api.example.com/v1",
        "SEARCH_API_KEY": "${SEARCH_API_KEY}",
        "SEARCH_MODEL": "your-model"
      }
    }
  }
}
```

> **API key:** the example uses `${SEARCH_API_KEY}` so the real key lives in your
> environment, not in the committed config. Clients that support variable interpolation
> expand it at launch; otherwise substitute the literal key. See
> [SECURITY.md](./SECURITY.md#how-to-provide-the-api-key-best--simplest) for the full set
> of options (secret managers, env files, Docker secrets).

### Cline (VS Code)

Add to Cline's MCP settings (`cline_mcp_settings.json`):

```json
{
  "mcpServers": {
    "web-search": {
      "command": "npx",
      "args": ["-y", "@jo-hoe/mcp-websearch"],
      "env": {
        "SEARCH_BASE_URL": "https://api.example.com/v1",
        "SEARCH_API_KEY": "${env:SEARCH_API_KEY}",
        "SEARCH_MODEL": "your-model"
      }
    }
  }
}
```

## How it works

### Architecture / request flow

```mermaid
flowchart LR
    client["MCP client"]
    subgraph server["mcp-websearch (stdio)"]
        direction LR
        rb["request-builder<br/>build JSON body<br/>(omit absent optionals)"]
        hc["http-client<br/>POST + retry"]
        cit["citations<br/>interpret completion"]
        res["result<br/>markdown + structured<br/>+ usage"]
        rb --> hc --> cit --> res
    end
    backend["OpenAI-compatible<br/>/chat/completions"]

    client -->|"web_search(query, …)"| rb
    hc -->|"POST + Bearer token"| backend
    backend -->|"chat completion"| hc
    res -->|"tool result"| client
```

### Retry / backoff

Up to **3 attempts**, retrying on HTTP 429, any 5xx, and network/timeout errors with
capped exponential backoff (honouring a parseable `Retry-After` header). Other 4xx
responses are surfaced immediately and not retried.

```mermaid
flowchart TD
    start(["POST attempt n"]) --> resp{"outcome?"}
    resp -->|"2xx"| ok(["return response"])
    resp -->|"4xx (not 429)"| fail(["raise SearchError now"])
    resp -->|"429 / 5xx / network"| retryable{"attempts left?"}
    retryable -->|"no"| exhaust(["raise SearchError"])
    retryable -->|"yes"| wait["wait: Retry-After<br/>else capped backoff"]
    wait --> start
```

### Citation interpretation

```mermaid
flowchart TD
    a["assistant message content"] --> s{"message.extensions<br/>.citations present?"}
    s -->|"yes"| structured["render ### Sources<br/>n. [title|url](url)"]
    s -->|"no"| p{"response.citations<br/>(url strings) present?"}
    p -->|"yes"| plain["rewrite [n] → [[n](url)]<br/>+ append ### Sources"]
    p -->|"no"| none["raw answer<br/>no Sources, empty list"]
```

## Backend example: a Perplexity search model

> This is an **example only**, not a default — the server hardcodes no vendor. It works
> with any endpoint that speaks the OpenAI `/chat/completions` shape. Perplexity's API is
> OpenAI-compatible, so its search models (e.g. `sonar`) can be used directly.

```json
{
  "mcpServers": {
    "web-search": {
      "command": "npx",
      "args": ["-y", "@jo-hoe/mcp-websearch"],
      "env": {
        "SEARCH_BASE_URL": "https://api.perplexity.ai",
        "SEARCH_API_KEY": "your-perplexity-key",
        "SEARCH_MODEL": "sonar"
      }
    }
  }
}
```

With such a backend, the `recency` and `domains` arguments map to the
`search_recency_filter` and `search_domain_filter` request fields that search models
commonly understand.

## Development

```bash
npm install
npm test      # node:test suite (no network)
npm run lint  # oxlint
npm run build # tsc → dist/
```

### Why these tools

- **`node:test`** as the runner: zero extra runtime dependency, built into Node — it
  keeps the dependency surface minimal as the spec asks. `tsx` (dev-only) runs the
  TypeScript tests directly, so there is no build step before testing.
- **`oxlint`** (Rust-based) as the linter: it does not depend on TypeScript or
  `typescript-eslint`, so it stays compatible with the latest TypeScript releases, and
  it is fast.
- **`zod`**: the MCP SDK uses it to define typed tool input/output schemas, which gives
  strong typing and request validation at the tool boundary.

### Testing approach

Unit tests mock HTTP by injecting a stub `fetch` (and a no-op `sleep`) into the code —
**no real network**. Each test name states the behaviour it pins. One opt-in **live
integration test** performs a real call and **auto-skips** unless both `SEARCH_BASE_URL`
and `SEARCH_API_KEY` are set.

## Releasing

Releases use npm **staged publishing** with **trusted publishing** (OIDC) — CI stages the
release, and a maintainer then approves it with 2FA. There is no long-lived npm token in the
repository; the package has a trusted publisher configured on npmjs.com pointing at this repo
and the `ci.yml` workflow, with only the staged-publish permission granted (direct `npm publish`
is intentionally disabled).

To cut a release:

1. Bump the `version` in `package.json`, commit, and push a matching tag:

   ```bash
   git tag v0.1.1
   git push origin v0.1.1
   ```

2. The tag triggers the `publish` job in [`.github/workflows/ci.yml`](./.github/workflows/ci.yml),
   which runs after lint and tests pass and **stages** the release with
   [provenance](https://docs.npmjs.com/generating-provenance-statements)
   (`npm stage publish --provenance --access public`). The version is **not** public yet.

3. Approve the staged release with your 2FA (proof-of-presence — this step cannot be automated):

   ```bash
   npm stage list                 # find the staged version's <stage-id>
   npm stage view <stage-id>      # optional: inspect what was staged
   npm stage approve <stage-id>   # prompts for your OTP, then publishes publicly
   ```

   (You can also approve or reject from the package page on npmjs.com.)

This keeps a human + 2FA gate on every release: even a compromised workflow can only *stage* a
package, never publish one to the public registry.

> **Note:** `0.1.0` was published directly for the initial bootstrap (before the trusted
> publisher existed). Every release from `0.1.1` onward goes through the staged flow above.

## License

MIT — see [LICENSE](./LICENSE).
