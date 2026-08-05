const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

export function sanitizePayload(payload: unknown): unknown {
  if (typeof payload === "string") {
    return payload.replace(EMAIL_PATTERN, "[redacted-email]");
  }

  if (Array.isArray(payload)) {
    return payload.map(sanitizePayload);
  }

  if (payload && typeof payload === "object") {
    return Object.fromEntries(
      Object.entries(payload).map(([key, value]) => [key, sanitizePayload(value)])
    );
  }

  return payload;
}
