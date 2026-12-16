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

/** 클라이언트가 문자열 "ping"을 보내는 간격. 런타임이 DO를 깨우지 않고 "pong"으로 답한다. */
export const PING_INTERVAL_MS = 30_000;
/** 마지막 ping(없으면 연결 시각)에서 이만큼 지나면 끊긴 연결로 본다. ping 두 번이 빠져도 버틴다. */
export const STALE_AFTER_MS = 90_000;
/** 연결이 남아 있는 동안 끊긴 연결을 다시 세는 간격 (DO 알람). 하루 최대 1,440번이다. */
export const SWEEP_INTERVAL_MS = 60_000;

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

export function isStale(lastSeenMs: number, nowMs: number): boolean {
  return nowMs - lastSeenMs > STALE_AFTER_MS;
}
