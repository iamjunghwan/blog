import { test } from "node:test";
import assert from "node:assert/strict";
import { messages, MESSAGES } from "@/app/lib/i18n/messages";

test("두 언어 사전의 키가 같다", () => {
  // 한쪽에만 키가 있으면 그 언어에서 문구가 undefined로 새어 나온다.
  assert.deepEqual(Object.keys(MESSAGES.ko).sort(), Object.keys(MESSAGES.en).sort());
});

test("언어별 문구를 준다", () => {
  assert.equal(messages("ko").today, "오늘");
  assert.equal(messages("en").today, "Today");
});

test("N일 전은 수를 받아 만든다", () => {
  assert.equal(messages("ko").daysAgo(3), "3일 전");
  assert.equal(messages("en").daysAgo(3), "3 days ago");
});

test("캐러셀 위치 문구는 현재와 전체를 받아 만든다", () => {
  assert.equal(messages("ko").slidePosition(2, 5), "5개 중 2번째");
  assert.equal(messages("en").slidePosition(2, 5), "2 of 5");
});

test("점 버튼 문구는 번호를 받아 만든다", () => {
  assert.equal(messages("ko").goToSlide(3), "3번째 글로 이동");
  assert.equal(messages("en").goToSlide(3), "Go to article 3");
});

test("맨 위로 버튼 이름", () => {
  assert.equal(messages("ko").scrollToTop, "맨 위로");
  assert.equal(messages("en").scrollToTop, "Back to top");
});

test("접속자 수 문구는 수를 받아 만든다", () => {
  assert.equal(messages("ko").postReaders(3), "지금 3명이 읽는 중");
  assert.equal(messages("en").postReaders(3), "3 reading now");
  assert.equal(messages("ko").siteOnline(7), "7명 접속 중");
  assert.equal(messages("en").siteOnline(7), "7 online");
});

test("누적 사용자 수 문구는 쉼표 찍힌 수를 받아 만든다", () => {
  assert.equal(messages("ko").totalUsersLabel("12,345"), "지금까지 다녀간 사람 12,345명");
  assert.equal(messages("en").totalUsersLabel("12,345"), "12,345 visitors so far");
});
