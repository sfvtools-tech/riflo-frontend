import { test } from "node:test";
import assert from "node:assert/strict";
import { readLocation } from "../src/app/routes.ts";

test("deep links and unknown paths stay predictable", () => {
  assert.equal(readLocation(new URL("https://riflo.test/projects/abc?anything=1")).route, "project");
  assert.equal(readLocation(new URL("https://riflo.test/unknown")).route, "missing");
  assert.equal(readLocation(new URL("https://riflo.test/settings")).route, "settings");
});

test("project settings deep links remain scoped to one project", () => {
  for (const suffix of ["", "/"]) assert.equal(readLocation(new URL(`https://riflo.test/projects/sample/settings${suffix}`)).route, "project-settings");
  assert.equal(readLocation(new URL("https://riflo.test/projects/sample/settings/other")).route, "missing");
});
