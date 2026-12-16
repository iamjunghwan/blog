/****************************************
 *
 * GA4 누적 사용자 수
 *
 * scripts/stats.ts가 매일 부르고, formatCount는 푸터가 쓴다.
 * ga4.ts와 같이 fetch를 인자로 받아 네트워크 없이 테스트한다.
 *
 ****************************************/
import { GA4_PROPERTY_ID } from "@/app/lib/analytics/config";

export const RUN_REPORT_ENDPOINT = `https://analyticsdata.googleapis.com/v1beta/properties/${GA4_PROPERTY_ID}:runReport`;

/** GA4 Data API가 받는 가장 이른 날짜. 속성이 생기기 전 기간은 비어 있을 뿐이다. */
export const ALL_TIME_START = "2015-08-14";

export function totalUsersRequestBody(): object {
  return {
    dateRanges: [{ startDate: ALL_TIME_START, endDate: "today" }],
    metrics: [{ name: "totalUsers" }],
  };
}

/** 값은 문자열로 온다. 데이터가 없으면 rows가 없거나 비어 있다. */
export function parseTotalUsers(data: unknown): number {
  if (typeof data !== "object" || data === null) {
    throw new Error("GA4 응답이 객체가 아닙니다");
  }
  const rows = (data as { rows?: unknown }).rows;
  if (rows === undefined || (Array.isArray(rows) && rows.length === 0)) return 0;
  if (!Array.isArray(rows)) {
    throw new Error("GA4 응답의 rows가 배열이 아닙니다");
  }
  const value = (rows[0] as { metricValues?: { value?: unknown }[] })?.metricValues?.[0]?.value;
  const n = typeof value === "string" ? Number(value) : NaN;
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`GA4 응답의 totalUsers가 0 이상 정수가 아닙니다: ${String(value)}`);
  }
  return n;
}

export async function fetchTotalUsers(accessToken: string, fetchFn: typeof fetch = fetch): Promise<number> {
  const res = await fetchFn(RUN_REPORT_ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(totalUsersRequestBody()),
  });
  if (!res.ok) {
    throw new Error(`GA4 조회 실패: ${res.status} ${await res.text()}`);
  }
  return parseTotalUsers(await res.json());
}

/** 로케일을 고정한다. 서버(빌드)와 브라우저 로케일이 달라도 같은 글자가 나와야 한다. */
export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}
