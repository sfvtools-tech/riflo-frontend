import assert from "node:assert/strict";
import test from "node:test";
import { signInError } from "../src/shared/auth/sign-in-error.ts";

const failure = (code: string) => Object.assign(new Error(code), { code });

test("sign-in errors name the cause and stay silent when the popup is closed on purpose", () => {
  for (const code of ["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"]) assert.equal(signInError(failure(code)), "");
  assert.match(signInError(failure("auth/popup-blocked")), /^Google sign-in popup was blocked\. Allow popups for Riflo and try again\.$/);
  assert.match(signInError(failure("auth/network-request-failed")), /Check your connection/);
  assert.equal(signInError(failure("auth/unauthorized-domain")), "Sign-in did not finish. Please try again.");
  assert.equal(signInError("nonsense"), "Sign-in did not finish. Please try again.");
});
