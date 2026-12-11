---
slug: localstorage-can-fail
title: "localStorage는 항상 안전하지 않으며 실패 가능한 브라우저 저장소다"
description: "localStorage.setItem 한 줄도 예외를 던질 수 있다. SecurityError와 QuotaExceededError가 나는 조건, 흔한 잘못된 방어 코드, TypeScript wrapper와 React 훅, 데이터 중요도별 실패 정책까지 정리한다."
date: 2026-12-09
tags: ["javascript", "browser"]
thumbnail: "/uploads/2026/12/localstorage-can-fail.png"
draft: true
---

# localStorage는 항상 안전하지 않으며 실패 가능한 브라우저 저장소다

---

현재 이 블로그도 next-themes로 localStorage에 테마를 저장하고 있다. 다크 모드를 고르면 `blog-Theme` 키에 값이 남고, 다음에 들어와도 같은 테마로 열린다.

```ts
localStorage.setItem("blog-Theme", "dark");
```

localStorage를 쓰면서 실패를 떠올린 적은 없었다. 걱정한 것은 키가 없어지거나 값이 잘못 들어간 경우 정도였다.

그런데 next-themes 라이브러리 내부를 들여다보면 이 줄이 `try { ... } catch {}`로 감싸여 있다. 이유가 있다. **이 한 줄은 예외를 던질 수 있다.** 그것도 `setItem`보다 앞에서, `localStorage`라는 이름을 읽는 순간에 던질 수 있다. 저장에 성공했는데 어느 날 값이 조용히 사라져 있는 경우도 있다.

이 글은 localStorage를 "항상 있는 저장소"가 아니라 **"실패할 수 있는 외부 자원"** 으로 다루는 방법을 정리한다. 언제 실패하는지 보고, 흔한 잘못된 방어 코드에서 출발해 사용 가능 여부 확인, TypeScript wrapper, React 훅으로 넘어간다. 마지막으로 실패를 데이터 중요도에 따라 어떻게 처리할지 본다.

## 1. 우리는 localStorage를 언제 쓰나

localStorage를 고를 때 기대하는 것을 sessionStorage와 나란히 놓으면 이렇다.

| 기대하는 것                                  | localStorage         | sessionStorage                                               |
| -------------------------------------------- | -------------------- | ------------------------------------------------------------ |
| 새로고침 후에도 남는다                       | 남는다               | 남는다                                                       |
| 브라우저를 닫았다 열어도 남는다              | 남는다               | 대개 남지 않는다 (브라우저가 세션을 복원하면 돌아올 수 있다) |
| 같은 origin의 다른 탭과 공유된다             | 공유된다             | 탭마다 따로다 (링크로 연 새 탭은 복사본으로 시작한다)        |
| 다른 문서가 바꾸면 `storage` 이벤트를 받는다 | 다른 탭에서도 받는다 | 같은 탭 안의 문서끼리만                                      |
| 권장 한도 (Storage Standard, origin당)       | 5 MiB                | 5 MiB                                                        |

여기서 자주 생기는 오해가 하나 있다. "로그아웃해도 설정은 남겨 두고 싶어서 localStorage에 넣었다"는 설명이다. **localStorage는 로그인이나 로그아웃을 모른다.** origin 단위로 값을 들고 있을 뿐이다.

그래서 로그아웃 뒤에도 값이 남는 것은 기능이 아니다. 지울지 말지를 앱이 정해야 한다는 뜻이다. 같은 브라우저를 다른 사람이 쓰면 앞사람의 값이 그대로 보인다.

## 2. localStorage가 실패한다고? 언제, 왜

실패는 세 갈래로 나뉜다.

| 갈래                       | 언제                                                                                                   | 어떻게 드러나나                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| ① 접근 자체가 막힘         | 사용자가 사이트 데이터 저장을 막음, origin이 불투명(opaque)함, `allow-same-origin` 없는 sandbox iframe | `window.localStorage`를 읽는 순간 `SecurityError` |
| ② 용량 초과                | origin 한도를 넘김, 일부 브라우저의 시크릿 모드에서 한도가 0                                           | `setItem`에서 `QuotaExceededError`                |
| ③ 저장됐는데 나중에 사라짐 | Safari ITP의 7일 규칙, 시크릿 창을 모두 닫음                                                           | 예외 없음. 다음에 읽으면 `null`                   |

