---
slug: localstorage-can-fail
title: "localStorage Is Not Always Safe: A Browser Storage That Can Fail"
description: "Even localStorage.setItem can throw. When SecurityError and QuotaExceededError happen, why common guards miss them, and how to wrap storage and set failure policies by how much the data matters."
date: 2026-12-09
tags: ["javascript", "browser"]
thumbnail: "/uploads/2026/12/localstorage-can-fail.png"
draft: true
---

# localStorage Is Not Always Safe: A Browser Storage That Can Fail

---

This blog stores its theme in localStorage through next-themes. Pick dark mode and the value lands under the `blog-Theme` key, so the next visit opens in the same theme.

```ts
localStorage.setItem("blog-Theme", "dark");
```

I never thought of this line as something that could fail. The most I worried about was a missing key or a bad value.

Yet inside next-themes, this line is wrapped in `try { ... } catch {}`. There is a reason. **This one line can throw.** It can even throw before `setItem` runs, at the moment you read the name `localStorage`. And sometimes a write succeeds, then the value quietly disappears one day.

This post treats localStorage not as "storage that is always there" but as **"an external resource that can fail."** We look at when it fails, then move from common broken guards to an availability check, a TypeScript wrapper, and a React hook. Finally, we decide how to handle failure based on how much the data matters.

## 1. When Do We Reach for localStorage?

Here is what we expect from localStorage, side by side with sessionStorage.

| Expectation | localStorage | sessionStorage |
| --- | --- | --- |
| Survives a reload | Yes | Yes |
| Survives closing and reopening the browser | Yes | Usually not (may come back if the browser restores the session) |
| Shared with other tabs on the same origin | Yes | Per tab (a new tab opened from a link starts with a copy) |
| Gets a `storage` event when another document changes it | Yes, across tabs | Only between documents in the same tab |
| Recommended quota (Storage Standard, per origin) | 5 MiB | 5 MiB |

One common misconception: "I put it in localStorage so the settings survive logout." **localStorage knows nothing about login or logout.** It just holds values per origin.

So a value surviving logout is not a feature. It means the app has to decide whether to clear it. If someone else uses the same browser, they see the previous person's values.

## 2. localStorage Can Fail? When and Why

Failures fall into three groups.

| Group | When | How it shows up |
| --- | --- | --- |
| ① Access is blocked | The user blocks site data, the origin is opaque, a sandboxed iframe without `allow-same-origin` | `SecurityError` the moment you read `window.localStorage` |
| ② Quota exceeded | The origin's limit is reached, some browsers give private mode a quota of 0 | `QuotaExceededError` from `setItem` |
| ③ Saved, then gone | Safari ITP's 7-day rule, all private windows closed | No exception. The next read returns `null` |

The conditions for ① come from MDN and the HTML spec. According to MDN, access can fail when the origin is not a valid scheme/host/port tuple, such as with `file:` or `data:` URLs. The same goes for a user who configured the browser to block data storage for the page. For blocked cookies, MDN only says the browser will "probably" treat it as a storage ban. I did not verify what Chrome or Firefox actually do.

Without `allow-same-origin`, a sandboxed iframe is treated as a special origin that always fails the same-origin check (MDN). The spec says the getter throws `SecurityError` when the origin is opaque. Put the two rules together and simply reading `localStorage` inside such an iframe throws.

③ is easier to miss because nothing throws. According to the WebKit blog (March 2020), Safari ITP deletes all script-writable storage if the user has not interacted with the site for 7 days of Safari use. LocalStorage is on that list. Web apps added to the home screen are counted separately, and WebKit said it expects their data not to be deleted.

### A Third-Party iframe Usually Gets "Different Storage," Not a Failure

An iframe embedded in another site usually does not fail. Values are stored, but partitioned by top-level site. Per Chrome's docs, this has been on for all users since Chrome 115. Per MDN, Firefox has enabled it by default since 103. The same widget embedded on a.com and b.com cannot see each other's values. I did not verify Safari's behavior.

There is an exception. A Chromium doc says that when the user blocks third-party cookies, reading `localStorage` inside the iframe throws `SecurityError`. The doc is old, so I could not confirm whether current Chrome still does this. If you build widgets, prepare for case ① too.

### "localStorage Doesn't Work in Private Mode" Is Wrong

This belief is a fossil of old Safari behavior.

