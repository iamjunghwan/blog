// wrangler dev(ws://localhost:8787/ws)에 붙어 수가 맞는지 본다. 손으로 돌린다.
//   터미널 1: pnpm --filter worker dev
//   터미널 2: pnpm --filter worker smoke
const WS_URL = process.env.LIVE_URL ?? "ws://localhost:8787/ws";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function open(name) {
  const ws = new WebSocket(WS_URL);
  const state = { ws, last: null, pong: false };
  ws.addEventListener("message", (e) => {
    if (e.data === "pong") {
      state.pong = true;
      return;
    }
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

a.ws.send("ping");
await wait(300);
expect("ping에 pong", a.pong, true);
expect("ping은 수를 바꾸지 않는다", a.last, { site: 1 });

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