①의 조건은 MDN과 HTML 스펙에 있다. MDN에 따르면 `file:`이나 `data:` 스킴처럼 origin이 올바른 scheme/host/port 묶음이 아니면 접근이 실패할 수 있다. 사용자가 페이지의 데이터 저장을 막도록 설정한 경우도 같다. MDN은 사용자가 쿠키를 막으면 브라우저가 이를 저장 금지로 해석할 "가능성이 높다(probably)"고만 적는다. Chrome·Firefox에서 실제로 어떻게 동작하는지는 확인하지 못했다.

sandbox iframe은 `allow-same-origin`을 빼면 항상 same-origin 검사에 실패하는 특수한 origin으로 취급된다(MDN). 스펙은 origin이 불투명하면 getter가 `SecurityError`를 던진다고 정한다. 두 규정을 합치면 그런 iframe 안에서는 `localStorage`를 읽기만 해도 예외가 난다.

③은 예외가 없어서 더 놓치기 쉽다. WebKit 블로그(2020년 3월)에 따르면 Safari ITP는 사용자가 7일 동안(Safari를 쓴 날 기준) 사이트와 상호작용하지 않으면 스크립트로 쓴 저장소를 모두 지운다. 대상 목록에 LocalStorage가 들어 있다. 홈 화면에 추가한 웹 앱은 따로 계산하며, 그 앱의 데이터는 지워지지 않을 것으로 본다고 WebKit은 밝혔다.

### 서드파티 iframe은 대개 실패가 아니라 "다른 저장소"다

다른 사이트에 iframe으로 들어간 경우는 보통 실패하지 않는다. 값은 저장되지만 최상위 사이트별로 분리(partitioning)된다. Chrome 문서에 따르면 Chrome 115부터 모든 사용자에게 켜졌고, MDN에 따르면 Firefox는 103부터 기본으로 켜져 있다. a.com에 넣은 위젯과 b.com에 넣은 같은 위젯은 서로의 값을 보지 못한다. Safari의 동작은 이번에 확인하지 못했다.

예외도 있다. Chromium 문서는 사용자가 서드파티 쿠키를 막으면 iframe 안에서 `localStorage`를 읽을 때 `SecurityError`가 난다고 적는다. 오래된 문서라 지금 Chrome도 그런지는 확인하지 못했다. 위젯을 만든다면 ①의 경우도 대비해 둔다.

### "시크릿 모드에서는 localStorage가 안 된다"는 틀린 말이다

이 말은 과거 Safari의 사례가 굳어진 것이다.

| 시점                                     | 동작                                                     | 근거                    |
| ---------------------------------------- | -------------------------------------------------------- | ----------------------- |
| 과거 Safari (2016년 보고, Safari 9 대상) | 프라이빗 모드에서 `setItem`이 `QuotaExceededError`       | WebKit bug 157010       |
| 2017년 4월 WebKit 수정                   | 프라이빗 모드 localStorage를 메모리에 두는 방식으로 변경 | 같은 버그의 수정 커밋   |
| 현재 (MDN 일반 서술)                     | 동작한다. 마지막 시크릿 탭을 닫으면 지워진다             | MDN Window.localStorage |

수정이 정확히 어느 Safari 버전에 실렸는지는 확인하지 못했다. 브라우저별 현재 시크릿 모드 동작도 개별 공식 문서로는 확인하지 못했다. MDN은 일부 브라우저가 한도 0인 빈 저장소를 줄 수 있다고 적는다. 그러니 정확한 말은 이렇다. **시크릿 모드에서 localStorage는 대개 동작하지만, 오래 남지 않고, 일부 환경에서는 쓰기가 실패할 수 있다.**

## 3. localStorage는 언제 예외를 던질까

예외가 나는 자리는 두 곳이다.

```text
window.localStorage          ← getter. 여기서 SecurityError
  .setItem("theme", "dark")  ← 여기서 QuotaExceededError
```

### SecurityError — 읽는 순간

HTML 스펙에서 `window.localStorage`는 단순한 속성이 아니라 getter다. 저장소를 얻지 못하면 getter가 `SecurityError` DOMException을 던진다. 2절 표의 ①이 여기에 해당한다. **메서드를 부르기 전에, 이름을 읽는 것만으로 실패한다.**

### QuotaExceededError — 쓰는 순간

