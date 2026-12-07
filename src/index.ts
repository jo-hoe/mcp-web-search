#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { loadConfig } from "./config.js";
import { registerWebSearchTool } from "./tool.js";
import { ConfigError } from "./errors.js";

const SERVER_INFO = { name: "mcp-web-search", version: "0.1.0" } as const;

async function main(): Promise<void> {
  const config = loadConfig();
  const server = new McpServer(SERVER_INFO);
  registerWebSearchTool(server, config);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  const message =
    error instanceof ConfigError
      ? error.message
      : `Failed to start mcp-web-search: ${String(error)}`;
  // stderr only: stdout is reserved for the MCP stdio protocol.
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
