# 실시간 접속자 수 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 글 메타 줄에 "지금 N명이 읽는 중", 헤더에 "N명 접속 중"을 웹소켓으로 실시간 표시한다 (N ≥ 2일 때만).

**Architecture:** 이 저장소에 `worker/` pnpm 패키지를 더해 Cloudflare Worker + Durable Object 하나(`Presence`)를 둔다. 탭마다 웹소켓 하나가 DO에 붙고, 보고 있는 글의 slug를 메시지로 알린다. DO는 연결마다 첨부 데이터에 slug를 두고, 들고 날 때마다 수를 다시 세어 모두에게 보낸다. 블로그는 `PresenceProvider`(client)가 연결을 관리하고 두 작은 컴포넌트가 숫자를 그린다. 정적 export는 그대로다.

**Tech Stack:** Next.js 16 (App Router, `output: "export"`), React 19, Tailwind 3, pnpm 10.28.2 workspace, wrangler 4.173.x, Cloudflare Durable Objects (SQLite backend, WebSocket Hibernation API), node:test + tsx.

**Spec:** `docs/superpowers/specs/2026-12-16-live-presence-design.md`

## Global Constraints

- 사이트는 완전 정적 그대로다. Next 쪽에 서버·API·환경변수를 더하지 않는다
- 표시 조건: n ≥ 2일 때만 그린다. 1 이하·`null`이면 아무것도 그리지 않는다
- ko·en은 slug가 같으면 같은 글로 센다. 탭 하나 = 1명, 식별자 없음
- slug 형식: `^[a-z0-9-]{1,100}$`. 클라이언트 메시지 최대 200바이트
- 주소: 프로덕션 `wss://live.iaman.kr/ws`, 로컬(`localhost`·`127.0.0.1`) `ws://localhost:8787/ws`
- Origin 허용: `https://iaman.kr`, `http://localhost[:port]`, `http://127.0.0.1[:port]`, Origin 없음(브라우저가 아닌 클라이언트 — 어차피 위조 가능해 막는 의미가 없다)
- 재연결: 1s·2s·4s… 기본값 상한 30s, 그 위에 ±20% 무작위
- 탭이 30초 넘게 숨겨지면 연결을 닫는다. 숨겨진 동안 재연결하지 않는다
- 문구: ko `지금 ${n}명이 읽는 중` / `${n}명 접속 중`, en `${n} reading now` / `${n} online`
- DO는 SQLite backend(`new_sqlite_classes`)만. 무료 플랜 조건이다
- `compatibility_date`는 `2026-12-01`. `2026-04-07` 이후라 `web_socket_auto_reply_to_close`가 기본으로 켜져, `webSocketClose`에서 `ws.close()`를 부르지 않아도 닫기 핸드셰이크가 끝난다
- 주석·커밋 메시지는 한국어 `-다`체. 커밋은 gitmoji (`✨ feat:` `✅ test:` `🔧 chore:` `📝 docs:`)
- **커밋은 사용자 승인 후.** 실행 시작 전에 "이 브랜치에서 태스크마다 커밋해도 되는지" 한 번 묻는다. 푸시·main 합치기·`wrangler deploy`는 따로 묻는다
- 모든 커밋 메시지 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- `pnpm fonts`는 main에 합친 뒤에만 돌린다 (CLAUDE.md). 새 한글 문구(읽는·접속)가 서브셋에 없으면 `pnpm test`의 폰트 검사가 실패할 수 있다 — 그 경우 Task 5 참고

## 실행 전 확인

- 작업은 worktree(superpowers:using-git-worktrees)에서 한다. 브랜치 이름 `feat/live-presence`
- main 작업 폴더에 커밋하지 않은 `pnpm-workspace.yaml`(overrides 주석 정정)·`docs/worklog/2026-12-07-dependency-audit.md` 수정이 있다. worktree는 HEAD에서 시작해 이 수정을 모른다. Task 1이 `pnpm-workspace.yaml`을 고치므로, **main에 합치기 전에 사용자가 그 수정을 커밋하거나 정리해야 한다.** 합칠 때 주석 줄이 충돌하면 두 수정을 모두 살려 손으로 합친다

## 파일 구조

```text
pnpm-workspace.yaml                    packages: [worker] 추가, 머리 주석 갱신
package.json                           test 스크립트에 worker 테스트 경로 추가
tsconfig.json                          exclude에 worker, paths에 @worker/*
eslint.config.mjs                      worker 생성물 무시
.gitignore                             worker/node_modules, worker/.wrangler

worker/package.json                    패키지 정의, scripts
worker/tsconfig.json                   Workers 타입 전용 설정
worker/wrangler.jsonc                  DO 바인딩·마이그레이션·커스텀 도메인
worker/worker-configuration.d.ts       wrangler types 생성물 (커밋한다)
worker/src/protocol.ts                 메시지·slug·Origin·수 계산 (순수, 블로그와 공유)
worker/src/protocol.test.ts
worker/src/presence.ts                 Durable Object Presence
worker/src/index.ts                    Worker 진입점
worker/scripts/smoke.mjs               wrangler dev 상대 연기 검사 (손으로 돌린다)

app/lib/presence/backoff.ts            재연결 대기 시간
app/lib/presence/backoff.test.ts
app/lib/presence/endpoint.ts           hostname → 주소
app/lib/presence/endpoint.test.ts
app/lib/presence/display.ts            표시 여부
app/lib/presence/display.test.ts
app/lib/i18n/messages.ts               postReaders·siteOnline 추가
app/lib/i18n/messages.test.ts

components/Presence/PresenceProvider.tsx
components/Presence/PostReaders.tsx
components/Presence/SiteOnline.tsx
components/Layout/RootShell.tsx        PresenceProvider로 감싼다
components/Layout/Header.tsx           SiteOnline
components/Article/ArticleMeta.tsx     PostReaders (slug prop 추가)
components/Article/ArticleContent.tsx  slug 전달
components/pages/ArticlePage.tsx       slug 전달
```

