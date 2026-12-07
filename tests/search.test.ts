import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { runSearch } from "../src/search.js";
import { SearchError } from "../src/errors.js";
import { TEST_CONFIG, jsonResponse, textResponse, stubFetch, noSleep } from "./helpers.js";

function completion(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    model: "test-model",
    choices: [{ message: { content: "An answer." } }],
    ...overrides,
  };
}

describe("search (orchestration)", () => {
  it("SR-9: structured content carries answer, citations, and model", async () => {
    const stub = stubFetch([
      jsonResponse(
        completion({
          choices: [
            {
              message: {
                content: "Answer.",
                extensions: { citations: [{ title: "T", url: "https://x.test" }] },
              },
            },
          ],
        }),
      ),
    ]);

    const result = await runSearch(TEST_CONFIG, { query: "q" }, {
      fetchImpl: stub.fetchImpl,
      sleep: noSleep,
    });

    assert.equal(result.structured.model, "test-model");
    assert.deepEqual(result.structured.citations, [{ title: "T", url: "https://x.test" }]);
    assert.match(result.markdown, /### Sources/);
    assert.equal(result.structured.answer, result.markdown);
  });

  it("SR-9: usage metadata is present when the response includes a usage block", async () => {
    const stub = stubFetch([
      jsonResponse(
        completion({
          usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
        }),
      ),
    ]);

    const result = await runSearch(TEST_CONFIG, { query: "q" }, {
      fetchImpl: stub.fetchImpl,
      sleep: noSleep,
    });

    assert.deepEqual(result.usage, {
      prompt_tokens: 10,
      completion_tokens: 20,
      total_tokens: 30,
    });
  });

  it("SR-9: usage metadata is absent when the response has no usage block", async () => {
    const stub = stubFetch([jsonResponse(completion({}))]);

    const result = await runSearch(TEST_CONFIG, { query: "q" }, {
      fetchImpl: stub.fetchImpl,
      sleep: noSleep,
    });

    assert.equal(result.usage, undefined);
  });

  it("SR-9: model is absent from structured content when the response omits it", async () => {
    const stub = stubFetch([
      jsonResponse({ choices: [{ message: { content: "Answer." } }] }),
    ]);

    const result = await runSearch(TEST_CONFIG, { query: "q" }, {
      fetchImpl: stub.fetchImpl,
      sleep: noSleep,
    });

    assert.equal(result.structured.model, undefined);
  });

  it("SR-15: a malformed response (missing message content) raises a clear SearchError", async () => {
    const stub = stubFetch([jsonResponse({ choices: [{ message: {} }] })]);

    await assert.rejects(
      () => runSearch(TEST_CONFIG, { query: "q" }, { fetchImpl: stub.fetchImpl, sleep: noSleep }),
      (error: unknown) => {
        assert.ok(error instanceof SearchError);
        assert.match(error.message, /malformed/i);
        return true;
      },
    );
  });

  it("SR-15: a non-JSON response body raises a clear SearchError", async () => {
    const stub = stubFetch([textResponse("<html>not json</html>", { status: 200 })]);

    await assert.rejects(
      () => runSearch(TEST_CONFIG, { query: "q" }, { fetchImpl: stub.fetchImpl, sleep: noSleep }),
      (error: unknown) => {
        assert.ok(error instanceof SearchError);
        assert.match(error.message, /json/i);
        return true;
      },
    );
  });
});
