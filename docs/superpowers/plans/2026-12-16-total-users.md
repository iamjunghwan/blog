# 누적 사용자 수 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 푸터에 GA4 누적 사용자 수를 `👥 12,345`로 보이고, GitHub Actions가 매일 값을 갱신한다.

**Architecture:** GitHub Actions가 매일 `pnpm stats`를 돌린다. 스크립트는 Secret의 서비스 계정 키로 JWT를 서명해 토큰을 받고, GA4 Data API `runReport`로 전체 기간 `totalUsers`를 읽어 `content/stats.json`에 쓴다(바뀐 때만). 값이 바뀌면 봇이 커밋·푸시하고 Pages가 다시 빌드한다. 빌드는 `repository.ts`가 파일을 읽어 `RootShell` → `Footer`로 넘긴다.

**Tech Stack:** Next.js 16 static export, React 19, node:crypto (RS256), GA4 Data API v1beta, GitHub Actions, node:test + tsx.

**Spec:** `docs/superpowers/specs/2026-12-16-total-users-design.md`

## Global Constraints

- 사이트는 완전 정적. 빌드는 환경변수 없이 커밋된 `content/stats.json`만 읽는다
- 새 의존성을 더하지 않는다. JWT는 `node:crypto`로 직접 서명한다
- GA4 속성 `433431799` (`app/lib/analytics/config.ts`의 `GA4_PROPERTY_ID`), 기간 `2015-08-14` ~ `today`, 지표 `totalUsers`
- 토큰 범위는 `https://www.googleapis.com/auth/analytics.readonly`만
- 키·토큰을 로그에 찍지 않는다
- 표시: 푸터 `👥 12,345`. 숫자는 `toLocaleString("en-US")` 고정
- 화면 읽기 문구: ko `지금까지 다녀간 사람 ${formatted}명`, en `${formatted} visitors so far` (`sr-only` + `title`)
- `stats.json`이 없거나 형식이 틀리면 빌드를 멈추지 않고 숫자만 숨긴다 (형식이 틀리면 `console.warn`)
- 워크플로: 매일 `cron: "0 18 * * *"`(03:00 KST) + `workflow_dispatch`, 값이 바뀐 때만 봇이 `📈 stats: 누적 사용자 수를 갱신한다` 커밋
- 주석·커밋 메시지는 한국어 `-다`체, gitmoji. 사람(에이전트) 커밋 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- 커밋은 사용자 승인 범위 안에서만. 푸시는 따로 묻는다
- 이 작업은 main에서 한다 (병렬 기능 개발이 아니다). `pnpm fonts`는 main이라 돌려도 된다

## 파일 구조

```text
app/lib/analytics/serviceAccount.ts       키 해석·JWT 서명·토큰 교환
app/lib/analytics/serviceAccount.test.ts
app/lib/analytics/totalUsers.ts           runReport 본문·해석·호출, formatCount
app/lib/analytics/totalUsers.test.ts
app/lib/posts/load/repository.ts          STATS_FILE, SiteStats, loadSiteStats, siteStats
app/lib/posts/load/repository.test.ts
app/lib/i18n/messages.ts                  totalUsersLabel
app/lib/i18n/messages.test.ts
components/Layout/RootShell.tsx           siteStats() → Footer
components/Layout/Footer.tsx              👥 숫자
scripts/stats.ts                          pnpm stats
scripts/README.md                         명령 표에 한 줄
package.json                              "stats" 스크립트
.github/workflows/stats.yml               매일 실행
docs/worklog/2026-12-16-total-users.md    작업 기록
```

---

### Task 1: 서비스 계정 토큰 (`serviceAccount.ts`)

**Files:**
- Create: `app/lib/analytics/serviceAccount.ts`
- Test: `app/lib/analytics/serviceAccount.test.ts`

