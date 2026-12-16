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
