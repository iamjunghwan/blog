/****************************************
 *
 * Presence : 사이트의 모든 웹소켓을 한곳에 모으는 Durable Object
 *
 * 저장하는 것이 없다. 열린 연결 목록이 곧 상태다. 연결마다 첨부 데이터에
 * 보고 있는 글의 slug를 적어 두고, 들고 날 때마다 다시 세어 모두에게 보낸다.
 * 끊긴 연결은 마지막 ping 시각으로 가려내고, 연결이 남아 있는 동안 알람으로 1분마다 다시 센다.
 *
 * slug를 태그가 아니라 첨부 데이터에 두는 이유: 태그는 acceptWebSocket 때
 * 한 번 정하면 바꿀 수 없다. 글을 옮길 때마다 다시 연결하면 다른 독자 화면의
 * 전체 수가 깜빡인다.
 *
 ****************************************/
import { DurableObject } from "cloudflare:workers";
import {
  countPresence,
  isStale,
  messageFor,
  parseClientMessage,
  SWEEP_INTERVAL_MS,
} from "./protocol";

type Attachment = { slug: string | null; connectedAt: number };

function attachmentOf(ws: WebSocket): Attachment {
  const attachment = ws.deserializeAttachment() as Partial<Attachment> | null;
  return {
    slug: attachment?.slug ?? null,
    // 이 필드가 생기기 전에 붙은 연결은 지금 막 붙은 것으로 친다.
    connectedAt: attachment?.connectedAt ?? Date.now(),
  };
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
    server.serializeAttachment({ slug: null, connectedAt: Date.now() } satisfies Attachment);
    // 전체 수가 바뀌었다. 새 연결도 이 메시지로 첫 숫자를 받는다.
    await this.refresh();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") return;
    const parsed = parseClientMessage(message);
    if (parsed === null) return;
    const attachment = attachmentOf(ws);
    if (parsed.slug === attachment.slug) return;
    ws.serializeAttachment({ ...attachment, slug: parsed.slug } satisfies Attachment);
    await this.refresh();
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.refresh(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.refresh(ws);
  }

  async alarm(): Promise<void> {
    await this.refresh();
  }

  /**
   * 끊긴 연결을 닫고 빼서 다시 센 뒤 모두에게 보낸다.
   * leaving: 닫히는 중인 연결. getWebSockets()에 아직 남아 있을 수 있어 직접 뺀다.
   */
  private async refresh(leaving?: WebSocket): Promise<void> {
    const now = Date.now();
    const sockets: WebSocket[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === leaving) continue;
      if (isStale(this.lastSeen(ws), now)) {
        try {
          ws.close(1001, "stale");
        } catch {
          // 이미 닫혔다.
        }
        continue;
      }
      sockets.push(ws);
    }

    const slugs = sockets.map((ws) => attachmentOf(ws).slug);
    const count = countPresence(slugs);
    sockets.forEach((ws, i) => {
      try {
        ws.send(JSON.stringify(messageFor(slugs[i], count)));
      } catch {
        // 그 사이 끊긴 연결이다. 곧 webSocketClose가 와서 다시 센다.
      }
    });

    // 연결이 남아 있으면 1분 뒤에 다시 센다. 이미 걸려 있으면 그대로 둔다.
    if (sockets.length > 0 && (await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(now + SWEEP_INTERVAL_MS);
    }
  }

  /** 마지막 ping 시각. ping이 아직 없으면 연결 시각. */
  private lastSeen(ws: WebSocket): number {
    const pinged = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
    return Math.max(pinged, attachmentOf(ws).connectedAt);
  }
}