스펙은 값을 저장할 수 없으면 `setItem`이 `QuotaExceededError`를 던진다고 정한다. MDN 용량 문서도 이 예외를 `try...catch`로 처리하라고 권한다.

한도는 HTML 스펙이 아니라 WHATWG Storage Standard에 있다. localStorage의 권장 quota는 origin당 5 MiB(5 × 2^20 바이트)다. 권장값이라서 브라우저가 실제로 얼마를 주는지는 다를 수 있다. 큰 값을 넣을 계획이라면 한도에 기대지 말고 실패를 처리한다.

### 판별은 `name`으로

`QuotaExceededError`의 모양은 바뀌는 중이다. 원래는 `name`이 `"QuotaExceededError"`인 평범한 `DOMException`이었다. 지금 스펙에서는 `DOMException`을 상속한 별도 인터페이스이고, `quota`와 `requested` 같은 정보를 담을 수 있다. 다만 MDN 호환성 표 기준으로 이 하위 클래스를 지원하는 브라우저는 아직 Chrome·Edge 138 이상 정도다. 다른 브라우저는 여전히 평범한 `DOMException`을 던진다.

그래서 `instanceof QuotaExceededError`로 판별하면 안 된다. 두 경우 모두 통과하는 판별은 이렇다.

```ts
function isQuotaExceeded(e: unknown): boolean {
  return e instanceof DOMException && e.name === "QuotaExceededError";
}
```

legacy 코드 값 `22`도 MDN에 남아 있지만 숫자에 기대지 않는다. 브라우저마다 다른 코드를 썼다는 이야기도 있는데, 1차 출처로 확인하지 못해 여기서는 다루지 않는다.

### 블로그에서 QuotaExceededError 강제해 보기

말로만 보면 와닿지 않아서 이 블로그를 로컬에서 띄우고 Chrome 개발자 도구 콘솔에서 직접 채워 봤다.

먼저 테마 키와 이전 실험의 흔적을 지우고 새로고침한다. 기본 테마(light)로 열린다.

```js
Object.keys(localStorage).filter((k) => k.startsWith("fill-")).forEach((k) => localStorage.removeItem(k));
localStorage.removeItem("blog-Theme");
```

그다음 저장소를 끝까지 채운다. 1M 문자부터 시작해 실패할 때마다 크기를 반으로 줄인다. 1자 단위까지 내려가면 빈틈이 거의 남지 않는다.

```js
let n = 0;
for (let size = 1024 * 1024; size >= 1; size = Math.floor(size / 2)) {
  try { for (;;) localStorage.setItem(`fill-${n++}`, "x".repeat(size)); } catch {}
}
const total = Object.keys(localStorage).reduce((s, k) => s + k.length + localStorage.getItem(k).length, 0);
console.log("저장된 총 문자 수(키+값):", total.toLocaleString());

try {
  localStorage.setItem("blog-Theme", "dark");
  console.log("테마 저장 성공");
} catch (e) {
  console.log("테마 저장 실패 →", e.name);
}
```

결과는 이렇다.

```text
저장된 총 문자 수(키+값): 5,242,879
테마 저장 실패 → QuotaExceededError
```

키와 값의 문자 수를 합쳐 5,242,879에서 더 들어가지 않았다. 5 × 2^20 = 5,242,880보다 1 작다. 숫자는 Storage Standard의 권장값과 같다. 다만 스펙은 이 값을 바이트로 정의하는데, 여기서 센 것은 문자 수다. Chrome이 내부에서 문자를 몇 바이트로 세는지는 확인하지 않았다. ASCII 문자만 넣은 한 번의 실험이라 한글처럼 다른 문자에서도 같은지도 확인하지 않았다.

`"blog-Theme"`과 `"dark"`를 합쳐 14자인데, 그 14자가 들어갈 자리가 없다. 처음에는 1K 문자 단위로만 채웠는데, 그때는 남은 틈에 14자가 들어가서 테마 저장이 성공했다. **"가득 찼다"는 것은 다음에 쓰려는 값이 들어갈 자리가 없다는 뜻이다.** 작은 값은 가득 찬 것처럼 보이는 저장소에도 들어갈 수 있다.

이 상태에서 화면의 다크 모드 토글을 눌러 봤다.

```text
토글 클릭 → 화면은 dark로 바뀐다
새로고침 → light로 돌아온다
콘솔 → 아무 오류도 없다
```

