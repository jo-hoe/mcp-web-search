import { ConfigError } from "./errors.js";
import { DEFAULT_SYSTEM_PROMPT } from "./constants.js";
import type { Config } from "./types.js";

/** Environment variable names. Generic — no vendor baked in. */
export const ENV = {
  baseUrl: "SEARCH_BASE_URL",
  apiKey: "SEARCH_API_KEY",
  model: "SEARCH_MODEL",
  systemPrompt: "SEARCH_SYSTEM_PROMPT",
} as const;

type Env = Record<string, string | undefined>;

function requireValue(env: Env, name: string): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new ConfigError(
      `Missing required configuration: set the ${name} environment variable.`,
    );
  }
  return value;
}

function optionalValue(env: Env, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

/**
 * Builds the resolved {@link Config} from the given environment.
 *
 * `baseUrl` and `apiKey` are mandatory; a missing value raises a
 * {@link ConfigError} naming the variable. `model` is optional here — the
 * absence of both a default model and a per-call override is validated later,
 * at request-build time, so a per-call `model` can still satisfy it.
 */
export function loadConfig(env: Env = process.env): Config {
  const baseUrl = requireValue(env, ENV.baseUrl).replace(/\/+$/, "");
  const apiKey = requireValue(env, ENV.apiKey);
  const defaultModel = optionalValue(env, ENV.model);
  const systemPrompt = optionalValue(env, ENV.systemPrompt) ?? DEFAULT_SYSTEM_PROMPT;

  return defaultModel === undefined
    ? { baseUrl, apiKey, systemPrompt }
    : { baseUrl, apiKey, systemPrompt, defaultModel };
}
