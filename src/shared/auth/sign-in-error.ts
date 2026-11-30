/** What to tell someone after a failed Google popup. Empty means say nothing: closing the popup is a choice, not an error. */
export function signInError(cause: unknown): string {
  const code = cause instanceof Error && "code" in cause ? String(cause.code) : "";
  if (["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"].includes(code)) return "";
  if (code === "auth/popup-blocked") return "Your browser blocked the Google popup. Allow popups for Riflo and try again.";
  if (code === "auth/network-request-failed") return "Riflo could not reach Google. Check your connection and try again.";
  return "Sign-in did not finish. Please try again.";
}