next-themes가 `setItem`의 실패를 빈 `catch`로 삼켰기 때문이다. 사용자는 테마를 바꿨다고 믿지만 저장되지 않았다. 테마라서 괜찮은 실패다. 같은 일이 작성 중인 글에서 일어나면 이야기가 달라진다. 이 차이는 8절에서 다룬다.

실험이 끝나면 처음의 정리 코드를 다시 실행해 채운 값을 지운다.

## 4. 흔히 하는 잘못된 방어 코드

```ts
// 잘못된 예 1. 존재 확인
if (window.localStorage) {
  window.localStorage.setItem("theme", "dark");
}

// 잘못된 예 2. typeof 확인
if (typeof localStorage !== "undefined") {
  localStorage.setItem("theme", "dark");
}
```

둘 다 3절의 getter를 그대로 부른다. `if (window.localStorage)`는 값을 읽어야 참·거짓을 판단하고, `typeof localStorage`도 전역 `localStorage`를 읽는다. 접근이 막힌 환경에서는 **검사하는 줄에서 예외가 난다.** MDN도 일반적인 기능 감지처럼 속성이 있는지만 보면 부족하다고 적는다. 브라우저가 저장소를 꺼도 전역 객체는 그대로 두기 때문이다.

```ts
// 잘못된 예 3. 저장된 값을 믿는 파싱
const settings = JSON.parse(localStorage.getItem("settings") ?? "{}");
```

값은 사용자나 이전 버전의 코드가 바꿔 놓았을 수 있다. 깨진 문자열이면 `JSON.parse`가 `SyntaxError`를 던지고, 앱이 첫 화면에서 멈춘다.

```ts
// 잘못된 예 4. 렌더 중 직접 접근 (Next.js 등 SSR)
const theme = localStorage.getItem("theme") ?? "light";
```

서버에는 `window`가 없다. Node 24까지는 `localStorage`도 없어서, 컴포넌트 본문에서 바로 읽으면 서버 렌더에서 `ReferenceError`가 난다. Node 25부터는 전역 `localStorage`가 생겼지만 저장 파일을 지정하지 않으면 제대로 쓸 수 없다(Node 문서). 이 경우 `typeof localStorage` 검사는 통과하고 그다음 줄에서 실패한다. 어느 쪽이든 서버에서 사용자 값을 읽을 수는 없다.

`typeof window === "undefined"` 검사는 서버 문제를 막는다. 하지만 브라우저에서 나는 `SecurityError`는 막지 못한다.

## 5. 사용 가능 여부 확인하기

MDN은 실제로 한 번 써 보고 지우는 방식을 권한다. MDN의 `storageAvailable`을 바탕으로 localStorage 전용으로 고쳐 쓰면 이렇다. 서버 검사(`typeof window`)는 MDN 예제에 없는 것을 더했다.

```ts
export function getLocalStorage(): Storage | null {
  if (typeof window === "undefined") return null; // SSR

  let storage: Storage | undefined;
  try {
    storage = window.localStorage; // getter도 try 안에서 읽는다
    const probe = "__storage_test__";
    storage.setItem(probe, probe);
    storage.removeItem(probe);
    return storage;
  } catch (e) {
    // 이미 뭔가 저장돼 있는데 가득 찬 경우는 "있긴 있는" 저장소로 본다
    if (
      e instanceof DOMException &&
      e.name === "QuotaExceededError" &&
      storage !== undefined &&
      storage.length !== 0
    ) {
      return storage;
    }
    return null;
  }
}
```

핵심은 두 가지다.

- `window.localStorage`를 읽는 줄이 `try` 안에 있다. 그래서 `SecurityError`도 잡힌다.
- `QuotaExceededError`라도 이미 저장된 값이 있으면 사용 가능으로 본다. 한도 0인 빈 저장소와 정말로 꽉 찬 저장소를 이렇게 구분한다. MDN의 설명이 그렇다.

다만 이 확인은 **출발점일 뿐이다.** 시작할 때 통과해도 나중에 큰 값을 쓰다 `QuotaExceededError`가 날 수 있다. 통과한 저장소의 값이 ITP 때문에 나중에 사라질 수도 있다. 그래서 확인과 별개로 모든 읽기·쓰기를 감싸야 한다.

## 6. 기본적인 안전 wrapper

목표는 세 가지다.

