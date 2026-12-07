import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { registerWebSearchTool } from "../src/tool.js";
import { TOOL_NAME } from "../src/constants.js";
import { TEST_CONFIG } from "./helpers.js";

type RegisteredTools = Record<
  string,
  {
    description?: string;
    annotations?: { readOnlyHint?: boolean; openWorldHint?: boolean };
    inputSchema?: unknown;
    outputSchema?: unknown;
  }
>;

function registeredTool(): RegisteredTools[string] {
  const server = new McpServer({ name: "test", version: "0.0.0" });
  registerWebSearchTool(server, TEST_CONFIG);
  // The McpServer exposes its registered tools on an internal map.
  const tools = (server as unknown as { _registeredTools: RegisteredTools })
    ._registeredTools;
  const tool = tools[TOOL_NAME];
  assert.ok(tool, `expected a registered '${TOOL_NAME}' tool`);
  return tool;
}

describe("tool registration", () => {
  it("SR-19: registers a tool named 'web_search'", () => {
    assert.doesNotThrow(() => registeredTool());
  });

  it("SR-19: the tool is annotated read-only and open-world", () => {
    const tool = registeredTool();
    assert.equal(tool.annotations?.readOnlyHint, true);
    assert.equal(tool.annotations?.openWorldHint, true);
  });

  it("SR-19: the description steers toward time-sensitive / post-cutoff questions", () => {
    const tool = registeredTool();
    const description = tool.description ?? "";
    assert.match(description, /time-sensitive|post-training-cutoff|up-to-date/i);
  });

  it("SR-19: the tool declares input and output schemas", () => {
    const tool = registeredTool();
    assert.ok(tool.inputSchema, "expected an input schema");
    assert.ok(tool.outputSchema, "expected an output schema");
  });
});
