# mcp-web-search

A small, generic **stdio [MCP](https://modelcontextprotocol.io) server** that exposes a single
tool, `web_search`. The tool forwards your query to **any OpenAI-compatible
`/chat/completions` endpoint** and returns a concise, citation-enriched markdown answer.

---

## What it is

- One tool: `web_search` — read-only, queries the open web via your configured backend.
- Runnable with zero install via `npx`.
- Node 18+, ESM, uses the built-in `fetch` (no HTTP client dependency).
- Dependencies kept minimal: the official MCP SDK and `zod` (used by the SDK for
  typed tool schemas).

## Install / run

```bash
npx mcp-web-search
```

The server communicates over stdio and is meant to be launched by an MCP client,
not run interactively.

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
      "args": ["-y", "mcp-web-search"],
      "env": {
        "SEARCH_BASE_URL": "https://api.example.com/v1",
        "SEARCH_API_KEY": "sk-...",
        "SEARCH_MODEL": "your-model"
      }
    }
  }
}
```

### Cline (VS Code)

Add to Cline's MCP settings (`cline_mcp_settings.json`):

```json
{
  "mcpServers": {
    "web-search": {
      "command": "npx",
      "args": ["-y", "mcp-web-search"],
      "env": {
        "SEARCH_BASE_URL": "https://api.example.com/v1",
        "SEARCH_API_KEY": "sk-...",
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
    subgraph server["mcp-web-search (stdio)"]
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

### Retry / backoff (SR-16, SR-17)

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

### Citation interpretation (SR-6, SR-7, SR-8)

```mermaid
flowchart TD
    a["assistant message content"] --> s{"message.extensions<br/>.citations present?"}
    s -->|"yes"| structured["render ### Sources<br/>n. [title|url](url)"]
    s -->|"no"| p{"response.citations<br/>(url strings) present?"}
    p -->|"yes"| plain["rewrite [n] → [[n](url)]<br/>+ append ### Sources"]
    p -->|"no"| none["raw answer<br/>no Sources, empty list"]
```

## Backend example: a Perplexity model behind an OpenAI-compatible proxy

> This is an **example only**, not a default. The server hardcodes no vendor. Here a
> proxy exposes a Perplexity search model through the OpenAI chat-completions shape.

```json
{
  "mcpServers": {
    "web-search": {
      "command": "npx",
      "args": ["-y", "mcp-web-search"],
      "env": {
        "SEARCH_BASE_URL": "https://your-proxy.example.com/openai/v1",
        "SEARCH_API_KEY": "proxy-token",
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
**no real network**. Each test name references the acceptance-criterion ID it covers.
One opt-in **live integration test** performs a real call and **auto-skips** unless both
`SEARCH_BASE_URL` and `SEARCH_API_KEY` are set.

## Traceability (spec criteria → tests)

Each acceptance criterion from the specification has a stable ID (`SR-n`) and is pinned
by at least one test whose name begins with that ID.

| ID    | Criterion                                                        | Test file(s)                 |
| ----- | ---------------------------------------------------------------- | ---------------------------- |
| SR-1  | Required-only call omits optional fields                         | `request-builder.test.ts`    |
| SR-2  | `max_tokens` present/absent                                      | `request-builder.test.ts`    |
| SR-3  | `recency` → `search_recency_filter`                              | `request-builder.test.ts`    |
| SR-4  | `domains` → `search_domain_filter`                               | `request-builder.test.ts`    |
| SR-5  | Per-call `model` override vs. configured default                 | `request-builder.test.ts`    |
| SR-6  | Structured citations + title→url fallback                        | `citations.test.ts`          |
| SR-7  | Plain-url rewrite + whole-integer rule + untouched markers       | `citations.test.ts`          |
| SR-8  | No citations → raw answer, no Sources, empty list                | `citations.test.ts`          |
| SR-9  | Structured content + usage present/absent                        | `search.test.ts`             |
| SR-10 | Headers + URL                                                    | `http-client.test.ts`        |
| SR-11 | Missing API key / base URL                                       | `config.test.ts`             |
| SR-12 | No model anywhere → config error                                 | `request-builder.test.ts`    |
| SR-13 | Non-retryable 4xx surfaced, not retried                          | `http-client.test.ts`        |
| SR-14 | Network error → clear error                                      | `http-client.test.ts`        |
| SR-15 | Malformed response → clear error                                 | `search.test.ts`             |
| SR-16 | Retry 500→success; three 500s exhaust                            | `http-client.test.ts`        |
| SR-17 | Retry triggers + backoff + Retry-After                           | `http-client.test.ts`        |
| SR-18 | System-prompt override + default                                 | `request-builder.test.ts`, `config.test.ts` |
| SR-19 | Annotations + description steer + schemas                        | `tool.test.ts`               |
| SR-20 | Live test auto-skips unless env set                              | `live.integration.test.ts`   |

## License

MIT — see [LICENSE](./LICENSE).
