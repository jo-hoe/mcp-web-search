import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { postChatCompletion } from "../src/http-client.js";
import { SearchError } from "../src/errors.js";
import {
  TEST_CONFIG,
  jsonResponse,
  textResponse,
  stubFetch,
  noSleep,
} from "./helpers.js";
import type { ChatRequestBody } from "../src/types.js";

const BODY: ChatRequestBody = {
  model: "test-model",
  messages: [{ role: "user", content: "q" }],
};

describe("http-client", () => {
  it("SR-10: POSTs to {baseUrl}/chat/completions with bearer auth and JSON content-type", async () => {
    const stub = stubFetch([jsonResponse({ ok: true })]);

    await postChatCompletion(TEST_CONFIG, BODY, { fetchImpl: stub.fetchImpl, sleep: noSleep });

    const call = stub.calls[0];
    assert.ok(call);
    assert.equal(call.url, "https://api.example.test/v1/chat/completions");
    assert.equal(call.init?.method, "POST");
    const headers = call.init?.headers as Record<string, string>;
    assert.equal(headers.Authorization, "Bearer test-key-123");
    assert.equal(headers["Content-Type"], "application/json");
  });

  it("SR-13: a non-retryable 4xx (400) is surfaced and not retried", async () => {
    const stub = stubFetch([textResponse("bad request", { status: 400 })]);

    await assert.rejects(
      () => postChatCompletion(TEST_CONFIG, BODY, { fetchImpl: stub.fetchImpl, sleep: noSleep }),
      (error: unknown) => {
        assert.ok(error instanceof SearchError);
        assert.match(error.message, /400/);
        return true;
      },
    );
    assert.equal(stub.calls.length, 1); // not retried
  });

  it("SR-13: a 401 is surfaced and not retried", async () => {
    const stub = stubFetch([textResponse("nope", { status: 401 })]);
    await assert.rejects(() =>
      postChatCompletion(TEST_CONFIG, BODY, { fetchImpl: stub.fetchImpl, sleep: noSleep }),
    );
    assert.equal(stub.calls.length, 1);
  });

  it("SR-14: a network error is surfaced as a clear SearchError after retries", async () => {
    const stub = stubFetch([
      new TypeError("fetch failed"),
      new TypeError("fetch failed"),
      new TypeError("fetch failed"),
    ]);

    await assert.rejects(
      () => postChatCompletion(TEST_CONFIG, BODY, { fetchImpl: stub.fetchImpl, sleep: noSleep }),
      (error: unknown) => {
        assert.ok(error instanceof SearchError);
        assert.match(error.message, /failed/i);
        return true;
      },
    );
    assert.equal(stub.calls.length, 3);
  });

  it("SR-16: a transient 500 followed by success returns the success", async () => {
    const stub = stubFetch([
      textResponse("boom", { status: 500 }),
      jsonResponse({ ok: true }),
    ]);

    const response = await postChatCompletion(TEST_CONFIG, BODY, {
      fetchImpl: stub.fetchImpl,
      sleep: noSleep,
    });

    assert.equal(response.status, 200);
    assert.equal(stub.calls.length, 2);
  });

  it("SR-16: three 500s in a row exhaust retries and raise", async () => {
    const stub = stubFetch([
      textResponse("boom", { status: 500 }),
      textResponse("boom", { status: 500 }),
      textResponse("boom", { status: 500 }),
    ]);

    await assert.rejects(
      () => postChatCompletion(TEST_CONFIG, BODY, { fetchImpl: stub.fetchImpl, sleep: noSleep }),
      (error: unknown) => {
        assert.ok(error instanceof SearchError);
        assert.match(error.message, /500/);
        return true;
      },
    );
    assert.equal(stub.calls.length, 3); // exactly MAX_ATTEMPTS
  });

  it("SR-17: 429 is retryable", async () => {
    const stub = stubFetch([
      textResponse("slow down", { status: 429 }),
      jsonResponse({ ok: true }),
    ]);

    const response = await postChatCompletion(TEST_CONFIG, BODY, {
      fetchImpl: stub.fetchImpl,
      sleep: noSleep,
    });

    assert.equal(response.status, 200);
    assert.equal(stub.calls.length, 2);
  });

  it("SR-17: a parseable Retry-After (seconds) is honoured for the backoff delay", async () => {
    const stub = stubFetch([
      textResponse("slow down", { status: 429, headers: { "retry-after": "2" } }),
      jsonResponse({ ok: true }),
    ]);
    const delays: number[] = [];
    const recordingSleep = async (ms: number): Promise<void> => {
      delays.push(ms);
    };

    await postChatCompletion(TEST_CONFIG, BODY, {
      fetchImpl: stub.fetchImpl,
      sleep: recordingSleep,
    });

    assert.deepEqual(delays, [2000]); // 2 seconds, not the exponential default
  });

  it("SR-17: exponential backoff is used when no Retry-After is present", async () => {
    const stub = stubFetch([
      textResponse("boom", { status: 500 }),
      textResponse("boom", { status: 500 }),
      jsonResponse({ ok: true }),
    ]);
    const delays: number[] = [];
    const recordingSleep = async (ms: number): Promise<void> => {
      delays.push(ms);
    };

    await postChatCompletion(TEST_CONFIG, BODY, {
      fetchImpl: stub.fetchImpl,
      sleep: recordingSleep,
    });

    // base 500ms * 2^attempt → 500 then 1000.
    assert.deepEqual(delays, [500, 1000]);
  });
});