| When | Behavior | Source |
| --- | --- | --- |
| Old Safari (reported 2016, against Safari 9) | `setItem` throws `QuotaExceededError` in private mode | WebKit bug 157010 |
| WebKit fix, April 2017 | Private-mode localStorage kept in memory | The fix commit on the same bug |
| Today (MDN, general description) | It works. Cleared when the last private tab closes | MDN Window.localStorage |

I could not confirm which Safari version shipped the fix. I also could not confirm current private-mode behavior per browser from individual official docs. MDN notes that some browsers may hand out an empty storage with a quota of 0. So the accurate statement is: **localStorage usually works in private mode, but it doesn't last, and in some environments writes can fail.**

## 3. When Does localStorage Throw?

There are two places an exception can come from.

```text
window.localStorage          ← the getter. SecurityError here
  .setItem("theme", "dark")  ← QuotaExceededError here
```

### SecurityError: On Read

In the HTML spec, `window.localStorage` is a getter, not a plain property. If it cannot obtain the storage, the getter throws a `SecurityError` DOMException. That is group ① from section 2. **It fails just by reading the name, before any method is called.**

### QuotaExceededError: On Write

The spec says `setItem` throws `QuotaExceededError` when the value cannot be stored. MDN's quota page also recommends handling it with `try...catch`.

The limit lives not in the HTML spec but in the WHATWG Storage Standard. The recommended quota for localStorage is 5 MiB (5 × 2^20 bytes) per origin. It is a recommendation, so what a browser actually grants can differ. If you plan to store large values, don't rely on the limit. Handle the failure.

### Check the `name`

The shape of `QuotaExceededError` is changing. It used to be a plain `DOMException` whose `name` is `"QuotaExceededError"`. The current spec makes it a separate interface that extends `DOMException` and can carry `quota` and `requested`. But according to MDN's compatibility table, only Chrome and Edge 138+ support the subclass so far. Other browsers still throw a plain `DOMException`.

So don't check with `instanceof QuotaExceededError`. This check works in both cases:

```ts
function isQuotaExceeded(e: unknown): boolean {
  return e instanceof DOMException && e.name === "QuotaExceededError";
}
```

MDN still lists the legacy code `22`, but don't rely on numbers. Some say browsers used different codes, but I could not confirm that from a primary source, so I leave it out.

### Forcing a QuotaExceededError on This Blog

Reading about it doesn't land, so I ran this blog locally and filled the storage from the Chrome DevTools console.

First, clear the theme key and leftovers from earlier runs, then reload. The page opens in the default (light) theme.

```js
Object.keys(localStorage).filter((k) => k.startsWith("fill-")).forEach((k) => localStorage.removeItem(k));
localStorage.removeItem("blog-Theme");
```

Then fill the storage to the brim. Start at 1M characters and halve the size on each failure. Going all the way down to 1 character leaves almost no gap.

```js
let n = 0;
for (let size = 1024 * 1024; size >= 1; size = Math.floor(size / 2)) {
  try { for (;;) localStorage.setItem(`fill-${n++}`, "x".repeat(size)); } catch {}
}
const total = Object.keys(localStorage).reduce((s, k) => s + k.length + localStorage.getItem(k).length, 0);
console.log("Total characters stored (keys + values):", total.toLocaleString());

try {
  localStorage.setItem("blog-Theme", "dark");
  console.log("Theme saved");
} catch (e) {
  console.log("Theme save failed →", e.name);
}
```

The result:

```text
Total characters stored (keys + values): 5,242,879
Theme save failed → QuotaExceededError
```

Nothing more fit after 5,242,879 characters of keys and values. That is one less than 5 × 2^20 = 5,242,880. The number matches the Storage Standard's recommendation. But the spec defines it in bytes, and what I counted here is characters. I did not check how many bytes Chrome counts per character internally. This was a single run with ASCII only, so I also did not check whether other characters, such as Korean, behave the same.

`"blog-Theme"` plus `"dark"` is 14 characters, and there was no room for them. On my first try I filled in 1K-character chunks only, and those 14 characters fit in the leftover gap, so the theme save succeeded. **"Full" means there is no room for the next value you want to write.** A small value can still fit in storage that looks full.

In this state, I clicked the dark mode toggle.

```text
Click toggle → the page turns dark
Reload       → back to light
Console      → no errors at all
```

That's because next-themes swallowed the `setItem` failure with an empty `catch`. The user thinks the theme changed, but nothing was saved. For a theme, that's an acceptable failure. If the same thing happened to a draft, it would be a different story. Section 8 covers that difference.