- `get` / `set` / `remove`가 예외를 던지지 않고 **결과를 돌려준다.**
- localStorage를 못 쓰면 메모리 저장소로 대신한다. 대신 그 사실을 알 수 있게 한다.
- 저장소를 인터페이스로 받아서 테스트에서 바꿔 끼울 수 있다.

```ts
// lib/storage.ts
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type StorageFailure = "unavailable" | "quota" | "unknown";
export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; reason: StorageFailure };

type Backend = { store: StorageLike; persistent: boolean };

function toFailure(e: unknown): StorageFailure {
  if (e instanceof DOMException) {
    if (e.name === "QuotaExceededError") return "quota";
    if (e.name === "SecurityError") return "unavailable";
  }
  return "unknown";
}

export function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

export function createSafeStorage(resolve: () => Backend | null) {
  let backend: Backend | null | undefined;
  const current = () =>
    backend === undefined ? (backend = resolve()) : backend;

  function run<T>(fn: (store: StorageLike) => T): Result<T> {
    const b = current();
    if (!b) return { ok: false, reason: "unavailable" };
    try {
      return { ok: true, value: fn(b.store) };
    } catch (e) {
      return { ok: false, reason: toFailure(e) };
    }
  }

  return {
    get: (key: string) => run((s) => s.getItem(key)),
    set: (key: string, value: string) => run((s) => s.setItem(key, value)),
    remove: (key: string) => run((s) => s.removeItem(key)),
    /** false면 메모리에만 있다. 새로고침하면 사라진다 */
    isPersistent: () => current()?.persistent ?? false,
  };
}

export const storage = createSafeStorage(() => {
  if (typeof window === "undefined") return null; // 서버에는 저장소가 없다
  const ls = getLocalStorage(); // 5절
  return ls
    ? { store: ls, persistent: true }
    : { store: createMemoryStorage(), persistent: false };
});
```

몇 가지 설계 판단이 들어 있다.

- **저장소를 처음 쓸 때 고른다.** 모듈을 불러오는 시점에 고르면 서버에서 `window`가 없어 실패한다.
- **서버에서는 메모리로 대신하지 않는다.** 서버의 모듈 상태는 여러 요청이 함께 쓴다. 거기에 사용자 값을 담으면 다른 사용자에게 섞일 수 있다.
- **메모리 대체는 조용하지만 숨기지 않는다.** `isPersistent()`로 확인할 수 있다. 테마라면 신경 쓰지 않아도 되고, 작성 중인 글이라면 사용자에게 알려야 한다. 이 차이는 8절에서 본다.

테스트에서는 브라우저 없이 바꿔 끼운다.

```ts
const s = createSafeStorage(() => ({
  store: createMemoryStorage(),
  persistent: true,
}));

// 가득 찬 저장소를 흉내 낸다
const full = createSafeStorage(() => ({
  store: {
    getItem: () => null,
    setItem: () => {
      throw new DOMException("full", "QuotaExceededError");
    },
    removeItem: () => {},
  },
  persistent: true,
}));
full.set("draft", "..."); // { ok: false, reason: "quota" }
```

## 7. React 훅으로 연결하기

6절의 wrapper를 React 컴포넌트에서 쓰려면 한 가지가 더 필요하다. localStorage는 React 바깥의 저장소라서 값이 바뀌어도 React가 모른다. 이런 외부 저장소를 구독하는 훅이 `useSyncExternalStore`다.

### useSyncExternalStore는 언제, 왜 쓰나

React 문서는 이 훅을 "외부 저장소(external store)를 구독하게 해 주는 훅"이라고 정의한다. 컴포넌트는 보통 props, state, context에서만 데이터를 읽는다. 그런데 가끔 React 바깥에 있으면서 시간이 지나며 바뀌는 값을 읽어야 할 때가 있다. 문서가 꼽는 경우는 둘이다.

| 경우 | 예 |
| --- | --- |
| React 바깥에 상태를 두는 서드파티 상태 관리 라이브러리 | 문서 예제의 `todoStore` |
| 바뀌는 값과 그 변경을 알리는 이벤트를 가진 브라우저 API | `navigator.onLine` + `online`/`offline` 이벤트 |

localStorage는 두 번째에 해당한다. 값은 `getItem`으로 읽고, 다른 탭의 변경은 `storage` 이벤트로 알 수 있다. 문서는 `navigator.onLine`을 두고 "React가 모르는 사이에 바뀔 수 있으니 `useSyncExternalStore`로 읽으라"고 설명한다. localStorage도 똑같다.

