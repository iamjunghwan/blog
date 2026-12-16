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
