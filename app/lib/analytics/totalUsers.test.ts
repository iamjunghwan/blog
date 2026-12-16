import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALL_TIME_START,
  fetchTotalUsers,
  formatCount,
  parseTotalUsers,
  RUN_REPORT_ENDPOINT,
  totalUsersRequestBody,
} from "@/app/lib/analytics/totalUsers";

test("요청 본문: 전체 기간의 totalUsers 하나", () => {
  assert.equal(ALL_TIME_START, "2015-08-14");
  assert.deepEqual(totalUsersRequestBody(), {
    dateRanges: [{ startDate: "2015-08-14", endDate: "today" }],
    metrics: [{ name: "totalUsers" }],
  });
});

test("엔드포인트: 블로그 GA4 속성의 runReport", () => {
  assert.equal(
    RUN_REPORT_ENDPOINT,
    "https://analyticsdata.googleapis.com/v1beta/properties/433431799:runReport",
  );
});

test("응답 해석: 첫 행의 값을 정수로", () => {
  assert.equal(parseTotalUsers({ rows: [{ metricValues: [{ value: "12345" }] }] }), 12345);
});

test("응답 해석: 행이 없으면 0", () => {
  // GA4는 데이터가 없으면 rows를 아예 빼고 보낸다.
  assert.equal(parseTotalUsers({ rowCount: 0 }), 0);
  assert.equal(parseTotalUsers({ rows: [] }), 0);
});

test("응답 해석: 틀린 값은 던진다", () => {
  assert.throws(() => parseTotalUsers(null), /GA4 응답/);
  assert.throws(() => parseTotalUsers({ rows: "x" }), /GA4 응답/);
  assert.throws(() => parseTotalUsers({ rows: [{ metricValues: [{ value: "abc" }] }] }), /GA4 응답/);
  assert.throws(() => parseTotalUsers({ rows: [{ metricValues: [{ value: "-1" }] }] }), /GA4 응답/);
  assert.throws(() => parseTotalUsers({ rows: [{ metricValues: [{ value: 5 }] }] }), /GA4 응답/);
});

test("호출: Bearer 토큰으로 POST하고 값을 돌려준다", async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const fakeFetch = (async (url: string, init: RequestInit) => {
    seen = { url, init };
    return new Response(JSON.stringify({ rows: [{ metricValues: [{ value: "7" }] }] }), { status: 200 });
  }) as unknown as typeof fetch;

  assert.equal(await fetchTotalUsers("tok", fakeFetch), 7);
  assert.equal(seen?.url, RUN_REPORT_ENDPOINT);
  assert.equal(seen?.init.method, "POST");
  assert.equal((seen?.init.headers as Record<string, string>).Authorization, "Bearer tok");
  assert.deepEqual(JSON.parse(String(seen?.init.body)), totalUsersRequestBody());
});

test("호출: 실패 응답이면 던진다", async () => {
  const fakeFetch = (async () => new Response("denied", { status: 403 })) as unknown as typeof fetch;
  await assert.rejects(fetchTotalUsers("tok", fakeFetch), /GA4 조회 실패: 403/);
});

test("숫자 형식: 세 자리마다 쉼표", () => {
  assert.equal(formatCount(0), "0");
  assert.equal(formatCount(999), "999");
  assert.equal(formatCount(1000), "1,000");
  assert.equal(formatCount(12345), "12,345");
  assert.equal(formatCount(1234567), "1,234,567");
});