**Interfaces:**
- Produces:
  - `TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"`
  - `ANALYTICS_READONLY_SCOPE = "https://www.googleapis.com/auth/analytics.readonly"`
  - `type ServiceAccountKey = { clientEmail: string; privateKey: string; privateKeyId?: string }`
  - `parseServiceAccountKey(raw: string): ServiceAccountKey`
  - `signJwt(key: ServiceAccountKey, scope: string, nowSeconds: number): string`
  - `fetchAccessToken(assertion: string, fetchFn?: typeof fetch): Promise<string>`

- [ ] **Step 1: 실패하는 테스트를 쓴다**

`app/lib/analytics/serviceAccount.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import {
  ANALYTICS_READONLY_SCOPE,
  fetchAccessToken,
  parseServiceAccountKey,
  signJwt,
  TOKEN_ENDPOINT,
} from "@/app/lib/analytics/serviceAccount";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

const key = { clientEmail: "bot@example.iam.gserviceaccount.com", privateKey, privateKeyId: "kid-1" };

const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

test("서비스 계정 키: 필요한 필드를 꺼낸다", () => {
  const raw = JSON.stringify({
    type: "service_account",
    client_email: "bot@example.iam.gserviceaccount.com",
    private_key: "PEM",
    private_key_id: "kid-1",
  });
  assert.deepEqual(parseServiceAccountKey(raw), {
    clientEmail: "bot@example.iam.gserviceaccount.com",
    privateKey: "PEM",
    privateKeyId: "kid-1",
  });
});

test("서비스 계정 키: private_key_id는 없어도 된다", () => {
  const raw = JSON.stringify({ client_email: "a@b", private_key: "PEM" });
  assert.deepEqual(parseServiceAccountKey(raw), { clientEmail: "a@b", privateKey: "PEM" });
});

test("서비스 계정 키: JSON이 아니면 던진다", () => {
  assert.throws(() => parseServiceAccountKey("not json"), /JSON이 아닙니다/);
});

test("서비스 계정 키: 필드가 빠지면 던진다", () => {
  assert.throws(() => parseServiceAccountKey('{"client_email":"a@b"}'), /client_email·private_key/);
  assert.throws(() => parseServiceAccountKey('{"private_key":"PEM"}'), /client_email·private_key/);
  assert.throws(() => parseServiceAccountKey("null"), /client_email·private_key/);
});

test("JWT: header와 claims", () => {
  const jwt = signJwt(key, ANALYTICS_READONLY_SCOPE, 1_000);
  const [header, claims] = jwt.split(".");
  assert.deepEqual(decode(header), { alg: "RS256", typ: "JWT", kid: "kid-1" });
  assert.deepEqual(decode(claims), {
    iss: "bot@example.iam.gserviceaccount.com",
    scope: ANALYTICS_READONLY_SCOPE,
    aud: TOKEN_ENDPOINT,
    iat: 1_000,
    exp: 4_600,
  });
});

test("JWT: 공개키로 서명을 검증할 수 있다", () => {
  const jwt = signJwt(key, ANALYTICS_READONLY_SCOPE, 1_000);
  const [header, claims, signature] = jwt.split(".");
  const ok = createVerify("RSA-SHA256")
    .update(`${header}.${claims}`)
    .verify(publicKey, Buffer.from(signature, "base64url"));
  assert.equal(ok, true);
});

test("JWT: kid가 없으면 header에 넣지 않는다", () => {
  const jwt = signJwt({ clientEmail: "a@b", privateKey }, ANALYTICS_READONLY_SCOPE, 0);
  assert.deepEqual(decode(jwt.split(".")[0]), { alg: "RS256", typ: "JWT" });
});

test("토큰 교환: jwt-bearer 형식으로 보내고 access_token을 돌려준다", async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const fakeFetch = (async (url: string, init: RequestInit) => {
    seen = { url, init };
    return new Response(JSON.stringify({ access_token: "tok", expires_in: 3599 }), { status: 200 });
  }) as unknown as typeof fetch;

  assert.equal(await fetchAccessToken("a.b.c", fakeFetch), "tok");
  assert.equal(seen?.url, TOKEN_ENDPOINT);
  assert.equal(seen?.init.method, "POST");
  const body = new URLSearchParams(String(seen?.init.body));
  assert.equal(body.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
  assert.equal(body.get("assertion"), "a.b.c");
});

test("토큰 교환: 실패 응답이면 던진다", async () => {
  const fakeFetch = (async () =>
    new Response('{"error":"invalid_grant"}', { status: 400 })) as unknown as typeof fetch;
  await assert.rejects(fetchAccessToken("a.b.c", fakeFetch), /토큰 발급 실패: 400/);
});

test("토큰 교환: access_token이 없으면 던진다", async () => {
  const fakeFetch = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
  await assert.rejects(fetchAccessToken("a.b.c", fakeFetch), /access_token이 없습니다/);
});
```

