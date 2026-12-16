import { test } from "node:test";
import assert from "node:assert/strict";
import {
  countPresence,
  isAllowedOrigin,
  isStale,
  isValidSlug,
  MAX_MESSAGE_BYTES,
  messageFor,
  parseClientMessage,
  parseServerMessage,
  PING_INTERVAL_MS,
  STALE_AFTER_MS,
  SWEEP_INTERVAL_MS,
} from "./protocol";

test("slug는 소문자·숫자·하이픈 1~100자만 받는다", () => {
  assert.equal(isValidSlug("localstorage-can-fail"), true);
  assert.equal(isValidSlug("a"), true);
  assert.equal(isValidSlug("a".repeat(100)), true);
  assert.equal(isValidSlug("a".repeat(101)), false);
  assert.equal(isValidSlug(""), false);
  assert.equal(isValidSlug("Upper"), false);
  assert.equal(isValidSlug("has space"), false);
  assert.equal(isValidSlug("a/b"), false);
  assert.equal(isValidSlug(42), false);
  assert.equal(isValidSlug(null), false);
});

test("클라이언트 메시지: slug와 null을 받는다", () => {
  assert.deepEqual(parseClientMessage('{"slug":"next-16"}'), { slug: "next-16" });
  assert.deepEqual(parseClientMessage('{"slug":null}'), { slug: null });
});

test("클라이언트 메시지: 다른 키는 버리고 slug만 남긴다", () => {
  assert.deepEqual(parseClientMessage('{"slug":"a","x":1}'), { slug: "a" });
});

test("클라이언트 메시지: 틀린 것은 null", () => {
  assert.equal(parseClientMessage("not json"), null);
  assert.equal(parseClientMessage("{}"), null);
  assert.equal(parseClientMessage('{"slug":"Bad Slug"}'), null);
  assert.equal(parseClientMessage('{"slug":3}'), null);
  assert.equal(parseClientMessage("[]"), null);
  assert.equal(parseClientMessage("null"), null);
  assert.equal(parseClientMessage('"slug"'), null);
});

test("클라이언트 메시지: 200바이트를 넘으면 해석하지 않는다", () => {
  // 한글 한 글자는 UTF-8로 3바이트다. 글자 수가 아니라 바이트로 잰다.
  const padding = "가".repeat(70); // 210바이트
  const raw = `{"slug":"a","p":"${padding}"}`;
  assert.ok(new TextEncoder().encode(raw).length > MAX_MESSAGE_BYTES);
  assert.equal(parseClientMessage(raw), null);
});

test("서버 메시지: site만, site와 post", () => {
  assert.deepEqual(parseServerMessage('{"site":7}'), { site: 7 });
  assert.deepEqual(parseServerMessage('{"site":7,"post":3}'), { site: 7, post: 3 });
});

test("서버 메시지: 틀린 것은 null", () => {
  assert.equal(parseServerMessage("x"), null);
  assert.equal(parseServerMessage("{}"), null);
  assert.equal(parseServerMessage('{"site":"7"}'), null);
  assert.equal(parseServerMessage('{"site":-1}'), null);
  assert.equal(parseServerMessage('{"site":1.5}'), null);
  assert.equal(parseServerMessage('{"site":7,"post":"3"}'), null);
  assert.equal(parseServerMessage(42), null);
});

test("수 계산: 빈 목록", () => {
  const c = countPresence([]);
  assert.equal(c.site, 0);
  assert.equal(c.bySlug.size, 0);
});

test("수 계산: 글이 아닌 페이지는 전체 수에만 들어간다", () => {
  const c = countPresence([null, null]);
  assert.equal(c.site, 2);
  assert.equal(c.bySlug.size, 0);
});

test("수 계산: slug별로 센다", () => {
  const c = countPresence(["a", "b", "a", null]);
  assert.equal(c.site, 4);
  assert.equal(c.bySlug.get("a"), 2);
  assert.equal(c.bySlug.get("b"), 1);
});

test("보낼 메시지: 글을 보는 연결은 post를 받는다", () => {
  const c = countPresence(["a", "a", null]);
  assert.deepEqual(messageFor("a", c), { site: 3, post: 2 });
});

test("보낼 메시지: 글이 아닌 연결은 site만 받는다", () => {
  const c = countPresence(["a", null]);
  assert.deepEqual(messageFor(null, c), { site: 2 });
});

test("Origin: 블로그·로컬·없음은 받는다", () => {
  assert.equal(isAllowedOrigin("https://iaman.kr"), true);
  assert.equal(isAllowedOrigin("http://localhost:3000"), true);
  assert.equal(isAllowedOrigin("http://localhost"), true);
  assert.equal(isAllowedOrigin("http://127.0.0.1:3001"), true);
  assert.equal(isAllowedOrigin(null), true);
});

test("Origin: 다른 곳은 막는다", () => {
  assert.equal(isAllowedOrigin("https://evil.example"), false);
  assert.equal(isAllowedOrigin("http://iaman.kr"), false);
  assert.equal(isAllowedOrigin("https://iaman.kr.evil.example"), false);
  assert.equal(isAllowedOrigin("https://localhost:3000"), false);
  assert.equal(isAllowedOrigin("null"), false);
});

test("끊긴 연결: 마지막 소식에서 90초를 넘기면 끊긴 것이다", () => {
  assert.equal(isStale(0, 90_000), false);
  assert.equal(isStale(0, 90_001), true);
  assert.equal(isStale(1_000, 1_000), false);
});

test("ping 간격은 끊김 판단 시간 안에 두 번 넘게 들어간다", () => {
  // ping 하나가 늦거나 빠져도 끊긴 것으로 보지 않는다.
  assert.equal(PING_INTERVAL_MS, 30_000);
  assert.equal(STALE_AFTER_MS, 90_000);
  assert.equal(SWEEP_INTERVAL_MS, 60_000);
  assert.ok(STALE_AFTER_MS >= PING_INTERVAL_MS * 3);
});
