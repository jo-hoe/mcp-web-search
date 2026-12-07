/**
 * Defense-in-depth sanitizers for backend-supplied citation data.
 *
 * Citations come from a semi-trusted backend. The rendered markdown is returned
 * to an MCP client (sanitization is ultimately the client's responsibility),
 * but we still neutralise the few characters that would let a malicious `title`
 * or `url` break out of markdown link syntax, and we refuse non-web URL schemes.
 * For well-formed inputs these are no-ops, so spec-defined output is preserved.
 */

const ALLOWED_URL_SCHEMES = new Set(["http:", "https:"]);

/**
 * Escapes characters in a link label that would otherwise terminate the `[...]`
 * span or inject a new line. Normal text passes through unchanged.
 */
export function escapeLinkLabel(label: string): string {
  return label
    .replace(/\\/g, "\\\\")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
    .replace(/[\r\n]+/g, " ");
}

/**
 * Returns a safe markdown link target for `url`, or `undefined` when the URL is
 * unparseable or uses a non-web scheme (e.g. `javascript:`). The returned value
 * has spaces and parentheses percent-encoded so it cannot close the `(...)`.
 */
export function safeLinkTarget(url: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (!ALLOWED_URL_SCHEMES.has(parsed.protocol)) {
    return undefined;
  }
  return url.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29");
}