---

### Task 1: 공유 프로토콜 (`worker/src/protocol.ts`)과 테스트 경로

순수 함수만 있는 파일이다. Workers API를 쓰지 않으니 루트 `pnpm test`(tsx)로 돈다. 이 태스크에서는 아직 worker 패키지를 만들지 않는다 — 폴더와 파일만 둔다.

**Files:**
- Create: `worker/src/protocol.ts`
- Test: `worker/src/protocol.test.ts`
- Modify: `package.json` (scripts.test)
- Modify: `tsconfig.json` (exclude, paths)

**Interfaces:**
- Produces (Task 2, 4가 쓴다):
  - `MAX_MESSAGE_BYTES: 200`
  - `type ClientMessage = { slug: string | null }`
  - `type ServerMessage = { site: number; post?: number }`
  - `type PresenceCount = { site: number; bySlug: Map<string, number> }`
  - `isValidSlug(value: unknown): value is string`
  - `parseClientMessage(raw: string): ClientMessage | null`
  - `parseServerMessage(raw: unknown): ServerMessage | null`
  - `countPresence(slugs: readonly (string | null)[]): PresenceCount`
  - `messageFor(slug: string | null, count: PresenceCount): ServerMessage`
  - `isAllowedOrigin(origin: string | null): boolean`

- [ ] **Step 1: 실패하는 테스트를 쓴다**

`worker/src/protocol.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  countPresence,
  isAllowedOrigin,
  isValidSlug,
  MAX_MESSAGE_BYTES,
  messageFor,
  parseClientMessage,
  parseServerMessage,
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
```

- [ ] **Step 2: 테스트 경로를 더하고 실패를 확인한다**

`package.json`의 `scripts.test`를 바꾼다:

```json
"test": "tsx --test \"app/**/*.test.ts\" \"worker/src/**/*.test.ts\"",
```

Run: `pnpm test`
Expected: FAIL — `Cannot find module './protocol'` (protocol.test.ts)

- [ ] **Step 3: 구현한다**

`worker/src/protocol.ts`:

```ts
/****************************************
 *
 * 접속자 수 프로토콜
 *
 * Worker·Durable Object와 블로그가 함께 쓴다. Workers 전용 API를 쓰지 않아야
 * 루트 테스트(tsx)와 Next 번들 양쪽에서 돈다.
 *
 * 클라이언트 → 서버  { "slug": "next-16" } | { "slug": null }
 * 서버 → 클라이언트  { "site": 7, "post": 3 } | { "site": 7 }
 *
 ****************************************/

/** 클라이언트 메시지 최대 크기. slug 100자에 JSON 껍데기를 더해도 한참 남는다. */
export const MAX_MESSAGE_BYTES = 200;

const SLUG_PATTERN = /^[a-z0-9-]{1,100}$/;
const ORIGIN_PATTERN = /^(https:\/\/iaman\.kr|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;

export type ClientMessage = { slug: string | null };
export type ServerMessage = { site: number; post?: number };
export type PresenceCount = { site: number; bySlug: Map<string, number> };

export function isValidSlug(value: unknown): value is string {
  return typeof value === "string" && SLUG_PATTERN.test(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** 틀린 메시지는 null. 다른 키는 버린다. */
export function parseClientMessage(raw: string): ClientMessage | null {
  if (new TextEncoder().encode(raw).length > MAX_MESSAGE_BYTES) return null;
  const data = parseJson(raw);
  if (!isPlainObject(data) || !("slug" in data)) return null;
  if (data.slug === null) return { slug: null };
  return isValidSlug(data.slug) ? { slug: data.slug } : null;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** 블로그가 서버 메시지를 믿기 전에 거른다. 문자열이 아니면 null. */
export function parseServerMessage(raw: unknown): ServerMessage | null {
  if (typeof raw !== "string") return null;
  const data = parseJson(raw);
  if (!isPlainObject(data) || !isCount(data.site)) return null;
  if (data.post === undefined) return { site: data.site };
  return isCount(data.post) ? { site: data.site, post: data.post } : null;
}

export function countPresence(slugs: readonly (string | null)[]): PresenceCount {
  const bySlug = new Map<string, number>();
  for (const slug of slugs) {
    if (slug !== null) bySlug.set(slug, (bySlug.get(slug) ?? 0) + 1);
  }
  return { site: slugs.length, bySlug };
}

export function messageFor(slug: string | null, count: PresenceCount): ServerMessage {
  if (slug === null) return { site: count.site };
  return { site: count.site, post: count.bySlug.get(slug) ?? 0 };
}

/**
 * Origin이 없으면 받는다. 브라우저는 늘 보내고, 브라우저가 아닌 클라이언트는
 * 어차피 원하는 값을 적어 보낼 수 있어서 막아도 의미가 없다. 이 검사는 다른
 * 사이트가 우리 서버에 붙는 것만 막는다.
 */
export function isAllowedOrigin(origin: string | null): boolean {
  return origin === null || ORIGIN_PATTERN.test(origin);
}
```