- [ ] **Step 2: 실패를 확인한다**

Run: `pnpm test`
Expected: FAIL — `Cannot find module '@/app/lib/analytics/serviceAccount'`

- [ ] **Step 3: 구현한다**

`app/lib/analytics/serviceAccount.ts`:

```ts
/****************************************
 *
 * 서비스 계정으로 Google access token 받기
 *
 * GitHub Actions가 로그인 없이 GA4를 읽을 때 쓴다 (scripts/stats.ts).
 * 공식 라이브러리를 들이지 않고 JWT를 node:crypto로 직접 서명한다 —
 * 필요한 것은 RS256 서명과 POST 한 번뿐이다.
 *
 * 키·토큰은 어디에도 찍지 않는다.
 *
 ****************************************/
import { createSign } from "node:crypto";

export const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
export const ANALYTICS_READONLY_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";

/** Google이 허용하는 최대 수명. 스크립트는 몇 초면 끝난다. */
const TOKEN_LIFETIME_S = 3600;

export type ServiceAccountKey = {
  clientEmail: string;
  privateKey: string;
  privateKeyId?: string;
};

/** 내려받은 키 JSON 문자열에서 서명에 필요한 값만 꺼낸다. */
export function parseServiceAccountKey(raw: string): ServiceAccountKey {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("GA4_SA_KEY: JSON이 아닙니다");
  }
  const fields = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  const { client_email, private_key, private_key_id } = fields;
  if (typeof client_email !== "string" || typeof private_key !== "string") {
    throw new Error("GA4_SA_KEY: client_email·private_key가 없습니다");
  }
  return {
    clientEmail: client_email,
    privateKey: private_key,
    ...(typeof private_key_id === "string" ? { privateKeyId: private_key_id } : {}),
  };
}

const base64url = (text: string) => Buffer.from(text, "utf8").toString("base64url");

/** nowSeconds를 받아 테스트에서 시각을 고정한다. */
export function signJwt(key: ServiceAccountKey, scope: string, nowSeconds: number): string {
  const header = { alg: "RS256", typ: "JWT", ...(key.privateKeyId ? { kid: key.privateKeyId } : {}) };
  const claims = {
    iss: key.clientEmail,
    scope,
    aud: TOKEN_ENDPOINT,
    iat: nowSeconds,
    exp: nowSeconds + TOKEN_LIFETIME_S,
  };
  const unsigned = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(key.privateKey).toString("base64url");
  return `${unsigned}.${signature}`;
}

export async function fetchAccessToken(assertion: string, fetchFn: typeof fetch = fetch): Promise<string> {
  const res = await fetchFn(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }).toString(),
  });
  if (!res.ok) {
    throw new Error(`토큰 발급 실패: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { access_token?: unknown };
  if (typeof data.access_token !== "string") {
    throw new Error("토큰 발급 응답에 access_token이 없습니다");
  }
  return data.access_token;
}
```

- [ ] **Step 4: 통과를 확인한다**

Run: `pnpm test`
Expected: 0 fail (246 + 10 = 256)

- [ ] **Step 5: 커밋**

```bash
git add app/lib/analytics/serviceAccount.ts app/lib/analytics/serviceAccount.test.ts
git commit -m "✨ feat: 서비스 계정 키로 Google 토큰을 받는다" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: GA4 누적 사용자 수 (`totalUsers.ts`)

