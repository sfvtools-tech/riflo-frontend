import { test } from "node:test";
import assert from "node:assert/strict";
import { readLocation, readReturnPath } from "../src/app/routes.ts";

test("deep links and unknown paths stay predictable", () => {
  assert.equal(readLocation(new URL("https://riflo.test/projects/abc?anything=1")).route, "project");
  assert.equal(readLocation(new URL("https://riflo.test/unknown")).route, "missing");
  assert.equal(readLocation(new URL("https://riflo.test/settings")).route, "settings");
});

test("project settings deep links remain scoped to one project", () => {
  for (const suffix of ["", "/"]) assert.equal(readLocation(new URL(`https://riflo.test/projects/sample/settings${suffix}`)).route, "project-settings");
  assert.equal(readLocation(new URL("https://riflo.test/projects/sample/settings/other")).route, "missing");
});

test("readReturnPath accepts only safe authenticated internal Riflo paths", () => {
  for (const path of ["/projects/abc_123", "/usage", "/settings/brand", "/projects/abc_123/settings", "/connections", "/settings", "/projects"]) {
    assert.equal(readReturnPath(new URL(`https://riflo.test/signin?next=${encodeURIComponent(path)}`)), path);
  }
  for (const unsafe of ["", "//evil.com", "https://evil.com", "https://riflo.test/usage", "/\\evil.com", "/signin", "/", "/unknown", "/projects/../unknown"]) {
    assert.equal(readReturnPath(new URL(`https://riflo.test/signin?next=${encodeURIComponent(unsafe)}`)), null, unsafe);
  }
  assert.equal(readReturnPath(new URL("https://riflo.test/signin")), null);
});