When you're done, run the cleanup code from the start again to remove the filler values.

## 4. Common Guards That Don't Work

```ts
// Broken example 1. Existence check
if (window.localStorage) {
  window.localStorage.setItem("theme", "dark");
}

// Broken example 2. typeof check
if (typeof localStorage !== "undefined") {
  localStorage.setItem("theme", "dark");
}
```

Both call the getter from section 3. `if (window.localStorage)` has to read the value to decide truthiness, and `typeof localStorage` also reads the global `localStorage`. Where access is blocked, **the check itself throws.** MDN also notes that checking for the property, as with usual feature detection, is not enough. Browsers can disable storage while keeping the global object around.

```ts
// Broken example 3. Trusting stored values when parsing
const settings = JSON.parse(localStorage.getItem("settings") ?? "{}");
```

The value may have been changed by the user or by an older version of your code. If the string is broken, `JSON.parse` throws `SyntaxError` and the app dies on its first screen.

```ts
// Broken example 4. Direct access during render (SSR, e.g. Next.js)
const theme = localStorage.getItem("theme") ?? "light";
```

There is no `window` on the server. Up to Node 24 there is no `localStorage` either, so reading it in a component body throws `ReferenceError` during server rendering. Since Node 25 there is a global `localStorage`, but it isn't usable without specifying a storage file (Node docs). In that case the `typeof localStorage` check passes and the next line fails. Either way, the server cannot read the user's values.

A `typeof window === "undefined"` check solves the server problem. It doesn't stop the `SecurityError` in the browser.

## 5. Checking Availability

MDN recommends actually writing once and removing it. Here is a localStorage-only version based on MDN's `storageAvailable`. The server check (`typeof window`) is my addition and not in MDN's example.

```ts
export function getLocalStorage(): Storage | null {
  if (typeof window === "undefined") return null; // SSR

  let storage: Storage | undefined;
  try {
    storage = window.localStorage; // read the getter inside try, too
    const probe = "__storage_test__";
    storage.setItem(probe, probe);
    storage.removeItem(probe);
    return storage;
  } catch (e) {
    // Full, but already holding data: treat it as storage that exists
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

Two things matter here.

- The line reading `window.localStorage` is inside `try`, so `SecurityError` is caught too.
- Even on `QuotaExceededError`, storage that already holds values counts as available. That's how it tells a zero-quota empty storage apart from a genuinely full one, as MDN explains.

Still, this check is **only a starting point.** It can pass at startup and still hit `QuotaExceededError` later when you write something big. Values in storage that passed the check can still be wiped by ITP. So every read and write needs to be wrapped regardless.

## 6. A Basic Safe Wrapper

Three goals:

- `get` / `set` / `remove` **return a result** instead of throwing.
- Fall back to in-memory storage when localStorage is unavailable, but make that visible.
- Take the storage as an interface so tests can swap it out.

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
    /** false means memory only. Gone on reload */
    isPersistent: () => current()?.persistent ?? false,
  };
}

export const storage = createSafeStorage(() => {
  if (typeof window === "undefined") return null; // no storage on the server
  const ls = getLocalStorage(); // section 5
  return ls
    ? { store: ls, persistent: true }
    : { store: createMemoryStorage(), persistent: false };
});
```

A few design decisions are baked in.

- **Pick the storage on first use.** Picking it at module load time fails on the server, where there is no `window`.
- **No in-memory fallback on the server.** Module state on a server is shared across requests. Putting user values there can leak them to other users.
- **The memory fallback is quiet, but not hidden.** `isPersistent()` tells you. For a theme you can ignore it. For a draft you should tell the user. Section 8 covers the difference.

In tests, swap it out without a browser.

```ts
const s = createSafeStorage(() => ({
  store: createMemoryStorage(),
  persistent: true,
}));

// Simulate full storage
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

## 7. Connecting It to React With a Hook

To use the section 6 wrapper from React components, you need one more piece. localStorage lives outside React, so React doesn't know when a value changes. The hook for subscribing to that kind of external store is `useSyncExternalStore`.

### When and Why to Use useSyncExternalStore

The React docs define it as a hook that "lets you subscribe to an external store." Components usually read data only from props, state, and context. Sometimes, though, a component needs a value that lives outside React and changes over time. The docs list two cases.

| Case | Example |
| --- | --- |
| Third-party state management libraries that hold state outside React | `todoStore` in the docs' example |
| Browser APIs that expose a mutable value and events for its changes | `navigator.onLine` + `online`/`offline` events |

localStorage is the second kind. You read the value with `getItem`, and changes from other tabs arrive as `storage` events. The docs say `navigator.onLine` "can change without React's knowledge," so you should read it with `useSyncExternalStore`. Same for localStorage.

**Why** this hook? A value in `useState` triggers a re-render when you call `setState`. Calling `setItem` sends React no signal at all. `useSyncExternalStore` wires that signal in.

```text
subscribe(callback)   register: call callback when the store changes
getSnapshot()         read the current value
        ↓
