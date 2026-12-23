/**
 * Validates post-login redirect targets to prevent open redirects and login loops.
 * Only relative in-app paths starting with a single "/" are permitted.
 */
export function sanitizeRedirectPath(raw: string | null | undefined, fallback = "/"): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }
  const pathOnly = trimmed.split(/[?#]/)[0];
  if (pathOnly === "/login" || pathOnly === "/reset-password") {
    return fallback;
  }
  return trimmed;
}

/** Extracts a safe recovery flag from a URL hash (implicit flow password reset link). */
export function isRecoveryHash(hash: string): boolean {
  if (!hash) return false;
  const params = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  return params.get("type") === "recovery";
}