**왜** 이 훅이어야 할까. `useState`에 담긴 값은 `setState`를 부르면 React가 다시 렌더한다. localStorage 값은 `setItem`을 불러도 React에 아무 신호가 가지 않는다. `useSyncExternalStore`는 그 신호를 이어 준다.

```text
subscribe(callback)   저장소가 바뀌면 callback을 부르겠다고 등록한다
getSnapshot()         지금 값을 읽는다
        ↓
callback이 불리면 React가 getSnapshot()을 다시 부르고
이전 값과 Object.is로 비교해 다르면 컴포넌트를 다시 렌더한다
```

**언제 쓰지 않나**도 문서에 있다. 가능하면 `useState`나 `useReducer` 같은 React의 기본 상태를 쓰라고 권한다. 이 훅은 주로 React가 아닌 기존 코드와 연결해야 할 때 쓸모가 있다. 앱 안에서만 쓰는 값이라면 React state로 충분하다. 새로고침 뒤에도 남아야 하거나 다른 탭과 공유해야 해서 localStorage에 둘 때 이 훅이 필요해진다.

### 같은 탭의 변경은 직접 알린다

`storage` 이벤트만 구독하면 부족하다. MDN에 따르면 이 이벤트는 같은 저장소를 쓰는 **다른** 문서가 값을 바꿀 때 오고, 값을 바꾼 창에서는 발생하지 않는다. 그래서 같은 탭 안의 변경은 wrapper가 직접 알려야 한다.

```ts
// lib/storage.ts (이어서)
const listeners = new Set<() => void>();

export function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener); // 다른 탭의 변경
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function setAndNotify(key: string, value: string) {
  const result = storage.set(key, value);
  if (result.ok) listeners.forEach((l) => l()); // 같은 탭의 변경
  return result;
}
```

### useStoredValue 훅

```tsx
// lib/useStoredValue.ts
"use client";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { setAndNotify, storage, subscribe } from "./storage";

export type Codec<T> = {
  parse: (raw: string) => T | null; // 검증에 실패하면 null
  stringify: (value: T) => string;
};

export function useStoredValue<T>(key: string, codec: Codec<T>, fallback: T) {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      const r = storage.get(key);
      return r.ok ? r.value : null; // 문자열 그대로 돌려준다
    },
    () => null, // 서버와 hydration에서는 항상 "값 없음"
  );

  const value = useMemo(
    () => (raw === null ? fallback : (codec.parse(raw) ?? fallback)),
    [raw, codec, fallback],
  );

  const setValue = useCallback(
    (next: T) => setAndNotify(key, codec.stringify(next)),
    [key, codec],
  );

  return [value, setValue] as const;
}
```

React 문서에서 가져온 규칙 두 가지가 코드에 반영되어 있다.

- **`getServerSnapshot`은 서버 렌더와 hydration에서 쓰이고, 서버와 클라이언트가 같은 값을 내야 한다.** 그래서 `() => null`로 고정했다. 이 인자를 빼면 서버 렌더에서 오류가 난다. 저장값은 hydration 뒤에 반영된다.
- **`getSnapshot`은 저장소가 바뀌지 않았으면 같은 값을 돌려줘야 한다.** 여기서 `JSON.parse`를 하면 부를 때마다 새 객체가 나와 계속 다시 렌더할 위험이 있다. 그래서 스냅샷은 원본 문자열로 두고, 파싱은 `useMemo`에서 한다.

쓰는 쪽은 키와 형식만 안다.

```tsx
// lib/storageKeys.ts — 키는 여기서만 정한다
export const STORAGE_KEYS = { theme: "app:theme", draft: "app:draft" } as const;
```

```tsx
type Theme = "light" | "dark";
const themeCodec: Codec<Theme> = {
  parse: (raw) => (raw === "light" || raw === "dark" ? raw : null),
  stringify: (v) => v,
};

function ThemeToggle() {
  const [theme, setTheme] = useStoredValue(
    STORAGE_KEYS.theme,
    themeCodec,
    "light",
  );
  return (
    <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
      {theme}
    </button>
  );
}
```

`themeCodec`은 컴포넌트 밖에 둔다. 렌더마다 새로 만들면 `useMemo`와 `useCallback`이 매번 다시 계산된다.