**Files:**
- Create: `app/lib/analytics/totalUsers.ts`
- Test: `app/lib/analytics/totalUsers.test.ts`

**Interfaces:**
- Consumes: `GA4_PROPERTY_ID` (`@/app/lib/analytics/config`)
- Produces:
  - `RUN_REPORT_ENDPOINT`, `ALL_TIME_START = "2015-08-14"`
  - `totalUsersRequestBody(): object`
  - `parseTotalUsers(data: unknown): number`
  - `fetchTotalUsers(accessToken: string, fetchFn?: typeof fetch): Promise<number>`
  - `formatCount(n: number): string`

- [ ] **Step 1: 실패하는 테스트를 쓴다**

`app/lib/analytics/totalUsers.test.ts`:

```ts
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
```

- [ ] **Step 2: 실패를 확인한다**

Run: `pnpm test` → Expected: FAIL (모듈 없음)

- [ ] **Step 3: 구현한다**

`app/lib/analytics/totalUsers.ts`:

```ts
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
```

- [ ] **Step 4: 통과를 확인한다**

Run: `pnpm test` → Expected: 0 fail (264)

- [ ] **Step 5: 커밋**

```bash
git add app/lib/analytics/totalUsers.ts app/lib/analytics/totalUsers.test.ts
git commit -m "✨ feat: GA4에서 누적 사용자 수를 읽는다" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: `pnpm stats` 스크립트와 워크플로

**Files:**
- Modify: `app/lib/posts/load/repository.ts` (`STATS_FILE`, `SiteStats`, `loadSiteStats`, `siteStats`)
- Modify: `app/lib/posts/load/repository.test.ts`
- Create: `scripts/stats.ts`
- Modify: `package.json` (scripts.stats)
- Modify: `scripts/README.md`
- Create: `.github/workflows/stats.yml`

**Interfaces:**
- Consumes: Task 1 (`parseServiceAccountKey`, `signJwt`, `fetchAccessToken`, `ANALYTICS_READONLY_SCOPE`), Task 2 (`fetchTotalUsers`)
- Produces (Task 4가 쓴다): `type SiteStats = { totalUsers: number }`, `siteStats(): SiteStats | null`, `loadSiteStats(file: string): SiteStats | null`, `STATS_FILE`

- [ ] **Step 1: 로더 테스트를 쓴다**

`app/lib/posts/load/repository.test.ts` — import에 `loadSiteStats`를 더하고, 파일 끝에 붙인다. 이 파일에 이미 있는 `writeTempJson(content)` 도우미를 쓴다 (없으면 `featured` 테스트 위의 정의를 확인한다):

```ts
test("loadSiteStats는 totalUsers를 읽는다", () => {
  const file = writeTempJson('{ "totalUsers": 12345 }');
  assert.deepEqual(loadSiteStats(file), { totalUsers: 12345 });
});

test("loadSiteStats는 파일이 없으면 null", () => {
  assert.equal(loadSiteStats(path.join(os.tmpdir(), "no-such-stats-file.json")), null);
});

test("loadSiteStats는 형식이 틀리면 경고하고 null", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  for (const content of ["not json", "[]", '{"totalUsers":"1"}', '{"totalUsers":-1}', '{"totalUsers":1.5}', "{}"]) {
    assert.equal(loadSiteStats(writeTempJson(content)), null, content);
  }
  assert.equal(warn.mock.callCount(), 6);
});
```

(`path`·`os` import가 이 테스트 파일에 없으면 `node:path`·`node:os`에서 더한다.)

Run: `pnpm test` → Expected: FAIL (`loadSiteStats` 없음)

- [ ] **Step 2: 로더를 구현한다**

`app/lib/posts/load/repository.ts` — `FEATURED_FILE` 아래에:

```ts
/** 누적 사용자 수. GitHub Actions(scripts/stats.ts)가 매일 갱신한다. */
export const STATS_FILE = path.join(process.cwd(), "content", "stats.json");

