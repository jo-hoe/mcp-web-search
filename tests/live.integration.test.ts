import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { loadConfig } from "../src/config.js";
import { runSearch } from "../src/search.js";

/**
 * SR-20: Opt-in live integration test. It performs a real network call against
 * the configured OpenAI-compatible endpoint and therefore auto-skips unless
 * BOTH SEARCH_BASE_URL and SEARCH_API_KEY are present in the environment.
 */
const live = Boolean(process.env.SEARCH_BASE_URL && process.env.SEARCH_API_KEY);

describe("live integration", { skip: !live && "SEARCH_BASE_URL/SEARCH_API_KEY not set" }, () => {
  it("SR-20: performs a real web_search against the configured backend", async () => {
    const config = loadConfig();
    const result = await runSearch(config, {
      query: "What is the Model Context Protocol?",
      max_tokens: 256,
    });

    assert.equal(typeof result.markdown, "string");
    assert.ok(result.markdown.length > 0);
    assert.ok(Array.isArray(result.structured.citations));
  });
});
