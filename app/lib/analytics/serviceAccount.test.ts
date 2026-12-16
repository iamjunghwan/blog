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