export type SiteStats = { totalUsers: number };
```

`featuredSlugs()` 아래에:

```ts
/**
 * 파일이 없거나 형식이 틀리면 null — 숫자만 숨기고 빌드는 계속한다.
 * 글·featured와 달리 사이트의 본 기능이 아니라서 빌드를 멈출 이유가 없다.
 */
export function loadSiteStats(file: string): SiteStats | null {
  if (!fs.existsSync(file)) return null;
  try {
    const data: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    const n = (data as { totalUsers?: unknown } | null)?.totalUsers;
    if (!Array.isArray(data) && typeof n === "number" && Number.isInteger(n) && n >= 0) {
      return { totalUsers: n };
    }
  } catch {
    // 아래에서 경고한다.
  }
  console.warn(`${file}: { "totalUsers": 0 이상 정수 } 형식이 아니라 누적 사용자 수를 숨긴다`);
  return null;
}

/** content/stats.json. 없으면 null. */
export function siteStats(): SiteStats | null {
  return loadSiteStats(STATS_FILE);
}
```

Run: `pnpm test` → Expected: 0 fail (267)

- [ ] **Step 3: 스크립트를 쓴다**

`scripts/stats.ts`:

```ts
/****************************************
 *
 * pnpm stats — GA4 누적 사용자 수를 content/stats.json에 쓴다
 *
 * GitHub Actions(.github/workflows/stats.yml)가 매일 돌린다.
 * 환경변수 GA4_SA_KEY에 서비스 계정 키 JSON 전체가 있어야 한다.
 * 값이 그대로면 파일을 건드리지 않는다 — 워크플로가 커밋할 것이 없게 된다.
 *
 ****************************************/
import fs from "node:fs";
import {
  ANALYTICS_READONLY_SCOPE,
  fetchAccessToken,
  parseServiceAccountKey,
  signJwt,
} from "@/app/lib/analytics/serviceAccount";
import { fetchTotalUsers } from "@/app/lib/analytics/totalUsers";
import { loadSiteStats, STATS_FILE } from "@/app/lib/posts/load/repository";