## 8. 저장 실패는 UX와 도메인 설계 문제다

wrapper가 예외를 결과로 바꿔 줬다. 그 결과로 무엇을 할지는 코드가 아니라 **데이터의 중요도**가 정한다.

| 데이터                  | 저장 실패 시 잃는 것        | 정책                                                         |
| ----------------------- | --------------------------- | ------------------------------------------------------------ |
| 테마, 사이드바 접힘     | 다음 방문에 기본값으로 보임 | 조용히 기본값. 사용자에게 알리지 않는다                      |
| 최근 검색어, 마지막 탭  | 약간의 편의                 | 조용히 무시. 필요하면 메모리로만 유지                        |
| 작성 중인 글의 임시저장 | 사용자가 쓴 내용            | 실패하거나 메모리뿐이면 **알린다**. 서버 임시저장을 고려한다 |
| 로그인 상태, 권한       | 인증 흐름 전체              | localStorage에 기대지 않는다. 서버 세션이 기준이다           |

테마는 앞의 `ThemeToggle` 그대로 둬도 된다. 실패하면 `setValue`가 `{ ok: false }`를 돌려주고, 저장값이 바뀌지 않았으니 화면도 이전 테마에 머문다. 3절 실험의 next-themes는 반대로 화면은 바꾸고 저장만 조용히 포기했다. 방식은 다르지만 사용자에게 알리지 않는다는 판단은 같다. 테마를 잃는 것은 알릴 만한 일이 아니다.

임시저장은 다르다. 사용자는 저장됐다고 믿고 탭을 닫는다.

```ts
function saveDraft(text: string): string | null {
  const result = setAndNotify(STORAGE_KEYS.draft, text);
  if (!result.ok) {
    return result.reason === "quota"
      ? "저장 공간이 부족해 임시저장하지 못했다."
      : "이 브라우저에서는 임시저장을 쓸 수 없다.";
  }
  if (!storage.isPersistent()) {
    return "임시저장은 이 탭을 닫으면 사라진다.";
  }
  return null; // 알릴 것 없음
}
```

인증은 더 단순하다. localStorage에 넣은 로그인 표시는 지워질 수 있고(2절), 사용자가 바꿀 수도 있다(9절). 그러니 화면이 "로그인한 것 같다"고 판단하는 근거로 쓰지 않는다. 판단은 서버 세션이 한다.

## 9. 보안: 사용자가 값을 바꿀 수 있다

OWASP HTML5 Security Cheat Sheet는 Local Storage 절에서 몇 가지를 분명히 권한다.

- 민감한 정보를 localStorage에 두지 않는다. XSS가 한 번이라도 나면 그 스크립트가 저장된 데이터를 모두 가져갈 수 있다.
- 세션 식별자를 localStorage에 두지 않는다. 자바스크립트로 언제든 읽을 수 있기 때문이다. 쿠키라면 httpOnly 플래그로 이 위험을 줄일 수 있다.
- 저장된 객체를 신뢰하지 않는다. XSS로 악성 데이터가 들어가 있을 수 있다.
- 로컬 권한이 있는 사용자는 앱이 요구하는 인증을 우회할 수 있다는 점도 짚는다.
- 오래 남길 필요가 없으면 sessionStorage를 쓴다.

브라우저 개발자 도구를 열 수 있는 사용자라면 누구나 이 "로컬 권한이 있는 사용자"에 해당한다고 본다. 그러니 **권한, 역할, 가격, 결제 상태처럼 결과에 영향을 주는 값은 서버가 판단한다.** localStorage의 `role: "admin"`은 화면을 어떻게 그릴지에 대한 힌트일 수는 있어도 근거가 될 수는 없다.

읽은 값은 항상 검증한다. 7절의 `Codec`이 그 자리다. 4절의 잘못된 예 3처럼 객체를 저장했다면 타입 가드로 모양을 확인한다.

```ts
type Settings = { fontSize: number; sidebar: "open" | "closed" };

function isSettings(v: unknown): v is Settings {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s.fontSize === "number" &&
    (s.sidebar === "open" || s.sidebar === "closed")
  );
}

export const settingsCodec: Codec<Settings> = {
  parse: (raw) => {
    try {
      const v: unknown = JSON.parse(raw);
      return isSettings(v) ? v : null;
    } catch {
      return null; // 깨진 JSON은 "값 없음"으로
    }
  },
  stringify: (v) => JSON.stringify(v),
};
```

