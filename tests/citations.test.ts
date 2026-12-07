import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { interpretResponse } from "../src/citations.js";
import type { ChatCompletionResponse } from "../src/types.js";

function withExtensionsCitations(citations: unknown): ChatCompletionResponse {
  return { choices: [{ message: { content: "answer", extensions: { citations } } }] };
}

function withTopLevelCitations(
  answer: string,
  citations: unknown,
): ChatCompletionResponse {
  return { choices: [{ message: { content: answer } }], citations };
}

describe("citations", () => {
  it("SR-6: structured citations render a Sources list and populate structured citations", () => {
    const response = withExtensionsCitations([
      { title: "First", url: "https://a.test" },
      { title: "Second", url: "https://b.test" },
    ]);

    const { answer, citations } = interpretResponse("The answer.", response);

    assert.match(answer, /### Sources/);
    assert.match(answer, /1\. \[First\]\(https:\/\/a\.test\)/);
    assert.match(answer, /2\. \[Second\]\(https:\/\/b\.test\)/);
    assert.deepEqual(citations, [
      { title: "First", url: "https://a.test" },
      { title: "Second", url: "https://b.test" },
    ]);
  });

  it("SR-6: a structured citation with no title falls back to its url as link text", () => {
    const response = withExtensionsCitations([{ url: "https://notitle.test" }]);

    const { answer, citations } = interpretResponse("Answer.", response);

    assert.match(answer, /1\. \[https:\/\/notitle\.test\]\(https:\/\/notitle\.test\)/);
    assert.deepEqual(citations, [{ url: "https://notitle.test" }]);
  });

  it("SR-7: plain-url citations rewrite inline markers to links and append Sources", () => {
    const response = withTopLevelCitations("See [1] and also [2].", [
      "https://one.test",
      "https://two.test",
    ]);

    const { answer, citations } = interpretResponse(
      "See [1] and also [2].",
      response,
    );

    assert.match(answer, /See \[\[1\]\(https:\/\/one\.test\)\]/);
    assert.match(answer, /\[\[2\]\(https:\/\/two\.test\)\]/);
    assert.match(answer, /### Sources/);
    assert.match(answer, /1\. \[https:\/\/one\.test\]\(https:\/\/one\.test\)/);
    assert.deepEqual(citations, [
      { url: "https://one.test" },
      { url: "https://two.test" },
    ]);
  });

  it("SR-7: whole-integer rule — rewriting [1] never corrupts [10] or [11]", () => {
    const urls = Array.from({ length: 11 }, (_, i) => `https://u${i + 1}.test`);
    const text = "refs [1] [10] [11]";
    const response = withTopLevelCitations(text, urls);

    const { answer } = interpretResponse(text, response);

    // Each marker is rewritten to the url at its own 1-based index, intact.
    assert.match(answer, /\[\[1\]\(https:\/\/u1\.test\)\]/);
    assert.match(answer, /\[\[10\]\(https:\/\/u10\.test\)\]/);
    assert.match(answer, /\[\[11\]\(https:\/\/u11\.test\)\]/);
    // The [1] rewrite must not have produced a corrupted "[[1]...]0" artifact.
    assert.doesNotMatch(answer, /u1\.test\)\]0/);
    assert.doesNotMatch(answer, /u1\.test\)\]1 /);
  });

  it("SR-7: markers with no corresponding url are left untouched", () => {
    const response = withTopLevelCitations("Has [1] and [3].", ["https://only.test"]);

    const { answer } = interpretResponse("Has [1] and [3].", response);

    assert.match(answer, /\[\[1\]\(https:\/\/only\.test\)\]/);
    assert.match(answer, /and \[3\]\./); // [3] untouched: no 3rd url
  });

  it("SR-8: no citations returns the raw answer, no Sources, empty citation list", () => {
    const response: ChatCompletionResponse = {
      choices: [{ message: { content: "Just an answer." } }],
    };

    const { answer, citations } = interpretResponse("Just an answer.", response);

    assert.equal(answer, "Just an answer.");
    assert.doesNotMatch(answer, /### Sources/);
    assert.deepEqual(citations, []);
  });

  it("SR-8: an empty structured citations array is treated as no citations", () => {
    const response = withExtensionsCitations([]);
    const { answer, citations } = interpretResponse("Answer.", response);
    assert.equal(answer, "Answer.");
    assert.deepEqual(citations, []);
  });
});
