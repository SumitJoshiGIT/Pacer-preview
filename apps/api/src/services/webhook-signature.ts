import crypto from "node:crypto";

function buildHmacDigest(secret: string, payload: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export function verifyGithubSignature(
  payload: unknown,
  providedSignature: string | undefined,
  secret: string
): boolean {
  if (!providedSignature?.startsWith("sha256=")) {
    return false;
  }

  const payloadString = typeof payload === "string" ? payload : JSON.stringify(payload);
  const expectedSignature = `sha256=${buildHmacDigest(secret, payloadString)}`;

  if (providedSignature.length !== expectedSignature.length) {
    return false;
  }

  return crypto.timingSafeEqual(Buffer.from(providedSignature), Buffer.from(expectedSignature));
}

export function verifyStripeSignature(
  payload: unknown,
  providedSignature: string | undefined,
  secret: string | undefined
): boolean {
  if (!secret) {
    return false;
  }

  if (!providedSignature) {
    return false;
  }

  const parts = Object.fromEntries(
    providedSignature.split(",").map((token) => {
      const [key, value] = token.split("=");
      return [key, value];
    })
  );
  const timestamp = parts.t;
  const v1 = parts.v1;

  if (!timestamp || !v1) {
    return false;
  }

  const payloadString = typeof payload === "string" ? payload : JSON.stringify(payload);
  const signedPayload = `${timestamp}.${payloadString}`;
  const expectedSignature = buildHmacDigest(secret, signedPayload);

  if (v1.length !== expectedSignature.length) {
    return false;
  }

  return crypto.timingSafeEqual(Buffer.from(v1), Buffer.from(expectedSignature));
}
