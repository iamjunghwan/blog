import { test } from "node:test";
import assert from "node:assert/strict";
import { endpointFor } from "@/app/lib/presence/endpoint";

test("로컬이면 wrangler dev로 붙는다", () => {
  assert.equal(endpointFor("localhost"), "ws://localhost:8787/ws");
  assert.equal(endpointFor("127.0.0.1"), "ws://localhost:8787/ws");
});

test("그 밖에는 live.iaman.kr로 붙는다", () => {
  assert.equal(endpointFor("iaman.kr"), "wss://live.iaman.kr/ws");
  assert.equal(endpointFor("preview.pages.dev"), "wss://live.iaman.kr/ws");
});