- [ ] **Step 4: 통과를 확인한다**

Run: `pnpm test`
Expected: 전체 PASS (기존 223개 + 새 14개 = 237개), 0 fail

- [ ] **Step 5: 루트 tsconfig에 worker를 빼고 별칭을 더한다**

`tsconfig.json`:

```json
    "paths": {
      "@/*": [
        "./*"
      ],
      "@worker/*": [
        "./worker/src/*"
      ]
    }
```

```json
  "exclude": [
    "node_modules",
    "worker"
  ]
```

`exclude`는 루트 검사의 출발점에서만 뺀다. 블로그가 `@worker/protocol`을 import하면 그 파일은 여전히 검사된다 — 그래서 protocol.ts는 Workers 타입을 쓰면 안 된다.

Run: `pnpm exec tsc --noEmit -p tsconfig.json`
Expected: 에러 없음 (exit 0)

- [ ] **Step 6: 커밋**

```bash
git add worker/src/protocol.ts worker/src/protocol.test.ts package.json tsconfig.json
git commit -m "✨ feat: 접속자 수 메시지 프로토콜을 더한다" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Worker 패키지와 Durable Object

**Files:**
- Modify: `pnpm-workspace.yaml`
- Modify: `.gitignore`
- Modify: `eslint.config.mjs`
- Create: `worker/package.json`, `worker/tsconfig.json`, `worker/wrangler.jsonc`
- Create (생성물): `worker/worker-configuration.d.ts`
- Create: `worker/src/presence.ts`, `worker/src/index.ts`
- Create: `worker/scripts/smoke.mjs`

**Interfaces:**
- Consumes: Task 1의 `countPresence`, `messageFor`, `parseClientMessage`, `isAllowedOrigin`
- Produces: `ws://localhost:8787/ws` (`pnpm --filter worker dev`) — Task 4 수동 확인과 Task 5가 쓴다

- [ ] **Step 1: workspace에 패키지를 더한다**

`pnpm-workspace.yaml` 머리 주석과 `packages`를 바꾼다 (overrides는 그대로 둔다):

```yaml
# 블로그(루트)와 접속자 수 Worker(worker/) 두 패키지다.
# pnpm 10은 overrides를 package.json이 아니라 여기서 읽는다.
packages:
  - worker

# 하위 의존성의 알려진 취약점을 같은 메이저 안에서 막는다.
```

(아래 overrides 블록은 손대지 않는다. main의 커밋 안 된 주석 정정과 합칠 때 충돌하면 사용자 문구를 살리고 첫 줄만 "두 패키지다"로 바꾼다.)

`.gitignore`의 `# dependencies` 아래에 더한다:

```gitignore
/worker/node_modules
/worker/.wrangler
```

`eslint.config.mjs`의 `globalIgnores`를 바꾼다:

```js
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "worker/.wrangler/**",
    "worker/worker-configuration.d.ts",
  ]),
```

- [ ] **Step 2: 패키지 파일을 만든다**

`worker/package.json`:

```json
{
  "name": "worker",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "wrangler dev",
    "deploy": "wrangler deploy",
    "types": "wrangler types",
    "typecheck": "tsc --noEmit",
    "smoke": "node scripts/smoke.mjs"
  }
}
```

Run: `pnpm --filter worker add -D wrangler@^4.173.1 typescript@^5.9.3`
Expected: `worker/package.json`에 devDependencies가 생기고 `pnpm-lock.yaml`이 바뀐다.

`Ignored build scripts: ...` 경고가 나와도 일단 둔다. 다음 명령이 되면 그대로 간다:

Run: `pnpm --filter worker exec wrangler --version`
Expected: `4.173.x` 출력. **실패하면** `pnpm-workspace.yaml`에 경고에 나온 패키지 중 wrangler 쪽(`workerd`, `esbuild`)만 `onlyBuiltDependencies:` 목록으로 더하고 `pnpm install`을 다시 돌린다.

`worker/wrangler.jsonc`:

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "iaman-live",
  "main": "src/index.ts",
  // 2026-04-07 이후라 web_socket_auto_reply_to_close가 켜진다.
  // webSocketClose에서 close()로 답하지 않아도 런타임이 닫기를 마무리한다.
  "compatibility_date": "2026-12-01",
  "durable_objects": {
    "bindings": [{ "name": "PRESENCE", "class_name": "Presence" }]
  },
  // 무료 플랜은 SQLite backend DO만 쓸 수 있다. 저장은 하지 않지만 이 형식으로 만든다.
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["Presence"] }],
  "routes": [{ "pattern": "live.iaman.kr", "custom_domain": true }]
}
```

Run: `pnpm --filter worker types`
Expected: `worker/worker-configuration.d.ts` 생성. 안에 `PRESENCE: DurableObjectNamespace<...>`가 있는 `Env`가 있다.

`worker/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "bundler",
    "lib": ["ES2022"],
    "types": ["./worker-configuration.d.ts"],
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "isolatedModules": true
  },
  "include": ["src/**/*.ts"],
  "exclude": ["src/**/*.test.ts"]
}
```

테스트 파일은 `node:test`를 쓰므로 여기서 뺀다 (루트 `pnpm test`가 돌린다).

- [ ] **Step 3: Durable Object를 쓴다**

`worker/src/presence.ts`:

```ts
/****************************************
 *
 * Presence : 사이트의 모든 웹소켓을 한곳에 모으는 Durable Object
 *
 * 저장하는 것이 없다. 열린 연결 목록이 곧 상태다. 연결마다 첨부 데이터에
 * 보고 있는 글의 slug를 적어 두고, 들고 날 때마다 다시 세어 모두에게 보낸다.
 *
 * slug를 태그가 아니라 첨부 데이터에 두는 이유: 태그는 acceptWebSocket 때
 * 한 번 정하면 바꿀 수 없다. 글을 옮길 때마다 다시 연결하면 다른 독자 화면의
 * 전체 수가 깜빡인다.
 *
 ****************************************/
