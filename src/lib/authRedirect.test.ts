import { describe, expect, it } from "vitest";
import { isRecoveryHash, sanitizeRedirectPath } from "./authRedirect";

describe("sanitizeRedirectPath", () => {
  it("keeps valid relative app paths including query and hash", () => {
    expect(sanitizeRedirectPath("/productie")).toBe("/productie");
    expect(sanitizeRedirectPath("/admin?tab=employees#top")).toBe("/admin?tab=employees#top");
    expect(sanitizeRedirectPath("/orderpicken?dag=2026-12-23")).toBe("/orderpicken?dag=2026-12-23");
  });

  it("blocks open redirects and invalid inputs", () => {
    expect(sanitizeRedirectPath("https://evil.example/phish")).toBe("/");
    expect(sanitizeRedirectPath("//evil.example")).toBe("/");
    expect(sanitizeRedirectPath("/\\evil.example")).toBe("/");
    expect(sanitizeRedirectPath("productie")).toBe("/");
    expect(sanitizeRedirectPath("")).toBe("/");
    expect(sanitizeRedirectPath(null)).toBe("/");
    expect(sanitizeRedirectPath(undefined)).toBe("/");
  });

  it("prevents redirect loops back to auth routes", () => {
    expect(sanitizeRedirectPath("/login")).toBe("/");
    expect(sanitizeRedirectPath("/login?next=/productie")).toBe("/");
    expect(sanitizeRedirectPath("/reset-password")).toBe("/");
    expect(sanitizeRedirectPath("/reset-password#type=recovery")).toBe("/");
  });
});

describe("isRecoveryHash", () => {
  it("detects Supabase recovery hashes", () => {
    expect(isRecoveryHash("#access_token=abc&type=recovery")).toBe(true);
    expect(isRecoveryHash("type=recovery&token_hash=xyz")).toBe(true);
    expect(isRecoveryHash("#access_token=abc&type=signup")).toBe(false);
    expect(isRecoveryHash("")).toBe(false);
  });
});
