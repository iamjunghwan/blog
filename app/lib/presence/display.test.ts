import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldShow } from "@/app/lib/presence/display";

test("2명 이상일 때만 보인다", () => {
  assert.equal(shouldShow(null), false);
  assert.equal(shouldShow(0), false);
  assert.equal(shouldShow(1), false);
  assert.equal(shouldShow(2), true);
  assert.equal(shouldShow(30), true);
});
