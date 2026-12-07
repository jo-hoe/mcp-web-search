/** Small, shared runtime type guards used when validating untyped wire data. */

/** Narrows an unknown value to a plain object (non-null, typeof "object"). */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Returns the value when it is a string, otherwise `undefined`. */
export function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
