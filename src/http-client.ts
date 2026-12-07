import { SearchError } from "./errors.js";
import {
  BACKOFF_BASE_MS,
  BACKOFF_CAP_MS,
  CHAT_COMPLETIONS_PATH,
  MAX_ATTEMPTS,
} from "./constants.js";
import type { ChatRequestBody, Config } from "./types.js";

type FetchImpl = typeof globalThis.fetch;
type SleepFn = (ms: number) => Promise<void>;

/** Injectable IO for testability; defaults use the platform implementations. */
export interface HttpDeps {
  readonly fetchImpl?: FetchImpl;
  readonly sleep?: SleepFn;
}

const defaultSleep: SleepFn = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** HTTP 429 and any 5xx are retryable; other statuses are not (SR-13, SR-17). */
function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/** Exponential backoff for attempt `n` (0-based), capped (SR-17). */
function backoffMs(attempt: number): number {
  return Math.min(BACKOFF_BASE_MS * 2 ** attempt, BACKOFF_CAP_MS);
}

/**
 * Parses a `Retry-After` header: either delay-seconds or an HTTP-date.
 * Returns a non-negative millisecond delay, or `undefined` if unparseable.
 */
function parseRetryAfter(header: string | null): number | undefined {
  if (!header) {
    return undefined;
  }
  const seconds = Number(header);
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000);
  }
  const dateMs = Date.parse(header);
  return Number.isNaN(dateMs) ? undefined : Math.max(0, dateMs - Date.now());
}

/** Delay before the next attempt: honour Retry-After when parseable (SR-17). */
function nextDelayMs(response: Response, attempt: number): number {
  return parseRetryAfter(response.headers.get("retry-after")) ?? backoffMs(attempt);
}

async function readErrorBody(response: Response): Promise<string> {
  try {
    const text = (await response.text()).trim();
    return text.length > 0 ? `: ${text.slice(0, 500)}` : "";
  } catch {
    return "";
  }
}

async function httpError(response: Response): Promise<SearchError> {
  const detail = await readErrorBody(response);
  return new SearchError(
    `Search request failed with HTTP ${response.status} ${response.statusText}${detail}`,
  );
}

function buildRequestInit(config: Config, body: ChatRequestBody): RequestInit {
  return {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  };
}

/** Outcome of one attempt: a usable response, or a signal to retry/throw. */
type AttemptOutcome =
  | { readonly kind: "ok"; readonly response: Response }
  | { readonly kind: "retry"; readonly delayMs: number; readonly error: SearchError }
  | { readonly kind: "fail"; readonly error: SearchError };

async function attemptOnce(
  config: Config,
  body: ChatRequestBody,
  init: RequestInit,
  fetchImpl: FetchImpl,
  attempt: number,
): Promise<AttemptOutcome> {
  const url = `${config.baseUrl}${CHAT_COMPLETIONS_PATH}`;
  try {
    const response = await fetchImpl(url, init);
    if (response.ok) {
      return { kind: "ok", response };
    }
    const error = await httpError(response);
    return isRetryableStatus(response.status)
      ? { kind: "retry", delayMs: nextDelayMs(response, attempt), error }
      : { kind: "fail", error };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return {
      kind: "retry",
      delayMs: backoffMs(attempt),
      error: new SearchError(`Search request failed: ${message}`),
    };
  }
}

/**
 * POSTs the request body to the chat-completions endpoint with up to
 * {@link MAX_ATTEMPTS} attempts, retrying on 429/5xx/network errors with capped
 * exponential backoff (honouring `Retry-After`). Non-retryable errors surface
 * immediately; exhausting retries raises the last error (SR-10, SR-13..SR-17).
 */
export async function postChatCompletion(
  config: Config,
  body: ChatRequestBody,
  deps: HttpDeps = {},
): Promise<Response> {
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  const sleep = deps.sleep ?? defaultSleep;
  const init = buildRequestInit(config, body);

  let lastError: SearchError | undefined;
  // Retries are inherently sequential: each attempt depends on the previous one
  // having failed, so awaiting in the loop is correct (not parallelisable).
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // oxlint-disable-next-line no-await-in-loop
    const outcome = await attemptOnce(config, body, init, fetchImpl, attempt);
    if (outcome.kind === "ok") {
      return outcome.response;
    }
    if (outcome.kind === "fail") {
      throw outcome.error;
    }
    lastError = outcome.error;
    const isLastAttempt = attempt === MAX_ATTEMPTS - 1;
    if (!isLastAttempt) {
      // oxlint-disable-next-line no-await-in-loop
      await sleep(outcome.delayMs);
    }
  }
  throw lastError ?? new SearchError("Search request failed after retries.");
}