async function main(): Promise<void> {
  const raw = process.env.GA4_SA_KEY;
  if (!raw) {
    throw new Error("GA4_SA_KEY 환경변수가 없습니다");
  }
  const key = parseServiceAccountKey(raw);
  const assertion = signJwt(key, ANALYTICS_READONLY_SCOPE, Math.floor(Date.now() / 1000));
  const token = await fetchAccessToken(assertion);
  const totalUsers = await fetchTotalUsers(token);

  const current = loadSiteStats(STATS_FILE);
  if (current?.totalUsers === totalUsers) {
    console.log(`누적 사용자 수 그대로: ${totalUsers}`);
    return;
  }
  fs.writeFileSync(STATS_FILE, `${JSON.stringify({ totalUsers }, null, 2)}\n`);
  console.log(`누적 사용자 수 갱신: ${current?.totalUsers ?? "없음"} → ${totalUsers}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
```

`package.json`의 scripts에 `"fonts"` 다음으로 더한다:

```json
    "stats": "tsx scripts/stats.ts"
```

`scripts/README.md` 첫 표 아래 "위 넷은 `package.json`에 등록돼 있다." 문장을 "위 다섯은"으로 바꾸고, 표에 줄을 더한다:

```markdown
| `pnpm stats` | GA4 누적 사용자 수를 `content/stats.json`에 쓴다 (`GA4_SA_KEY` 필요) | GitHub Actions가 매일 돌린다. 손으로 돌릴 일은 거의 없다 |
```

Run: `pnpm stats`
Expected: exit 1, 출력 `GA4_SA_KEY 환경변수가 없습니다` (키 없이 실패 경로 확인)

Run: `GA4_SA_KEY='{"client_email":"a@b"}' pnpm stats`
Expected: exit 1, `GA4_SA_KEY: client_email·private_key가 없습니다`

- [ ] **Step 4: 워크플로를 쓴다**

먼저 쓸 액션의 최신 메이저를 확인한다 (예시의 `@v4`가 낡았으면 그 메이저로 바꾼다):

Run: `gh api repos/actions/checkout/releases/latest --jq .tag_name; gh api repos/actions/setup-node/releases/latest --jq .tag_name; gh api repos/pnpm/action-setup/releases/latest --jq .tag_name`

`.github/workflows/stats.yml`:

```yaml
# 매일 GA4 누적 사용자 수를 읽어 content/stats.json을 갱신한다.
# 값이 바뀐 날만 커밋한다 → Cloudflare Pages가 다시 빌드해 푸터 숫자가 바뀐다.
name: stats

on:
  schedule:
    - cron: "0 18 * * *" # 03:00 KST
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: stats
  cancel-in-progress: false

jobs:
  update:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      # package.json의 packageManager(pnpm@10.28.2)를 따른다.
      - uses: pnpm/action-setup@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 24.13.0
          cache: pnpm

      - run: pnpm install --frozen-lockfile

      - run: pnpm stats
        env:
          GA4_SA_KEY: ${{ secrets.GA4_SA_KEY }}

      # 처음에는 파일이 아직 추적되지 않아 git diff로는 안 보인다. status로 본다.
      - name: 바뀌었으면 커밋
        run: |
          if [ -z "$(git status --porcelain content/stats.json)" ]; then
            echo "바뀐 것 없음"
            exit 0
          fi
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add content/stats.json
          git commit -m "📈 stats: 누적 사용자 수를 갱신한다"
          git push
```

- [ ] **Step 5: 확인**

- `pnpm exec tsc --noEmit -p tsconfig.json` → exit 0
- `pnpm lint` → 0 errors
- `pnpm test` → 0 fail (267)

- [ ] **Step 6: 커밋**

```bash
git add app/lib/posts/load/repository.ts app/lib/posts/load/repository.test.ts scripts/stats.ts scripts/README.md package.json .github/workflows/stats.yml
git commit -m "✨ feat: 매일 GA4 누적 사용자 수를 갱신하는 워크플로를 더한다" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: 푸터 표시

**Files:**
- Modify: `app/lib/i18n/messages.ts`, `app/lib/i18n/messages.test.ts`
- Modify: `components/Layout/RootShell.tsx`
- Modify: `components/Layout/Footer.tsx`
- Modify (생성물): `public/fonts/pretendard-subset.woff2`, `public/fonts/pretendard-subset.manifest.json` (필요하면)

**Interfaces:**
- Consumes: Task 2 `formatCount`, Task 3 `siteStats()`
- Produces: `messages(lang).totalUsersLabel(formatted: string): string`

- [ ] **Step 1: 문구 테스트를 쓴다**

`app/lib/i18n/messages.test.ts` 끝에:

```ts
test("누적 사용자 수 문구는 쉼표 찍힌 수를 받아 만든다", () => {
  assert.equal(messages("ko").totalUsersLabel("12,345"), "지금까지 다녀간 사람 12,345명");
  assert.equal(messages("en").totalUsersLabel("12,345"), "12,345 visitors so far");
});
```

Run: `pnpm test` → FAIL

- [ ] **Step 2: 문구를 더한다**

`app/lib/i18n/messages.ts` — `Messages` 타입의 `siteOnline` 아래:

```ts
  /** 푸터 누적 사용자 수. 화면에는 👥와 숫자만 보이고 이 문구는 sr-only·title이다. */
  totalUsersLabel: (formatted: string) => string;
```

ko의 `siteOnline` 아래: `    totalUsersLabel: (formatted) => \`지금까지 다녀간 사람 ${formatted}명\`,`
en의 `siteOnline` 아래: `    totalUsersLabel: (formatted) => \`${formatted} visitors so far\`,`

- [ ] **Step 3: 푸터에 그린다**

`components/Layout/Footer.tsx` 전체:

```tsx
"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { localePath } from "@/app/lib/i18n/paths";
import { messages } from "@/app/lib/i18n/messages";
import { formatCount } from "@/app/lib/analytics/totalUsers";
import type { Lang } from "@/app/lib/posts/types";

/** totalUsers: 빌드 때 content/stats.json에서 읽은 값 (RootShell이 넘긴다). 없으면 null. */
export default function Footer({ lang, totalUsers }: { lang: Lang; totalUsers: number | null }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return null;
  }

  const label = totalUsers === null ? null : messages(lang).totalUsersLabel(formatCount(totalUsers));

  return (
    <footer>
      <div className="pt-10 pb-10 flex flex-col items-center">
        <div className="flex">
          <div className="mr-2"> © 2026</div>
          <div className="w-px bg-[#d3d5d7] mx-2"></div>
          <div className="mr-2"> iaman </div>
          <div className="w-px bg-[#d3d5d7] mx-2"></div>
          <div>
            <Link href={localePath(lang, "/")}>https://iaman.kr</Link>
          </div>
        </div>
        {totalUsers !== null && label !== null && (
          <div className="mt-2 text-sm text-gray-500 dark:text-gray-400" title={label}>
            <span aria-hidden="true">👥 {formatCount(totalUsers)}</span>
            <span className="sr-only">{label}</span>
          </div>
        )}
      </div>
    </footer>
  );
}
```

`components/Layout/RootShell.tsx` — import를 더하고 Footer에 값을 넘긴다:

```tsx
import { siteStats } from "@/app/lib/posts/load/repository";
```

```tsx
                <Footer lang={lang} totalUsers={siteStats()?.totalUsers ?? null} />
```

- [ ] **Step 4: 확인과 폰트**

Run: `pnpm test`
Expected: 0 fail. 폰트 서브셋 검사가 새 글자(👥, 녀·간·람 등)로 실패하면 `pnpm fonts`를 돌리고 다시 `pnpm test` → 0 fail. (main 작업이라 돌려도 된다)

Run: `pnpm exec tsc --noEmit -p tsconfig.json` → exit 0
Run: `pnpm lint` → 0 errors

화면 확인용으로 임시 파일을 만들어 빌드한다 (커밋하지 않는다):

Run: `printf '{\n  "totalUsers": 12345\n}\n' > content/stats.json && pnpm build`
Expected: 성공

Run: `grep -rl "12,345\|12345" out --include=*.html | head -3` — Footer는 마운트 뒤 그려져 HTML에 없을 수 있다. JS 번들에서 확인한다:
Run: `grep -rl "12345" out/_next/static | head -3`
Expected: 한 개 이상 (값이 번들/RSC payload에 실렸다)

Run: `rm content/stats.json`

- [ ] **Step 5: 커밋**

```bash
git add app/lib/i18n/messages.ts app/lib/i18n/messages.test.ts components/Layout/Footer.tsx components/Layout/RootShell.tsx public/fonts
git commit -m "✨ feat: 푸터에 누적 사용자 수를 보여 준다" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

`content/stats.json`이 커밋에 들어가지 않았는지 `git show --stat HEAD`로 확인한다.

---

### Task 5: 작업 기록과 사용자 안내

**Files:**
- Create: `docs/worklog/2026-12-16-total-users.md`

- [ ] **Step 1: 작업 기록**

`-다`체로 배경, 결정(스펙 표 요약), 커밋 목록, 확인 결과(테스트 수, 실패 경로 실행 결과, 빌드), 사용자가 할 일(스펙의 다섯 단계), 처음 실행 뒤 확인할 것(Actions 로그의 "갱신: 없음 → N", 봇 커밋, Pages 배포, 푸터)을 적는다.

- [ ] **Step 2: 커밋**

```bash
git add docs/worklog/2026-12-16-total-users.md docs/superpowers/specs/2026-12-16-total-users-design.md docs/superpowers/plans/2026-12-16-total-users.md
git commit -m "📝 docs: 누적 사용자 수 설계·계획·작업 기록을 남긴다" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