import { DurableObject } from "cloudflare:workers";
import { countPresence, messageFor, parseClientMessage } from "./protocol";

type Attachment = { slug: string | null };

function slugOf(ws: WebSocket): string | null {
  const attachment = ws.deserializeAttachment() as Attachment | null;
  return attachment?.slug ?? null;
}

export class Presence extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // ping에는 DO를 깨우지 않고 런타임이 바로 pong으로 답한다.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(): Promise<Response> {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ slug: null } satisfies Attachment);
    // 전체 수가 바뀌었다. 새 연결도 이 메시지로 첫 숫자를 받는다.
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") return;
    const parsed = parseClientMessage(message);
    if (parsed === null) return;
    if (parsed.slug === slugOf(ws)) return;
    ws.serializeAttachment({ slug: parsed.slug } satisfies Attachment);
    this.broadcast();
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.broadcast(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.broadcast(ws);
  }

  /** leaving: 닫히는 중인 연결. getWebSockets()에 아직 남아 있을 수 있어 직접 뺀다. */
  private broadcast(leaving?: WebSocket): void {
    const sockets = this.ctx.getWebSockets().filter((ws) => ws !== leaving);
    const slugs = sockets.map(slugOf);
    const count = countPresence(slugs);
    sockets.forEach((ws, i) => {
      try {
        ws.send(JSON.stringify(messageFor(slugs[i], count)));
      } catch {
        // 그 사이 끊긴 연결이다. 곧 webSocketClose가 와서 다시 센다.
      }
    });
  }
}
```

- [ ] **Step 4: Worker 진입점을 쓴다**

`worker/src/index.ts`:

```ts
/****************************************
 *
 * 접속자 수 Worker : /ws 요청을 검사해 Durable Object 하나로 넘긴다
 *
 ****************************************/
import { isAllowedOrigin } from "./protocol";

export { Presence } from "./presence";

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/ws") {
      return new Response("Not found", { status: 404 });
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    if (!isAllowedOrigin(request.headers.get("Origin"))) {
      return new Response("Forbidden", { status: 403 });
    }
    // 사이트 전체가 이 DO 하나를 쓴다. 이 블로그 규모에서는 충분하다.
    const stub = env.PRESENCE.get(env.PRESENCE.idFromName("live"));
    return stub.fetch(request);
  },
} satisfies ExportedHandler<Env>;
```

Run: `pnpm --filter worker typecheck`
Expected: 에러 없음. `Object.values(pair)`가 `WebSocket[]`라 구조 분해가 `WebSocket | undefined`로 잡혀 에러가 나면 `const client = pair[0]; const server = pair[1];`로 바꾼다.

- [ ] **Step 5: 연기 검사 스크립트를 쓴다**

Node 24의 전역 `WebSocket`을 쓴다 (Origin 헤더를 보내지 않는다 — Origin 없음은 허용).

`worker/scripts/smoke.mjs`:

```js
// wrangler dev(ws://localhost:8787/ws)에 붙어 수가 맞는지 본다. 손으로 돌린다.
//   터미널 1: pnpm --filter worker dev
//   터미널 2: pnpm --filter worker smoke
const URL = process.env.LIVE_URL ?? "ws://localhost:8787/ws";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function open(name) {
  const ws = new WebSocket(URL);
  const state = { ws, last: null };
  ws.addEventListener("message", (e) => {
    state.last = JSON.parse(e.data);
  });
  return new Promise((resolve, reject) => {
    ws.addEventListener("open", () => resolve(state));
    ws.addEventListener("error", () => reject(new Error(`${name} 연결 실패`)));
  });
}

