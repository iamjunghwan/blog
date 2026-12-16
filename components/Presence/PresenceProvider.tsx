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
import { parseServerMessage, PING_INTERVAL_MS, type ClientMessage } from "@worker/protocol";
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
      let pingTimer: ReturnType<typeof setInterval> | undefined;
      ws.onopen = () => {
        attempt = 0;
        sendSlug(ws, slugRef.current);
        // 끊긴 연결을 서버가 가려낼 수 있게 살아 있다고 알린다. 답 "pong"은 onmessage에서 버려진다.
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send("ping");
        }, PING_INTERVAL_MS);
      };
      ws.onmessage = (event) => {
        const message = parseServerMessage(event.data);
        if (message !== null) setCounts({ site: message.site, post: message.post ?? null });
      };
      ws.onclose = () => {
        clearInterval(pingTimer);
        // 교체된 이전 연결이 닫힐 때 새 연결의 숫자를 지우지 않는다.
        if (wsRef.current !== ws) return;
        wsRef.current = null;
        // 오래된 숫자를 남기지 않는다.
        setCounts(EMPTY);
        if (!stopped && !document.hidden) scheduleRetry();
      };
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        clearTimeout(hideTimer);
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
    // 앞 글의 숫자는 지우지만, 서버 메시지에는 slug가 없어 이미 오던 앞 글의 답은
    // 서버가 새 글 기준으로 답할 때까지 최대 한 왕복 동안 비칠 수 있다.
    setCounts((c) => ({ ...c, post: null }));
  }, []);

  // 다음 글의 enter가 먼저 왔으면 그대로 둔다.
  const leave = useCallback((prev: string) => {
    setSlug((current) => (current === prev ? null : current));
  }, []);

  const value = useMemo(() => ({ ...counts, enter, leave }), [counts, enter, leave]);

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}
