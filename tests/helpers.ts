/**
 * Shared test helpers. No real network: `fetch` is always provided explicitly
 * to the code under test via dependency injection (never a global stub needed).
 */
import type { Config } from "../src/types.js";

export const TEST_CONFIG: Config = {
  baseUrl: "https://api.example.test/v1",
  apiKey: "test-key-123",
  defaultModel: "test-model",
  systemPrompt: "You are a test assistant.",
};

/** Builds a Response-like object for a stubbed fetch. */
export function jsonResponse(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  const status = init.status ?? 200;
  return new Response(JSON.stringify(body), {
    status,
    statusText: statusText(status),
    headers: { "content-type": "application/json", ...init.headers },
  });
}

/** Builds a non-JSON / error Response with an optional Retry-After header. */
export function textResponse(
  text: string,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  const status = init.status ?? 500;
  return new Response(text, {
    status,
    statusText: statusText(status),
    headers: init.headers,
  });
}

function statusText(status: number): string {
  const map: Record<number, string> = {
    200: "OK",
    400: "Bad Request",
    401: "Unauthorized",
    403: "Forbidden",
    429: "Too Many Requests",
    500: "Internal Server Error",
    503: "Service Unavailable",
  };
  return map[status] ?? "";
}

/** A fetch stub that returns queued responses (or throws queued errors) in order. */
export interface FetchStub {
  readonly fetchImpl: typeof globalThis.fetch;
  readonly calls: { url: string; init: RequestInit | undefined }[];
}

export function stubFetch(
  outcomes: readonly (Response | Error)[],
): FetchStub {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  let index = 0;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    const outcome = outcomes[Math.min(index, outcomes.length - 1)];
    index += 1;
    if (outcome instanceof Error) {
      throw outcome;
    }
    return outcome;
  }) as typeof globalThis.fetch;
  return { fetchImpl, calls };
}

/** A no-op sleep so retry tests never wait on real timers. */
export const noSleep = async (): Promise<void> => {};

/** Parses the JSON body sent in a recorded fetch call. */
export function parseSentBody(init: RequestInit | undefined): Record<string, unknown> {
  if (!init || typeof init.body !== "string") {
    throw new Error("expected a string request body");
  }
  return JSON.parse(init.body) as Record<string, unknown>;
}
