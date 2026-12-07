import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { interpretResponse } from "../src/citations.js";
import { escapeLinkLabel, safeLinkTarget } from "../src/sanitize.js";
import type { ChatCompletionResponse } from "../src/types.js";

describe("sanitize (defense-in-depth against a malicious backend)", () => {
  it("escapeLinkLabel: leaves ordinary text unchanged", () => {
    assert.equal(escapeLinkLabel("A normal title"), "A normal title");
  });

  it("escapeLinkLabel: escapes brackets and collapses newlines", () => {
    assert.equal(escapeLinkLabel("evil] (x)"), "evil\\] (x)");
    assert.equal(escapeLinkLabel("line1\nline2"), "line1 line2");
  });

  it("safeLinkTarget: accepts http and https unchanged", () => {
    assert.equal(safeLinkTarget("https://a.test/x"), "https://a.test/x");
    assert.equal(safeLinkTarget("http://a.test"), "http://a.test");
  });

  it("safeLinkTarget: rejects javascript: and other non-web schemes", () => {
    assert.equal(safeLinkTarget("javascript:alert(1)"), undefined);
    assert.equal(safeLinkTarget("data:text/html,x"), undefined);
    assert.equal(safeLinkTarget("not a url"), undefined);
  });

  it("safeLinkTarget: percent-encodes parentheses and spaces so they can't close the link", () => {
    assert.equal(safeLinkTarget("https://a.test/p(1)"), "https://a.test/p%281%29");
  });

  it("structured citation with a javascript: url is dropped entirely (not a citation)", () => {
    const response: ChatCompletionResponse = {
      choices: [
        {
          message: {
            content: "answer",
            extensions: {
              citations: [
                { title: "Click", url: "javascript:alert(1)" },
                { title: "Real", url: "https://ok.test" },
              ],
            },
          },
        },
      ],
    };

    const { answer, citations } = interpretResponse("answer", response);
    // Only the safe citation survives; the javascript: one never surfaces.
    assert.doesNotMatch(answer, /javascript:/);
    assert.deepEqual(citations, [{ title: "Real", url: "https://ok.test" }]);
    assert.match(answer, /1\. \[Real\]\(https:\/\/ok\.test\)/);
  });

  it("structured citation with a bracket-injecting title is escaped", () => {
    const response: ChatCompletionResponse = {
      choices: [
        {
          message: {
            content: "answer",
            extensions: {
              citations: [{ title: "x](javascript:alert(1))", url: "https://ok.test" }],
            },
          },
        },
      ],
    };

    const { answer } = interpretResponse("answer", response);
    // The injected closing bracket is escaped, so the link target stays https://ok.test.
    assert.match(answer, /\(https:\/\/ok\.test\)/);
    assert.match(answer, /x\\\]/);
  });

  it("plain-url citation with a non-web scheme is dropped and its marker left untouched", () => {
    const response: ChatCompletionResponse = {
      choices: [{ message: { content: "see [1] and [2]" } }],
      citations: ["javascript:alert(1)", "https://real.test"],
    };

    const { answer, citations } = interpretResponse("see [1] and [2]", response);
    // The unsafe url is dropped, so only https://real.test remains as citation #1.
    assert.deepEqual(citations, [{ url: "https://real.test" }]);
    assert.doesNotMatch(answer, /\(javascript:/);
    assert.match(answer, /\[\[1\]\(https:\/\/real\.test\)\]/);
    // [2] has no corresponding (now-filtered) url, so it is left untouched.
    assert.match(answer, /and \[2\]/);
  });
});