When callback fires, React calls getSnapshot() again,
compares it to the previous value with Object.is, and re-renders if it changed
```

The docs also say **when not to** use it. Prefer React's built-in state, `useState` or `useReducer`, when possible. The hook is mostly useful for integrating with existing non-React code. If a value only lives inside the app, React state is enough. You need this hook when the value goes into localStorage because it must survive a reload or be shared across tabs.

### Notify Same-Tab Changes Yourself

Subscribing to the `storage` event alone isn't enough. Per MDN, the event fires when **another** document using the same storage changes a value, not in the window that made the change. So the wrapper must announce same-tab changes itself.

```ts
// lib/storage.ts (continued)
const listeners = new Set<() => void>();

export function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener); // changes from other tabs
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function setAndNotify(key: string, value: string) {
  const result = storage.set(key, value);
  if (result.ok) listeners.forEach((l) => l()); // changes in this tab
  return result;
}
```

### The useStoredValue Hook

```tsx
// lib/useStoredValue.ts
"use client";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { setAndNotify, storage, subscribe } from "./storage";

export type Codec<T> = {
  parse: (raw: string) => T | null; // null if validation fails
  stringify: (value: T) => string;
};

export function useStoredValue<T>(key: string, codec: Codec<T>, fallback: T) {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      const r = storage.get(key);
      return r.ok ? r.value : null; // return the raw string as is
    },
    () => null, // always "no value" on the server and during hydration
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

Two rules from the React docs shape this code.

- **`getServerSnapshot` is used for server rendering and hydration, and must return the same value on server and client.** That's why it's fixed to `() => null`. Omit it and server rendering throws. The stored value shows up after hydration.
- **`getSnapshot` must return the same value while the store hasn't changed.** Calling `JSON.parse` there would produce a new object every time and risk endless re-renders. So the snapshot stays a raw string, and parsing happens in `useMemo`.

Callers only know the key and the format.

```tsx
// lib/storageKeys.ts — keys are defined only here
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

Keep `themeCodec` outside the component. If you create it on every render, `useMemo` and `useCallback` recompute every time.

## 8. A Failed Write Is a UX and Domain Design Problem

The wrapper turned exceptions into results. What to do with those results is decided not by code but by **how much the data matters**.

| Data | What a failed write loses | Policy |
| --- | --- | --- |
| Theme, sidebar collapsed | Defaults on the next visit | Fall back quietly. Don't tell the user |
| Recent searches, last tab | A bit of convenience | Ignore quietly. Keep in memory if needed |
| Draft autosave | What the user wrote | **Tell the user** on failure or when memory-only. Consider server-side drafts |
| Login state, permissions | The whole auth flow | Don't rely on localStorage. The server session is the source of truth |

The `ThemeToggle` above is fine as is for a theme. On failure, `setValue` returns `{ ok: false }`, the stored value doesn't change, and the screen stays on the previous theme. The next-themes run in section 3 did the opposite: it changed the screen and silently gave up on saving. Different mechanics, same decision: don't tell the user. Losing a theme isn't worth a notification.

Drafts are different. The user believes the draft was saved and closes the tab.

```ts
function saveDraft(text: string): string | null {
  const result = setAndNotify(STORAGE_KEYS.draft, text);
  if (!result.ok) {
    return result.reason === "quota"
      ? "Couldn't save your draft: storage is full."
      : "Draft saving isn't available in this browser.";
  }
  if (!storage.isPersistent()) {
    return "Your draft will be lost when you close this tab.";
  }
  return null; // nothing to report
}
```

Auth is simpler. A login flag in localStorage can disappear (section 2) and can be edited by the user (section 9). So don't use it as grounds for the UI to decide "looks logged in." The server session decides.

## 9. Security: Users Can Change the Values

The OWASP HTML5 Security Cheat Sheet makes a few clear recommendations in its Local Storage section.

- Don't store sensitive information in localStorage. A single XSS lets that script take all stored data.
- Don't store session identifiers in localStorage. JavaScript can always read them. With cookies, the httpOnly flag can mitigate this risk.
- Don't trust stored objects. XSS may have planted malicious data.
- It also points out that a user with local privileges can bypass the authentication the app requires.
- Use sessionStorage when the data doesn't need to persist.

In my view, anyone who can open the browser's DevTools counts as that "user with local privileges." So **values that affect outcomes, such as permissions, roles, prices, or payment status, are decided by the server.** A `role: "admin"` in localStorage can be a hint for how to render the UI, but never the grounds for a decision.

Always validate what you read. The `Codec` from section 7 is the place for it. If you stored an object, as in broken example 3 from section 4, check its shape with a type guard.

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
      return null; // treat broken JSON as "no value"
    }
  },
  stringify: (v) => JSON.stringify(v),
};
```

