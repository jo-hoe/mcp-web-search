import { SearchError } from "./errors.js";
import { buildRequestBody } from "./request-builder.js";
import { postChatCompletion, type HttpDeps } from "./http-client.js";
import { interpretResponse } from "./citations.js";
import { isRecord } from "./guards.js";
import type {
  ChatCompletionResponse,
  Config,
  SearchInput,
  SearchResult,
  Usage,
} from "./types.js";

async function parseJson(response: Response): Promise<ChatCompletionResponse> {
  try {
    return (await response.json()) as ChatCompletionResponse;
  } catch {
    throw new SearchError("Search response was not valid JSON.");
  }
}

/** Extracts the assistant message content, or raises if it is missing (SR-15). */
function extractAnswer(response: ChatCompletionResponse): string {
  const content = response.choices?.[0]?.message?.content;
  if (typeof content !== "string") {
    throw new SearchError(
      "Search response was malformed: missing assistant message content.",
    );
  }
  return content;
}

/** Extracts a well-formed usage block, or `undefined` when absent (SR-9). */
function extractUsage(response: ChatCompletionResponse): Usage | undefined {
  const usage = response.usage;
  if (!isRecord(usage)) {
    return undefined;
  }
  const { prompt_tokens, completion_tokens, total_tokens } = usage;
  if (
    typeof prompt_tokens !== "number" ||
    typeof completion_tokens !== "number" ||
    typeof total_tokens !== "number"
  ) {
    return undefined;
  }
  return { prompt_tokens, completion_tokens, total_tokens };
}

function buildResult(
  response: ChatCompletionResponse,
): SearchResult {
  const { answer, citations } = interpretResponse(extractAnswer(response), response);
  const model = typeof response.model === "string" ? response.model : undefined;
  const usage = extractUsage(response);

  return {
    markdown: answer,
    structured:
      model === undefined
        ? { answer, citations }
        : { answer, citations, model },
    ...(usage !== undefined ? { usage } : {}),
  };
}

/**
 * Runs a single search end to end: build the request body, POST it (with
 * retries), then interpret the completion into markdown + structured content
 * and optional usage metadata (SR-9, SR-15).
 */
export async function runSearch(
  config: Config,
  input: SearchInput,
  deps: HttpDeps = {},
): Promise<SearchResult> {
  const body = buildRequestBody(config, input);
  const response = await postChatCompletion(config, body, deps);
  return buildResult(await parseJson(response));
}
