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