function expect(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${JSON.stringify(actual)}`);
  if (!ok) process.exitCode = 1;
}

const a = await open("A");
await wait(300);
expect("A 혼자 접속", a.last, { site: 1 });

a.ws.send(JSON.stringify({ slug: "smoke-post" }));
const b = await open("B");
b.ws.send(JSON.stringify({ slug: "smoke-post" }));
const c = await open("C");
await wait(300);
expect("A 같은 글 2명", a.last, { site: 3, post: 2 });
expect("B 같은 글 2명", b.last, { site: 3, post: 2 });
expect("C 글 아님", c.last, { site: 3 });

b.ws.send(JSON.stringify({ slug: "other-post" }));
await wait(300);
expect("B 다른 글로 이동 후 A", a.last, { site: 3, post: 1 });
expect("B 다른 글로 이동 후 B", b.last, { site: 3, post: 1 });

c.ws.send("not json");
c.ws.send(JSON.stringify({ slug: "Bad Slug" }));
await wait(300);
expect("잘못된 메시지는 무시", c.last, { site: 3 });

c.ws.close();
await wait(300);
expect("C 나간 뒤 A", a.last, { site: 2, post: 1 });

a.ws.close();
b.ws.close();
await wait(100);
```

- [ ] **Step 6: 로컬에서 돌려 본다**

터미널 1 (백그라운드로 띄운다):
Run: `pnpm --filter worker dev`
Expected: `Ready on http://localhost:8787`

터미널 2:
Run: `pnpm --filter worker smoke`
Expected: 모든 줄이 `ok`, exit 0.

추가로 거절 응답을 확인한다:

Run: `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8787/`
Expected: `404`

Run: `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8787/ws`
Expected: `426`

Run: `curl -s -o /dev/null -w "%{http_code}\n" -H "Upgrade: websocket" -H "Connection: Upgrade" -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" -H "Origin: https://evil.example" http://localhost:8787/ws`
Expected: `403`

"A 혼자 접속"이 `null`로 실패하면 (fetch 안에서 보낸 첫 메시지가 클라이언트에 닿지 않는 경우) `fetch`의 `this.broadcast()`를 지우지 말고, 원인을 superpowers:systematic-debugging으로 찾는다. 추측으로 setTimeout을 넣지 않는다.

wrangler dev를 끈다.

- [ ] **Step 7: 루트 검사가 깨지지 않았는지 본다**

Run: `pnpm test`
Expected: 237 pass, 0 fail

Run: `pnpm lint`
Expected: 에러 없음 (worker 생성물은 무시된다)

- [ ] **Step 8: 커밋**

```bash
git add pnpm-workspace.yaml pnpm-lock.yaml .gitignore eslint.config.mjs worker/package.json worker/tsconfig.json worker/wrangler.jsonc worker/worker-configuration.d.ts worker/src/presence.ts worker/src/index.ts worker/scripts/smoke.mjs
git commit -m "✨ feat: 접속자 수를 세는 Worker와 Durable Object를 더한다" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: 클라이언트 순수 함수와 문구

**Files:**
- Create: `app/lib/presence/backoff.ts`, `app/lib/presence/backoff.test.ts`
- Create: `app/lib/presence/endpoint.ts`, `app/lib/presence/endpoint.test.ts`
- Create: `app/lib/presence/display.ts`, `app/lib/presence/display.test.ts`
- Modify: `app/lib/i18n/messages.ts`
- Modify: `app/lib/i18n/messages.test.ts`

**Interfaces:**
- Produces (Task 4가 쓴다):
  - `backoffDelay(attempt: number, random?: () => number): number`
  - `endpointFor(hostname: string): string`
  - `shouldShow(n: number | null): n is number`
  - `messages(lang).postReaders(n: number): string`, `messages(lang).siteOnline(n: number): string`

- [ ] **Step 1: 실패하는 테스트를 쓴다**

`app/lib/presence/backoff.test.ts`:

```ts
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
```

`app/lib/presence/endpoint.test.ts`:

```ts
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
```

`app/lib/presence/display.test.ts`:

```ts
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
```

`app/lib/i18n/messages.test.ts` 끝에 더한다:

```ts
test("접속자 수 문구는 수를 받아 만든다", () => {
  assert.equal(messages("ko").postReaders(3), "지금 3명이 읽는 중");
  assert.equal(messages("en").postReaders(3), "3 reading now");
  assert.equal(messages("ko").siteOnline(7), "7명 접속 중");
  assert.equal(messages("en").siteOnline(7), "7 online");
});
```

- [ ] **Step 2: 실패를 확인한다**

Run: `pnpm test`
Expected: FAIL — presence 모듈 없음, `postReaders is not a function`

- [ ] **Step 3: 구현한다**

`app/lib/presence/backoff.ts`:

```ts
/** 다시 연결하기까지 기다리는 시간. 실패할수록 두 배로 늘린다. */
export const BACKOFF_BASE_MS = 1000;
export const BACKOFF_MAX_MS = 30_000;
/** 여러 탭이 같은 순간에 몰려 붙지 않게 섞는 무작위 폭 (±20%). */
export const BACKOFF_JITTER = 0.2;

/** attempt는 0부터. 상한은 무작위 폭을 섞기 전 값에 건다. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** attempt);
  const jitter = (random() * 2 - 1) * BACKOFF_JITTER * base;
  return Math.round(base + jitter);
}
```

`app/lib/presence/endpoint.ts`:

```ts
export const LIVE_ENDPOINT = "wss://live.iaman.kr/ws";
/** pnpm --filter worker dev 기본 포트 */
export const DEV_ENDPOINT = "ws://localhost:8787/ws";

/** 환경변수 대신 지금 열린 주소로 정한다. 정적 사이트라 빌드마다 값을 갈아 끼우지 않는다. */
export function endpointFor(hostname: string): string {
  return hostname === "localhost" || hostname === "127.0.0.1" ? DEV_ENDPOINT : LIVE_ENDPOINT;
}
```

`app/lib/presence/display.ts`:

```ts
/** 이 수 이상일 때만 보인다. 혼자 읽을 때 "1명"이 떠 있으면 오히려 썰렁하다. */
export const MIN_VISIBLE = 2;

export function shouldShow(n: number | null): n is number {
  return n !== null && n >= MIN_VISIBLE;
}
```

`app/lib/i18n/messages.ts` — `Messages` 타입의 `footnoteBack` 아래에 더한다:

```ts
  /** 글 메타 줄의 실시간 독자 수 */
  postReaders: (n: number) => string;
  /** 헤더의 사이트 전체 접속자 수 */
  siteOnline: (n: number) => string;
```

`ko`의 `footnoteBack: "본문으로",` 아래:

```ts
    postReaders: (n) => `지금 ${n}명이 읽는 중`,
    siteOnline: (n) => `${n}명 접속 중`,
```

`en`의 `footnoteBack: "Back to content",` 아래:

```ts
    postReaders: (n) => `${n} reading now`,
    siteOnline: (n) => `${n} online`,
```

- [ ] **Step 4: 통과를 확인한다**

Run: `pnpm test`
Expected: 전체 PASS, 0 fail. 폰트 서브셋 검사가 "읽", "접", "속" 같은 글자로 실패하면 Global Constraints대로 worktree에서는 `pnpm fonts`를 돌리지 않는다 — 실패 메시지를 기록해 두고 Task 5에서 처리한다. 그 밖의 실패는 고친다.

- [ ] **Step 5: 커밋**

```bash
git add app/lib/presence app/lib/i18n/messages.ts app/lib/i18n/messages.test.ts
git commit -m "✨ feat: 접속자 수 표시용 재연결·주소·문구를 더한다" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: PresenceProvider와 화면 연결

**Files:**
- Create: `components/Presence/PresenceProvider.tsx`
- Create: `components/Presence/PostReaders.tsx`
- Create: `components/Presence/SiteOnline.tsx`
- Modify: `components/Layout/RootShell.tsx`
- Modify: `components/Layout/Header.tsx`
- Modify: `components/Article/ArticleMeta.tsx`
- Modify: `components/Article/ArticleContent.tsx`
- Modify: `components/pages/ArticlePage.tsx`

**Interfaces:**
- Consumes: Task 1 `parseServerMessage`, `type ClientMessage` (`@worker/protocol`); Task 3 `backoffDelay`, `endpointFor`, `shouldShow`, `messages(lang).postReaders/siteOnline`
- Produces: `usePresence(): { site: number | null; post: number | null; enter(slug: string): void; leave(slug: string): void }`

- [ ] **Step 1: Provider를 쓴다**

`components/Presence/PresenceProvider.tsx`:

```tsx
"use client";

/****************************************
 *
 * PresenceProvider : 접속자 수 웹소켓 하나를 관리한다
 *
 * 레이아웃에 있어 페이지를 옮겨도 연결이 유지된다. 보고 있는 글은 PostReaders가
 * enter/leave로 알려 주고, 바뀌면 메시지로 서버에 전한다.
 *
 * 실패해도 글 읽기에는 영향이 없다. 숫자가 null이 되어 아무것도 그려지지 않을 뿐이다.
 *
 ****************************************/
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { parseServerMessage, type ClientMessage } from "@worker/protocol";
import { backoffDelay } from "@/app/lib/presence/backoff";
import { endpointFor } from "@/app/lib/presence/endpoint";

/** 탭이 이만큼 숨겨져 있으면 읽는 중이 아니라고 보고 연결을 닫는다. */
export const HIDDEN_CLOSE_MS = 30_000;

type Counts = { site: number | null; post: number | null };
type PresenceValue = Counts & {
  enter: (slug: string) => void;
  leave: (slug: string) => void;
};

const EMPTY: Counts = { site: null, post: null };

const PresenceContext = createContext<PresenceValue>({
  ...EMPTY,
  enter: () => {},
  leave: () => {},
});

export function usePresence(): PresenceValue {
  return useContext(PresenceContext);
}

function sendSlug(ws: WebSocket, slug: string | null): void {
  const message: ClientMessage = { slug };
  ws.send(JSON.stringify(message));
}

export default function PresenceProvider({ children }: { children: ReactNode }) {
  const [counts, setCounts] = useState<Counts>(EMPTY);
  const [slug, setSlug] = useState<string | null>(null);
  const slugRef = useRef<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  // 연결 수명. 마운트 때 한 번 시작해 언마운트 때 닫는다.
  useEffect(() => {
    if (typeof WebSocket === "undefined") return;

    let attempt = 0;
    let stopped = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let hideTimer: ReturnType<typeof setTimeout> | undefined;

    const scheduleRetry = () => {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(connect, backoffDelay(attempt));
      attempt += 1;
    };

    function connect() {
      if (stopped || wsRef.current !== null || document.hidden) return;
      let ws: WebSocket;
      try {
        ws = new WebSocket(endpointFor(location.hostname));
      } catch {
        scheduleRetry();
        return;
      }
      wsRef.current = ws;
      ws.onopen = () => {
        attempt = 0;
        sendSlug(ws, slugRef.current);
      };
      ws.onmessage = (event) => {
        const message = parseServerMessage(event.data);
        if (message !== null) setCounts({ site: message.site, post: message.post ?? null });
      };
      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        // 오래된 숫자를 남기지 않는다.
        setCounts(EMPTY);
        if (!stopped && !document.hidden) scheduleRetry();
      };
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        hideTimer = setTimeout(() => wsRef.current?.close(1000), HIDDEN_CLOSE_MS);
        return;
      }
      clearTimeout(hideTimer);
      clearTimeout(retryTimer);
      attempt = 0;
      connect();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    connect();

    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      clearTimeout(retryTimer);
      clearTimeout(hideTimer);
      wsRef.current?.close(1000);
      wsRef.current = null;
    };
  }, []);

  // 보고 있는 글이 바뀌면 알린다. 닫혀 있으면 다음 onopen이 slugRef로 보낸다.
  useEffect(() => {
    slugRef.current = slug;
    const ws = wsRef.current;
    if (ws !== null && ws.readyState === WebSocket.OPEN) sendSlug(ws, slug);
  }, [slug]);

  const enter = useCallback((next: string) => {
    setSlug(next);
    // 앞 글의 숫자가 새 글에 잠깐 비치지 않게 지운다. 서버 답이 곧 채운다.
    setCounts((c) => ({ ...c, post: null }));
  }, []);

  // 다음 글의 enter가 먼저 왔으면 그대로 둔다.
  const leave = useCallback((prev: string) => {
    setSlug((current) => (current === prev ? null : current));
  }, []);

  const value = useMemo(() => ({ ...counts, enter, leave }), [counts, enter, leave]);

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}
```

- [ ] **Step 2: 표시 컴포넌트 두 개를 쓴다**

`components/Presence/PostReaders.tsx`:

```tsx
"use client";

import { useEffect } from "react";
import { usePresence } from "./PresenceProvider";
import { shouldShow } from "@/app/lib/presence/display";
import { messages } from "@/app/lib/i18n/messages";
import type { Lang } from "@/app/lib/posts/types";

/** 글 메타 줄 끝의 "지금 3명이 읽는 중". 마운트되는 동안 이 글을 보고 있다고 알린다. */
export default function PostReaders({ slug, lang }: { slug: string; lang: Lang }) {
  const { post, enter, leave } = usePresence();

  useEffect(() => {
    enter(slug);
    return () => leave(slug);
  }, [slug, enter, leave]);

  if (!shouldShow(post)) return null;

  return (
    <span className="flex items-center text-sm text-gray-500 dark:text-gray-400">
      <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-2 rounded-full bg-green-500"></span>
      {messages(lang).postReaders(post)}
    </span>
  );
}
```

`components/Presence/SiteOnline.tsx`:

```tsx
"use client";

import { usePresence } from "./PresenceProvider";
import { shouldShow } from "@/app/lib/presence/display";
import { messages } from "@/app/lib/i18n/messages";
import type { Lang } from "@/app/lib/posts/types";

/** 헤더의 "7명 접속 중" */
export default function SiteOnline({ lang }: { lang: Lang }) {
  const { site } = usePresence();
  if (!shouldShow(site)) return null;

  return (
    <span className="flex items-center px-2 text-sm text-gray-500 dark:text-gray-400">
      <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-2 rounded-full bg-green-500"></span>
      {messages(lang).siteOnline(site)}
    </span>
  );
}
```

- [ ] **Step 3: 레이아웃에 붙인다**

`components/Layout/RootShell.tsx` — import를 더한다:

```tsx
import PresenceProvider from "@/components/Presence/PresenceProvider";
```

`ThemeProvider` 안쪽을 감싼다:

```tsx
        <ThemeProvider
          defaultTheme="light"
          storageKey="blog-Theme"
          attribute="class"
        >
          <PresenceProvider>
            <div className="mx-auto max-w-3xl px-6">
              <div className="flex flex-col justify-between min-h-screen">
                <Headers lang={lang} />
                <Article>{children}</Article>
                <Footer lang={lang} />
              </div>
            </div>
          </PresenceProvider>
        </ThemeProvider>
```

`components/Layout/Header.tsx` — import를 더하고, 데스크톱 묶음(`hidden sm:flex`)의 About 링크 다음에 둔다. 모바일 묶음에는 넣지 않는다 (좁은 화면에서는 숨긴다):

```tsx
import SiteOnline from "@/components/Presence/SiteOnline";
```

```tsx
          <Link className="p-4" href={localePath(lang, "/about")}>
            {"About"}
          </Link>
          <SiteOnline lang={lang} />
          <Search index={index} lang={lang} />
```

- [ ] **Step 4: 글 메타 줄에 slug를 내려보낸다**

`components/pages/ArticlePage.tsx`:

```tsx
      <ArticleContent
        content={renderPostBody(post.body, lang)}
        slug={post.slug}
        date={post.date}
        tags={post.tags}
        lang={lang}
      />
```

`components/Article/ArticleContent.tsx` — props에 `slug: string`을 더하고 ArticleMeta로 넘긴다:

```tsx
export default function ArticleContent({
  content,
  slug,
  date,
  tags,
  lang,
}: {
  content: string;
  slug: string;
  date: string;
  tags: string[];
  lang: Lang;
}) {
```

```tsx
        <ArticleMeta slug={slug} date={date} tags={tags} lang={lang} />
```

`components/Article/ArticleMeta.tsx` 전체:

```tsx
/****************************************
 *
 * ArticleMeta : 글 제목 바로 밑의 날짜·태그·실시간 독자 수
 *
 * 목록 카드와 같은 부품(CardDateArea·CardTagsArea)을 쓴다. 같은 정보를 두 벌
 * 만들면 한쪽만 고쳐진다 — 상대 날짜 계산이나 태그 링크 규칙이 어긋난다.
 *
 ****************************************/
import CardDateArea from "@/components/Card/CardDateArea";
import CardTagsArea from "@/components/Card/CardTagsArea";
import PostReaders from "@/components/Presence/PostReaders";
import type { Lang } from "@/app/lib/posts/types";

export default function ArticleMeta({
  slug,
  date,
  tags,
  lang,
}: {
  slug: string;
  date: string;
  tags: string[];
  lang: Lang;
}) {
  return (
    <div className="article-meta">
      <CardDateArea date={date} lang={lang} className="flex items-center" />
      {tags.length > 0 && (
        <CardTagsArea
          tags={tags}
          lang={lang}
          className="flex flex-wrap gap-2"
          linkClassName="text-sm text-blue-600 dark:text-blue-400 uppercase no-underline"
        />
      )}
      <PostReaders slug={slug} lang={lang} />
    </div>
  );
}
```

- [ ] **Step 5: 정적 검사와 빌드**

Run: `pnpm exec tsc --noEmit -p tsconfig.json`
Expected: 에러 없음

Run: `pnpm lint`
Expected: 에러 없음

Run: `pnpm test`
Expected: 0 fail (폰트 검사 실패는 Task 3 Step 4와 같이 기록만)

Run: `pnpm build`
Expected: 성공. `out/`의 글 HTML에 `읽는 중`이 없어야 한다 (처음 값이 null):

Run: `grep -rl "읽는 중" out --include=*.html | head`
Expected: 출력 없음

- [ ] **Step 6: 브라우저에서 확인한다**

터미널 1: `pnpm --filter worker dev` (백그라운드)
터미널 2: `pnpm dev` (백그라운드, 3000 포트가 쓰이면 `pnpm dev -p 3001`)

사용자에게 아래를 브라우저로 확인해 달라고 요청하고 결과를 받는다 (스펙의 수동 확인 1~6):

1. 같은 글 탭 2개 → 둘 다 글 메타 줄 "지금 2명이 읽는 중", 헤더 "2명 접속 중"
2. 한 탭을 다른 글로 이동 → 글 숫자 사라짐, 헤더 "2명" 그대로 (깜빡이지 않음)
3. 탭 하나 닫기 → 모든 숫자 사라짐
4. 한 탭 `/localstorage-can-fail`, 다른 탭 `/en/localstorage-can-fail` → 둘 다 "2"
5. 한 탭을 숨기고(다른 탭으로 전환) 30초 → 남은 탭 숫자 사라짐, 돌아오면 다시 "2"
6. wrangler dev 끄기 → 숫자 사라짐, 글은 그대로. 다시 켜면 30초 안에 숫자 복귀

문제가 있으면 superpowers:systematic-debugging으로 원인을 찾는다. 확인이 끝나면 두 서버를 끈다.

- [ ] **Step 7: 커밋**

```bash
git add components/Presence components/Layout/RootShell.tsx components/Layout/Header.tsx components/Article/ArticleMeta.tsx components/Article/ArticleContent.tsx components/pages/ArticlePage.tsx
git commit -m "✨ feat: 글 메타 줄과 헤더에 실시간 접속자 수를 보여 준다" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: 마무리 — 작업 기록과 배포 안내

배포(`wrangler deploy`)와 main 합치기는 이 태스크에서 하지 않는다. 사용자에게 순서를 안내하고 승인을 받는다.

**Files:**
- Create: `docs/worklog/2026-12-16-live-presence.md`

- [ ] **Step 1: 작업 기록을 쓴다**

`docs/worklog/2026-12-16-live-presence.md`에 다음을 적는다 (`-다`체):

- 무엇을 만들었나 (스펙 링크 `docs/superpowers/specs/2026-12-16-live-presence-design.md`, 계획 링크 이 파일)
- 설계 결정 요약: DO 하나, slug는 첨부 데이터, 2명 이상 표시, ko·en 합산, Origin 없음 허용
- 실제로 돌린 확인: `pnpm test` 결과 수, smoke 출력, curl 404/426/403, 브라우저 확인 1~6 결과
- Task 3·4에서 기록한 폰트 검사 실패가 있었다면 그 글자와 "main 합친 뒤 `pnpm fonts`" 메모
- 배포 순서 (아래 Step 2 내용)
- 계획과 달라진 점 (있었다면)

- [ ] **Step 2: 사용자에게 남은 순서를 안내한다**

```text
1. main 작업 폴더의 커밋 안 된 pnpm-workspace.yaml·dependency-audit 수정을 먼저 정리 (사용자 결정)
2. feat/live-presence → main 합치기 (superpowers:finishing-a-development-branch)
3. main에서 pnpm fonts (새 글자가 있으면) → pnpm test → pnpm build
4. pnpm --filter worker exec wrangler login   (사용자가 직접, 한 번)
5. pnpm --filter worker run deploy                (live.iaman.kr 커스텀 도메인이 붙는다)
6. 블로그 푸시 → Cloudflare Pages 배포
7. https://iaman.kr 글을 두 기기로 열어 확인
```

무료 플랜 한도 (Cloudflare DO 가격 문서, 2026-12-11 수정본): 요청 100,000/일, duration 13,000 GB-s/일, 매일 00:00 UTC 초기화. 웹소켓 메시지가 요청 수에 어떻게 잡히는지는 배포 전에 같은 문서에서 확인하고, 배포 후 대시보드에서 하루 사용량을 한 번 본다.

- [ ] **Step 3: 커밋**

```bash
git add docs/worklog/2026-12-16-live-presence.md
git commit -m "📝 docs: 실시간 접속자 수 작업 기록을 남긴다" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
