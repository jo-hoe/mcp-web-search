/** Centralised constants so defaults live in exactly one place. */

export const TOOL_NAME = "web_search";

export const DEFAULT_SYSTEM_PROMPT =
  "You are a web search assistant. Answer the user's query concisely and " +
  "factually using up-to-date information, and cite your sources.";

export const TOOL_DESCRIPTION =
  "Search the open web and return a concise, cited answer. Use this for " +
  "time-sensitive, version-specific, or post-training-cutoff questions — " +
  "anything where fresh, up-to-date information from the live web matters. " +
  "Read-only: it only queries the web and never modifies anything.";

/** Retry/backoff policy. */
export const MAX_ATTEMPTS = 3;
export const BACKOFF_BASE_MS = 500;
export const BACKOFF_CAP_MS = 8000;

export const CHAT_COMPLETIONS_PATH = "/chat/completions";
