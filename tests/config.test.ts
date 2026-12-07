import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { loadConfig, ENV } from "../src/config.js";
import { ConfigError } from "../src/errors.js";
import { DEFAULT_SYSTEM_PROMPT } from "../src/constants.js";

const BASE = { [ENV.baseUrl]: "https://api.example.test/v1", [ENV.apiKey]: "key" };

describe("config", () => {
  it("SR-11: missing SEARCH_API_KEY raises a clear error naming the variable", () => {
    const env = { [ENV.baseUrl]: "https://api.example.test" };
    assert.throws(() => loadConfig(env), (error: unknown) => {
      assert.ok(error instanceof ConfigError);
      assert.match(error.message, new RegExp(ENV.apiKey));
      return true;
    });
  });

  it("SR-11: missing SEARCH_BASE_URL raises a clear error naming the variable", () => {
    const env = { [ENV.apiKey]: "key" };
    assert.throws(() => loadConfig(env), (error: unknown) => {
      assert.ok(error instanceof ConfigError);
      assert.match(error.message, new RegExp(ENV.baseUrl));
      return true;
    });
  });

  it("SR-18: uses the default system prompt when SEARCH_SYSTEM_PROMPT is unset", () => {
    const config = loadConfig({ ...BASE });
    assert.equal(config.systemPrompt, DEFAULT_SYSTEM_PROMPT);
  });

  it("SR-18: SEARCH_SYSTEM_PROMPT overrides the default system prompt", () => {
    const config = loadConfig({ ...BASE, [ENV.systemPrompt]: "Custom." });
    assert.equal(config.systemPrompt, "Custom.");
  });

  it("SR-12: SEARCH_MODEL is optional at load time (absence is allowed here)", () => {
    const config = loadConfig({ ...BASE });
    assert.equal(config.defaultModel, undefined);
  });

  it("SEARCH_MODEL is captured as the default model when set", () => {
    const config = loadConfig({ ...BASE, [ENV.model]: "cfg-model" });
    assert.equal(config.defaultModel, "cfg-model");
  });

  it("strips a trailing slash from the base URL", () => {
    const config = loadConfig({ ...BASE, [ENV.baseUrl]: "https://api.example.test/v1/" });
    assert.equal(config.baseUrl, "https://api.example.test/v1");
  });
});