스키마 라이브러리를 쓴다면 `parse` 안을 그것으로 바꾸면 된다. 중요한 것은 **읽은 문자열이 곧바로 앱의 타입이 되지 않게** 경계를 하나 두는 것이다.

## 정리

localStorage는 세 가지로 실패한다. 접근이 막히고, 꽉 차고, 조용히 사라진다. 앞의 둘은 예외로, 마지막은 `null`로 드러난다. 그래서 읽기·쓰기를 wrapper로 감싸 예외를 결과로 바꿨다. React에서는 저장값이 바뀌면 화면이 따라 바뀌도록 훅 하나로 연결했다.

그다음은 코드가 아니라 판단의 문제다. localStorage에 값을 넣기 전에 이 질문을 한 번 해 본다.

**"이 값이 저장되지 않으면 무슨 일이 생기나?"**

답이 "기본값으로 보인다"면 조용히 넘기면 된다. "사용자가 쓴 내용을 잃는다"면 알려야 한다. "권한이 바뀐다"면 애초에 localStorage에 둘 값이 아니다.

## 참고

- [MDN — Window.localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage) — getter의 SecurityError 조건, UTF-16 문자열, 시크릿 세션 종료 시 삭제
- [MDN — Using the Web Storage API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API/Using_the_Web_Storage_API) — `storageAvailable` 확인 패턴, 시크릿 모드 한도 0 가능성, 문자열만 저장
- [MDN — Storage quotas and eviction criteria](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) — QuotaExceededError 처리, Safari 7일 삭제
- [WHATWG HTML — Web storage](https://html.spec.whatwg.org/multipage/webstorage.html) — `localStorage` getter, `setItem`의 QuotaExceededError, `storage` 이벤트, sessionStorage 복사
- [WHATWG Storage Standard — Registered storage endpoints](https://storage.spec.whatwg.org/#registered-storage-endpoints) — localStorage·sessionStorage 권장 quota 5 MiB(바이트 기준)
- [MDN — Window.sessionStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage) — 탭 단위 세션, 새 탭으로 복사, 세션 복원
- [MDN — QuotaExceededError](https://developer.mozilla.org/en-US/docs/Web/API/QuotaExceededError) — DOMException에서 하위 클래스로 바뀐 경위, `quota`·`requested`, 브라우저 지원
- [MDN — DOMException](https://developer.mozilla.org/en-US/docs/Web/API/DOMException) — legacy 코드 값 22
- [MDN — iframe](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe) — sandbox의 `allow-same-origin`
- [WebKit — Full Third-Party Cookie Blocking and More](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/) — ITP의 7일 규칙과 대상 저장소, 홈 화면 웹 앱 예외
- [WebKit Bugzilla 157010](https://bugs.webkit.org/show_bug.cgi?id=157010) — Safari 프라이빗 모드의 QuotaExceededError와 2017년 수정
- [Chrome — Storage Partitioning](https://privacysandbox.google.com/cookies/storage-partitioning) — Chrome 115부터 서드파티 저장소 분리
- [MDN — State Partitioning](https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/State_Partitioning) — Firefox 103부터 기본 적용
- [Chromium — Uncaught SecurityError: Failed to read the 'localStorage' property](https://chromium.org/for-testers/bug-reporting-guidelines/uncaught-securityerror-failed-to-read-the-localstorage-property-from-window-access-is-denied-for-this-document) — 서드파티 쿠키 차단 시 iframe의 SecurityError
- [Node.js — Globals: localStorage](https://nodejs.org/api/globals.html#localstorage) — Node의 전역 localStorage와 `--localstorage-file`
- [MDN — Window: storage event](https://developer.mozilla.org/en-US/docs/Web/API/Window/storage_event) — 다른 문서에서만 발생, 변경한 창에서는 발생하지 않음
- [OWASP — HTML5 Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html) — Local Storage 보안 권고
- [React — useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore) — 외부 저장소 구독, 언제 쓰나, `getSnapshot`·`getServerSnapshot` 규칙
- [next-themes v0.4.6 — src/index.tsx](https://github.com/pacocoursey/next-themes/blob/v0.4.6/next-themes/src/index.tsx) — 이 블로그의 테마 라이브러리. `setItem`·`getItem`을 `try/catch`로 감싼다
