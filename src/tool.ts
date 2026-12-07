import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import { ConfigError, SearchError } from "./errors.js";
import { runSearch } from "./search.js";
import { TOOL_DESCRIPTION, TOOL_NAME } from "./constants.js";
import { RECENCY_VALUES } from "./types.js";
import type { Config, SearchInput, SearchResult } from "./types.js";

/**
 * Input schema. Each field maps 1:1 to {@link SearchInput} with an exact type;
 * `recency` is a closed enum, not a free-form string (SR-2..SR-5, SR-19).
 */
const inputSchema = {
  query: z.string().min(1).describe("The search query."),
  max_tokens: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("Optional cap on the length of the generated answer."),
  recency: z
    .enum(RECENCY_VALUES)
    .optional()
    .describe("Optional recency window to restrict results."),
  domains: z
    .array(z.string())
    .optional()
    .describe("Optional list of domains to restrict the search to."),
  model: z
    .string()
    .optional()
    .describe("Optional per-call model override."),
} as const;

const citationSchema = z.object({
  title: z.string().optional(),
  url: z.string(),
});

/**
 * The validated argument type the handler receives, inferred from the input
 * schema. Asserting it is assignable to {@link SearchInput} (below) makes `tsc`
 * fail if the schema and the domain type ever drift apart — so the tool
 * boundary stays typed end to end, without a blind `as` cast.
 */
type ValidatedInput = z.infer<z.ZodObject<typeof inputSchema>>;

// Compile-time guarantee that the schema produces a valid SearchInput.
type AssertAssignable<A extends B, B> = A;
type _InputMatchesDomain = AssertAssignable<ValidatedInput, SearchInput>;

/** Output schema mirrors {@link SearchResult.structured} plus optional usage. */
const outputSchema = {
  answer: z.string(),
  citations: z.array(citationSchema),
  model: z.string().optional(),
  usage: z
    .object({
      prompt_tokens: z.number(),
      completion_tokens: z.number(),
      total_tokens: z.number(),
    })
    .optional(),
} as const;

function toToolResult(result: SearchResult): CallToolResult {
  const structuredContent = {
    answer: result.structured.answer,
    citations: result.structured.citations,
    ...(result.structured.model !== undefined
      ? { model: result.structured.model }
      : {}),
    ...(result.usage !== undefined ? { usage: result.usage } : {}),
  };

  return {
    content: [{ type: "text", text: result.markdown }],
    structuredContent,
  };
}

function toErrorResult(error: unknown): CallToolResult {
  const message =
    error instanceof ConfigError || error instanceof SearchError
      ? error.message
      : `Unexpected error during web search: ${String(error)}`;
  return {
    content: [{ type: "text", text: message }],
    isError: true,
  };
}

/**
 * Registers the read-only `web_search` tool on the given server, wiring the
 * typed input/output schemas and the MCP annotations (`readOnlyHint`,
 * `openWorldHint`) that describe its behaviour (SR-19).
 */
export function registerWebSearchTool(server: McpServer, config: Config): void {
  server.registerTool(
    TOOL_NAME,
    {
      title: "Web Search",
      description: TOOL_DESCRIPTION,
      inputSchema,
      outputSchema,
      annotations: {
        title: "Web Search",
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async (args: ValidatedInput): Promise<CallToolResult> => {
      try {
        const result = await runSearch(config, args);
        return toToolResult(result);
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );
}
