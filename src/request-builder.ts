import { ConfigError } from "./errors.js";
import { ENV } from "./config.js";
import type { ChatRequestBody, Config, SearchInput } from "./types.js";

/**
 * Resolves the model for this call: per-call override wins, else the configured
 * default. If neither exists, raises a clear configuration error (SR-12).
 */
function resolveModel(config: Config, input: SearchInput): string {
  const model = input.model ?? config.defaultModel;
  if (!model) {
    throw new ConfigError(
      `No model specified: set the ${ENV.model} environment variable or pass ` +
        `a "model" argument to the tool.`,
    );
  }
  return model;
}

/**
 * Builds the JSON body for `{baseUrl}/chat/completions`.
 *
 * Optional inputs are copied to their spec-named fields only when provided, so
 * an absent input never appears in the body (SR-1..SR-5, SR-18).
 */
export function buildRequestBody(
  config: Config,
  input: SearchInput,
): ChatRequestBody {
  const body: ChatRequestBody = {
    model: resolveModel(config, input),
    messages: [
      { role: "system", content: config.systemPrompt },
      { role: "user", content: input.query },
    ],
  };

  return {
    ...body,
    ...(input.max_tokens !== undefined ? { max_tokens: input.max_tokens } : {}),
    ...(input.recency !== undefined
      ? { search_recency_filter: input.recency }
      : {}),
    ...(input.domains !== undefined
      ? { search_domain_filter: input.domains }
      : {}),
  };
}
