/**
 * Typed error hierarchy. The tool handler maps these to MCP error results with
 * clear, user-facing messages. Secrets (API keys) are never included.
 */

/** Raised when environment configuration is missing or invalid. */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

/** Raised when the search request fails (HTTP, network, or malformed response). */
export class SearchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SearchError";
  }
}