If you use a schema library, put it inside `parse`. What matters is having a boundary so that **a string you read never becomes an app type directly.**

## Summary

localStorage fails in three ways. Access gets blocked, it fills up, and values quietly vanish. The first two show up as exceptions, the last as `null`. So we wrapped reads and writes to turn exceptions into results. In React, a single hook keeps the screen in sync when the stored value changes.

After that, it's a matter of judgment, not code. Before putting a value in localStorage, ask one question.

**"What happens if this value isn't saved?"**

If the answer is "the user sees a default," let it fail quietly. If it's "the user loses what they wrote," tell them. If it's "permissions change," it never belonged in localStorage.

## References

- [MDN — Window.localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage) — When the getter throws SecurityError, UTF-16 strings, cleared when a private session ends
- [MDN — Using the Web Storage API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API/Using_the_Web_Storage_API) — The `storageAvailable` pattern, possible zero quota in private mode, strings only
- [MDN — Storage quotas and eviction criteria](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) — Handling QuotaExceededError, Safari's 7-day deletion
- [WHATWG HTML — Web storage](https://html.spec.whatwg.org/multipage/webstorage.html) — The `localStorage` getter, QuotaExceededError from `setItem`, the `storage` event, sessionStorage copying
- [WHATWG Storage Standard — Registered storage endpoints](https://storage.spec.whatwg.org/#registered-storage-endpoints) — Recommended 5 MiB quota for localStorage and sessionStorage (in bytes)
- [MDN — Window.sessionStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage) — Per-tab sessions, copying into new tabs, session restore
- [MDN — QuotaExceededError](https://developer.mozilla.org/en-US/docs/Web/API/QuotaExceededError) — From DOMException to a subclass, `quota` and `requested`, browser support
- [MDN — DOMException](https://developer.mozilla.org/en-US/docs/Web/API/DOMException) — Legacy code 22
- [MDN — iframe](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe) — `allow-same-origin` in sandbox
- [WebKit — Full Third-Party Cookie Blocking and More](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/) — ITP's 7-day rule, affected storage, home screen web app exception
- [WebKit Bugzilla 157010](https://bugs.webkit.org/show_bug.cgi?id=157010) — QuotaExceededError in Safari private mode and the 2017 fix
- [Chrome — Storage Partitioning](https://privacysandbox.google.com/cookies/storage-partitioning) — Third-party storage partitioned since Chrome 115
- [MDN — State Partitioning](https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/State_Partitioning) — On by default since Firefox 103
- [Chromium — Uncaught SecurityError: Failed to read the 'localStorage' property](https://chromium.org/for-testers/bug-reporting-guidelines/uncaught-securityerror-failed-to-read-the-localstorage-property-from-window-access-is-denied-for-this-document) — SecurityError in iframes when third-party cookies are blocked
- [Node.js — Globals: localStorage](https://nodejs.org/api/globals.html#localstorage) — Node's global localStorage and `--localstorage-file`
- [MDN — Window: storage event](https://developer.mozilla.org/en-US/docs/Web/API/Window/storage_event) — Fires only in other documents, not in the window that made the change
- [OWASP — HTML5 Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html) — Local Storage security recommendations
- [React — useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore) — Subscribing to external stores, when to use it, rules for `getSnapshot` and `getServerSnapshot`
- [next-themes v0.4.6 — src/index.tsx](https://github.com/pacocoursey/next-themes/blob/v0.4.6/next-themes/src/index.tsx) — This blog's theme library. Wraps `setItem` and `getItem` in `try/catch`
