import { test } from "node:test";
import assert from "node:assert/strict";
import { backoffDelay, BACKOFF_MAX_MS } from "@/app/lib/presence/backoff";

// random이 0.5면 무작위 폭이 0이다.
const middle = () => 0.5;

test("1초에서 시작해 두 배씩 늘어난다", () => {
  assert.equal(backoffDelay(0, middle), 1000);
  assert.equal(backoffDelay(1, middle), 2000);
  assert.equal(backoffDelay(2, middle), 4000);
});

test("기본값은 30초에서 멈춘다", () => {
  assert.equal(BACKOFF_MAX_MS, 30_000);
  assert.equal(backoffDelay(5, middle), 30_000);
  assert.equal(backoffDelay(50, middle), 30_000);
});

test("무작위 폭은 ±20%다", () => {
  assert.equal(backoffDelay(0, () => 0), 800);
  assert.equal(backoffDelay(0, () => 1), 1200);
  assert.equal(backoffDelay(50, () => 1), 36_000);
});
