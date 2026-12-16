export const LIVE_ENDPOINT = "wss://live.iaman.kr/ws";
/** pnpm --filter worker dev 기본 포트 */
export const DEV_ENDPOINT = "ws://localhost:8787/ws";

/** 환경변수 대신 지금 열린 주소로 정한다. 정적 사이트라 빌드마다 값을 갈아 끼우지 않는다. */
export function endpointFor(hostname: string): string {
  return hostname === "localhost" || hostname === "127.0.0.1" ? DEV_ENDPOINT : LIVE_ENDPOINT;
}
