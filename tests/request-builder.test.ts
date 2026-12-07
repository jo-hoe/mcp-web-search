import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildRequestBody } from "../src/request-builder.js";
import { ConfigError } from "../src/errors.js";
import { TEST_CONFIG } from "./helpers.js";
import type { Config, SearchInput } from "../src/types.js";

describe("request-builder", () => {
  it("SR-1: required-only call sends model + system prompt + query and omits optional fields", () => {
    const body = buildRequestBody(TEST_CONFIG, { query: "hello world" });

    assert.equal(body.model, "test-model");
    assert.deepEqual(body.messages, [
      { role: "system", content: TEST_CONFIG.systemPrompt },
      { role: "user", content: "hello world" },
    ]);
    assert.ok(!("max_tokens" in body));
    assert.ok(!("search_recency_filter" in body));
    assert.ok(!("search_domain_filter" in body));
  });

  it("SR-18: the configured system prompt is used as the system message", () => {
    const config: Config = { ...TEST_CONFIG, systemPrompt: "CUSTOM PROMPT" };
    const body = buildRequestBody(config, { query: "q" });
    assert.equal(body.messages[0]?.content, "CUSTOM PROMPT");
  });

  it("SR-2: max_tokens appears under 'max_tokens' when provided, absent otherwise", () => {
    const withValue = buildRequestBody(TEST_CONFIG, { query: "q", max_tokens: 256 });
    assert.equal(withValue.max_tokens, 256);

    const without = buildRequestBody(TEST_CONFIG, { query: "q" });
    assert.ok(!("max_tokens" in without));
  });

  it("SR-3: recency appears under 'search_recency_filter' when provided, absent otherwise", () => {
    const withValue = buildRequestBody(TEST_CONFIG, { query: "q", recency: "week" });
    assert.equal(withValue.search_recency_filter, "week");

    const without = buildRequestBody(TEST_CONFIG, { query: "q" });
    assert.ok(!("search_recency_filter" in without));
  });

  it("SR-4: domains appears under 'search_domain_filter' when provided, absent otherwise", () => {
    const withValue = buildRequestBody(TEST_CONFIG, {
      query: "q",
      domains: ["example.com", "docs.rs"],
    });
    assert.deepEqual(withValue.search_domain_filter, ["example.com", "docs.rs"]);

    const without = buildRequestBody(TEST_CONFIG, { query: "q" });
    assert.ok(!("search_domain_filter" in without));
  });

  it("SR-5: per-call model overrides the configured default", () => {
    const body = buildRequestBody(TEST_CONFIG, { query: "q", model: "override-model" });
    assert.equal(body.model, "override-model");
  });

  it("SR-5: configured default model is used when no per-call model is given", () => {
    const body = buildRequestBody(TEST_CONFIG, { query: "q" });
    assert.equal(body.model, "test-model");
  });

  it("SR-12: missing both default and per-call model raises a clear ConfigError", () => {
    const config: Config = {
      baseUrl: TEST_CONFIG.baseUrl,
      apiKey: TEST_CONFIG.apiKey,
      systemPrompt: TEST_CONFIG.systemPrompt,
    };
    const input: SearchInput = { query: "q" };
    assert.throws(() => buildRequestBody(config, input), (error: unknown) => {
      assert.ok(error instanceof ConfigError);
      assert.match(error.message, /model/i);
      return true;
    });
  });

  it("SR-12: a per-call model satisfies the requirement when no default is configured", () => {
    const config: Config = {
      baseUrl: TEST_CONFIG.baseUrl,
      apiKey: TEST_CONFIG.apiKey,
      systemPrompt: TEST_CONFIG.systemPrompt,
    };
    const body = buildRequestBody(config, { query: "q", model: "from-call" });
    assert.equal(body.model, "from-call");
  });
});
