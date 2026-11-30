---
slug: next-vs-vanilla-blog
title: "Rebuilding My Blog Without a Framework, With AI, and Comparing the Two"
date: 2026-11-30
tags: ["nextjs", "javascript", "typescript"]
description: "I had Claude Code rebuild this Next.js blog with no framework. Same 98 URLs and identical output, 3.5x faster builds, and post pages ship 8.4 KB of JS instead of 182.9 KB."
draft: true
---

# Rebuilding My Blog Without a Framework, With AI, and Comparing the Two

---

I had several reasons for building this blog on Next.js in the first place.

I wanted to adopt new meta-framework features gradually, to manage content as markdown files instead of a database, and to get search engine visibility (SEO).
I also wanted to build and run something entirely my own, and try directions that differ from what I pursue at work.

I learned a lot of small things along the way, and I enjoyed owning every part of it myself: analysis, planning and development.

When you build something, side questions keep branching off.
One of them came from using AI every day: do I really need a framework? I had some free time, so I decided to find out.

I rebuilt the blog without Next.js or React, then compared the two results in numbers.

## 1. The Rules

A fair comparison needs the same conditions. These were the rules.

- **Same posts.** The build copies the original repo's `content/` as is.
- **Same scope.** Everything gets rebuilt: ko/en home, posts, tag lists with
  pagination, about, 404, search, dark mode, carousel, menu, language switch,
  sitemap, robots, SEO meta, JSON-LD, and font subsetting.
- **No framework.** No Next, React, template engine, bundler, or dev server
  tooling. `tsx` (esbuild under the hood) runs TS and JSX, but nothing is
  bundled. Each file is only transpiled on its own.
- **Building-block libraries stay.** The original already used `markdown-it`,
  `prismjs`, `gray-matter`, `cheerio` and the `tailwindcss` CLI. Rewriting
  those too would turn this into something other than a framework comparison.

## 2. What I Had to Build Myself

Strip out what Next.js did for me, and five gaps were left to fill.

| What Next handled          | The vanilla replacement                                  |
| -------------------------- | -------------------------------------------------------- |
| React server rendering     | A tiny runtime that turns JSX into HTML strings          |
| `generateStaticParams`     | A route table mapping URLs to page functions             |
| `generateMetadata`         | metadata object → `<head>` tags                          |
| `"use client"` components  | Plain TS modules (search, theme, menu, carousel, tag list) |
| `next dev`                 | File watching + static server + auto reload              |

### Keeping JSX

I didn't want to rewrite every component as template strings. JSX is just
syntax, and React is only one runtime that handles it. Change TypeScript's
`jsxImportSource`, and your own function gets called instead of React's.

```json
// tsconfig.json
"jsx": "react-jsx",
"jsxImportSource": "#jsx"
```

The compiler now turns JSX into `jsx()` calls from `#jsx/jsx-runtime`. Node's
subpath imports point that path at a real file.

```json
// package.json
"imports": {
  "#jsx/jsx-runtime": "./src/jsx/jsx-runtime.ts"
}
```

This runtime has no hooks, no state, and no context. **The site is statically generated, so everything is serialized to HTML at build time.**
All it does is join tags and attributes and escape text.

```ts
function renderChild(child: Child): string {
  if (
    child === null ||
    child === undefined ||
    child === false ||
    child === true
  ) {
    return "";
  }
  if (Array.isArray(child)) {
    return child.map(renderChild).join("");
  }
  if (child instanceof SafeHtml) {
    return child.value;
  }
  return escapeHtml(String(child));
}
```

The fiddly part is attribute names. A separate table maps React prop names to
HTML attribute names: `className` → `class`, `htmlFor` → `for`,
`strokeLinecap` → `stroke-linecap`, and so on. Names missing from the table
are printed as is. The table only covers names this blog uses, so `httpEquiv`
or `colSpan` will need entries the day they show up. The escaping rules match
React's exactly, so the output comparison doesn't pick up spurious differences.

### JS Only Where Something Moves

Anything that reacts to clicks, like the search modal or the dark mode toggle,
gets a `data-island` attribute in the HTML. Modules in `src/client/` find those
elements and attach event listeners. Next downloads the React runtime and
hydrates Client Components. The vanilla version has no runtime and attaches
events **only to the pieces that need them**.

### A Dev Server, Too

Without `next dev`, I needed my own dev server. It uses only Node's built-in
`http`, `fs` and `child_process`.

```text
save file → fs.watch fires → batch for 100ms → build in a child process → update dist/
                                                                    ↓
browser ← "reload" or "error" over SSE ← build finishes
```

Re-`import`ing the build in the same process doesn't pick up edited code,
because of Node's module cache. So **every build runs in a fresh child
process.** A CSS change rebuilds only CSS; a client module change rebuilds
only JS.

This was the hardest part. Reviews caught the problems one by one: false
positives in the broken-link check, CSS changes misclassified as HTML builds,
a half-written `dist` after a failed build, and path traversal (`../`) in the
static server.

## 3. How I Built It With AI

Claude Code wrote the code. My job was to set the scope, approve the plan, and
check the results. The workflow followed the Superpowers plugin step by step.

```text
design doc → implementation plan (14 tasks) → a subagent implements each task → review → commit
```

- **Design**: I first wrote down what to build and how to compare. The rules in
  section 1 and the bar of "URLs, meta, JSON-LD and body must match" came from
  here.
- **Plan**: The design was split into 14 tasks. Each listed the files to
  create, the tests to write first, the commands to verify, and the commit
  message.
- **Implementation**: Each task went to a fresh subagent. It didn't see earlier
  conversations; it worked from the plan alone. Each task was reviewed, then
  committed with my approval.

### What Review Caught

Some bugs passed the tests and were caught only in review.

| Where                 | Problem caught                                                                                       |
| --------------------- | ---------------------------------------------------------------------------------------------------- |
| Shared components     | `<` inside JSON-LD wasn't escaped                                                                    |
| Build                 | A partial-build option name collided, so it always failed. Paths inside code samples counted as broken links |
| Dev server            | CSS changes were classified as HTML builds. A stream error crashed it. The static server allowed escaping with `../` |
| Final full review     | Lighthouse runs blocked the server, so every run timed out. Changes in `src/lib` didn't rebuild JS   |

### The Plan Was Wrong in Places

I wrote the plan on November 20. Before implementation started, I reorganized
the original blog's `app/lib/posts` into stage folders, which made the file
paths in the plan wrong. The main session running the work built a mapping
from old paths to new ones and handed it to each subagent.

### What the AI Couldn't Do

It couldn't click through the site in a browser. The environment had no
browser automation tools. The search modal, theme, menu, carousel, and the dev
server's auto reload and error overlay were verified only through code and
tests. Small defects found in review (like the carousel showing "1 / 0" when
there are no posts) were logged, not fixed.

## 4. Is the Output the Same?

Before comparing numbers, one thing has to hold: **do both sides produce the
same site?** If not, the numbers mean nothing.

I wrote a script that compares the two builds URL by URL.

| Check                         | Result       |
| ----------------------------- | ------------ |
| URLs (Next / vanilla / shared) | 98 / 98 / 98 |
| URLs on only one side         | 0            |
| Meta tag differences          | 0            |
| JSON-LD differences           | 0            |
| Body (`<main>`) differences   | 0            |
| sitemap.xml · robots.txt      | Identical    |

I also checked that the script really catches differences. When I deliberately
changed `<main>` and `<title>`, it caught both.

This comparison only covers `<main>`, meta and JSON-LD, though. Markup outside
`<main>`, like the header, footer and language-switch links, and what happens
on click are outside the automated check.

## 5. The Numbers

<figure class="post-chart not-prose">
<figcaption class="post-chart-title">Next vs. vanilla (lower is better for all)</figcaption>
<div class="post-chart-legend"><span>Next</span><span class="is-vanilla">Vanilla</span></div>
<div class="post-chart-grid">
<div><div class="post-chart-panel-title">Build time (cold, median of 5)</div><div class="post-chart-row no-label"><span class="post-chart-bars"><span class="post-chart-bar" style="width:100%"></span><span class="post-chart-bar is-vanilla" style="width:28.49%"></span></span><span class="post-chart-values"><span>17.2s</span><span class="is-vanilla">4.9s</span></span></div></div>
<div><div class="post-chart-panel-title">Installed packages</div><div class="post-chart-row no-label"><span class="post-chart-bars"><span class="post-chart-bar" style="width:100%"></span><span class="post-chart-bar is-vanilla" style="width:31.22%"></span></span><span class="post-chart-values"><span>426</span><span class="is-vanilla">133</span></span></div></div>
<div><div class="post-chart-panel-title">node_modules size</div><div class="post-chart-row no-label"><span class="post-chart-bars"><span class="post-chart-bar" style="width:100%"></span><span class="post-chart-bar is-vanilla" style="width:8.84%"></span></span><span class="post-chart-values"><span>708.4 MB</span><span class="is-vanilla">62.6 MB</span></span></div></div>
<div><div class="post-chart-panel-title">Total output size</div><div class="post-chart-row no-label"><span class="post-chart-bars"><span class="post-chart-bar" style="width:100%"></span><span class="post-chart-bar is-vanilla" style="width:39.8%"></span></span><span class="post-chart-values"><span>19.6 MB</span><span class="is-vanilla">7.8 MB</span></span></div></div>
<div><div class="post-chart-panel-title">Home JS (gzip)</div><div class="post-chart-row no-label"><span class="post-chart-bars"><span class="post-chart-bar" style="width:100%"></span><span class="post-chart-bar is-vanilla" style="width:7.14%"></span></span><span class="post-chart-values"><span>185.0 KB</span><span class="is-vanilla">13.2 KB</span></span></div></div>
<div><div class="post-chart-panel-title">Post JS (gzip)</div><div class="post-chart-row no-label"><span class="post-chart-bars"><span class="post-chart-bar" style="width:100%"></span><span class="post-chart-bar is-vanilla" style="width:4.59%"></span></span><span class="post-chart-values"><span>182.9 KB</span><span class="is-vanilla">8.4 KB</span></span></div></div>
</div>
<p class="post-chart-note">Each metric has its own unit, so each gets its own chart. Every chart is scaled to the Next value.</p>
</figure>

<details class="post-chart post-chart-table">
<summary>View as table</summary>

| Metric                          | Next     | Vanilla     |
| ------------------------------- | -------- | ----------- |
| Build time (cold, median of 5)  | 17.2s    | **4.9s**    |
| Installed packages              | 426      | **133**     |
| `node_modules/.pnpm` size       | 708.4 MB | **62.6 MB** |
| Total output size               | 19.6 MB  | **7.8 MB**  |
| Home JS (gzip)                  | 185.0 KB | **13.2 KB** |
| Post JS (gzip)                  | 182.9 KB | **8.4 KB**  |

</details>

### Build Time

Builds got about 3.5x faster. The first Next measurements swung widely, from
16.4 to 35.1 seconds. I couldn't pin down why; a second round settled at 17.0
to 18.2 seconds, and that's what I report.

### Output Size

Most of the output size difference is `.txt` files. For every page, Next also
emits an RSC payload used for client-side routing. That came to **8.5 MB**.
The vanilla version doesn't do client-side routing, so it doesn't need them.

### JS per Page

This is the biggest gap. Someone opening a single post downloads
**182.9 KB of JS (gzip) on Next and 8.4 KB on vanilla**, roughly 1/22. The
React runtime and hydration code are gone; only small modules for search,
theme and menu remain.

### Lighthouse

<figure class="post-chart not-prose">
<figcaption class="post-chart-title">Lighthouse scores (axis 70–100)</figcaption>
<div class="post-chart-legend"><span>Next</span><span class="is-vanilla">Vanilla</span></div>
<div class="post-chart-grid">
<div><div class="post-chart-panel-title">Performance</div><div class="post-chart-row"><span class="post-chart-label">Home</span><span class="post-chart-track"><span class="post-chart-dot" style="left:16.67%"></span><span class="post-chart-dot is-vanilla" style="left:33.33%"></span></span><span class="post-chart-values"><span>75</span><span class="is-vanilla">80</span></span></div><div class="post-chart-row"><span class="post-chart-label">Post</span><span class="post-chart-track"><span class="post-chart-dot" style="left:76.67%"></span><span class="post-chart-dot is-vanilla" style="left:73.33%"></span></span><span class="post-chart-values"><span>93</span><span class="is-vanilla">92</span></span></div><div class="post-chart-row"><span class="post-chart-label">List</span><span class="post-chart-track"><span class="post-chart-dot" style="left:20%"></span><span class="post-chart-dot is-vanilla" style="left:40%"></span></span><span class="post-chart-values"><span>76</span><span class="is-vanilla">82</span></span></div><div class="post-chart-row"><span></span><span class="post-chart-axis"><span style="left:0%">70</span><span style="left:50%">85</span><span style="left:100%">100</span></span><span></span></div></div>
<div><div class="post-chart-panel-title">Accessibility</div><div class="post-chart-row"><span class="post-chart-label">Home</span><span class="post-chart-track"><span class="post-chart-dot" style="left:73.33%"></span><span class="post-chart-dot is-vanilla" style="left:70%"></span></span><span class="post-chart-values"><span>92</span><span class="is-vanilla">91</span></span></div><div class="post-chart-row"><span class="post-chart-label">Post</span><span class="post-chart-track"><span class="post-chart-dot" style="left:86.67%"></span><span class="post-chart-dot is-vanilla" style="left:86.67%"></span></span><span class="post-chart-values"><span>96</span><span class="is-vanilla">96</span></span></div><div class="post-chart-row"><span class="post-chart-label">List</span><span class="post-chart-track"><span class="post-chart-dot" style="left:86.67%"></span><span class="post-chart-dot is-vanilla" style="left:83.33%"></span></span><span class="post-chart-values"><span>96</span><span class="is-vanilla">95</span></span></div><div class="post-chart-row"><span></span><span class="post-chart-axis"><span style="left:0%">70</span><span style="left:50%">85</span><span style="left:100%">100</span></span><span></span></div></div>
<div><div class="post-chart-panel-title">Best Practices</div><div class="post-chart-row"><span class="post-chart-label">Home</span><span class="post-chart-track"><span class="post-chart-dot" style="left:86.67%"></span><span class="post-chart-dot is-vanilla" style="left:100%"></span></span><span class="post-chart-values"><span>96</span><span class="is-vanilla">100</span></span></div><div class="post-chart-row"><span class="post-chart-label">Post</span><span class="post-chart-track"><span class="post-chart-dot" style="left:86.67%"></span><span class="post-chart-dot is-vanilla" style="left:100%"></span></span><span class="post-chart-values"><span>96</span><span class="is-vanilla">100</span></span></div><div class="post-chart-row"><span class="post-chart-label">List</span><span class="post-chart-track"><span class="post-chart-dot" style="left:86.67%"></span><span class="post-chart-dot is-vanilla" style="left:100%"></span></span><span class="post-chart-values"><span>96</span><span class="is-vanilla">100</span></span></div><div class="post-chart-row"><span></span><span class="post-chart-axis"><span style="left:0%">70</span><span style="left:50%">85</span><span style="left:100%">100</span></span><span></span></div></div>
<div><div class="post-chart-panel-title">SEO</div><div class="post-chart-row"><span class="post-chart-label">Home</span><span class="post-chart-track"><span class="post-chart-dot" style="left:100%"></span><span class="post-chart-dot is-vanilla" style="left:100%"></span></span><span class="post-chart-values"><span>100</span><span class="is-vanilla">100</span></span></div><div class="post-chart-row"><span class="post-chart-label">Post</span><span class="post-chart-track"><span class="post-chart-dot" style="left:100%"></span><span class="post-chart-dot is-vanilla" style="left:100%"></span></span><span class="post-chart-values"><span>100</span><span class="is-vanilla">100</span></span></div><div class="post-chart-row"><span class="post-chart-label">List</span><span class="post-chart-track"><span class="post-chart-dot" style="left:100%"></span><span class="post-chart-dot is-vanilla" style="left:100%"></span></span><span class="post-chart-values"><span>100</span><span class="is-vanilla">100</span></span></div><div class="post-chart-row"><span></span><span class="post-chart-axis"><span style="left:0%">70</span><span style="left:50%">85</span><span style="left:100%">100</span></span><span></span></div></div>
</div>
</figure>

<details class="post-chart post-chart-table">
<summary>View as table</summary>

| Page | Next               | Vanilla             |
| ---- | ------------------ | ------------------- |
| Home | 75 / 92 / 96 / 100 | 80 / 91 / 100 / 100 |
| Post | 93 / 96 / 96 / 100 | 92 / 96 / 100 / 100 |
| List | 76 / 96 / 96 / 100 | 82 / 95 / 100 / 100 |

</details>

(Performance / Accessibility / Best Practices / SEO, local server + headless Chrome, single run)

With that much less JS, I expected a big jump in performance scores. The gap
was smaller than I thought. The post page even scored 1 point lower. With a
single run, performance scores vary from run to run, so I don't draw big
conclusions here. The one thing worth noting is Best Practices rising from 96
to 100.

## 6. Did the Code Shrink?

This one surprised me. **The line count is about the same.**

<figure class="post-chart not-prose">
<figcaption class="post-chart-title">Lines of code by area</figcaption>
<div class="post-chart-legend"><span>Next</span><span class="is-vanilla">Vanilla</span></div>
<div class="post-chart-row"><span class="post-chart-label">Post pipeline & shared logic</span><span class="post-chart-bars"><span class="post-chart-bar" style="width:62.7%"></span><span class="post-chart-bar is-vanilla" style="width:63.61%"></span></span><span class="post-chart-values"><span>1239</span><span class="is-vanilla">1257</span></span></div>
<div class="post-chart-row"><span class="post-chart-label">Components</span><span class="post-chart-bars"><span class="post-chart-bar" style="width:100%"></span><span class="post-chart-bar is-vanilla" style="width:61.69%"></span></span><span class="post-chart-values"><span>1976</span><span class="is-vanilla">1219</span></span></div>
<div class="post-chart-row"><span class="post-chart-label">Routes, pages & metadata</span><span class="post-chart-bars"><span class="post-chart-bar" style="width:26.32%"></span><span class="post-chart-bar is-vanilla" style="width:27.48%"></span></span><span class="post-chart-values"><span>520</span><span class="is-vanilla">543</span></span></div>
<div class="post-chart-row"><span class="post-chart-label">Client behavior</span><span class="post-chart-bars"><span class="post-chart-bar" style="width:0%"></span><span class="post-chart-bar is-vanilla" style="width:17%"></span></span><span class="post-chart-values"><span>0</span><span class="is-vanilla">336</span></span></div>
<div class="post-chart-row"><span class="post-chart-label">Framework replacement</span><span class="post-chart-bars"><span class="post-chart-bar" style="width:0%"></span><span class="post-chart-bar is-vanilla" style="width:24.7%"></span></span><span class="post-chart-values"><span>0</span><span class="is-vanilla">488</span></span></div>
<div class="post-chart-row"><span class="post-chart-label">Styles & config</span><span class="post-chart-bars"><span class="post-chart-bar" style="width:39.07%"></span><span class="post-chart-bar is-vanilla" style="width:38.71%"></span></span><span class="post-chart-values"><span>772</span><span class="is-vanilla">765</span></span></div>
<div class="post-chart-row"><span class="post-chart-label">Scripts</span><span class="post-chart-bars"><span class="post-chart-bar" style="width:7.03%"></span><span class="post-chart-bar is-vanilla" style="width:13.06%"></span></span><span class="post-chart-values"><span>139</span><span class="is-vanilla">258</span></span></div>
<p class="post-chart-note">Total: Next 4,646 lines, vanilla 4,866 lines</p>
</figure>

<details class="post-chart post-chart-table">
<summary>View as table</summary>

| Area                                    | Next     | Vanilla  |
| --------------------------------------- | -------- | -------- |
| Post pipeline & shared logic            | 1239     | 1257     |
| Components                              | 1976     | 1219     |
| Routes, pages & metadata                | 520      | 543      |
| Client behavior                         | 0        | 336      |
| Framework replacement (built by hand)   | 0        | 488      |
| Styles & config                         | 772      | 765      |
| Scripts                                 | 139      | 258      |
| **Total**                               | **4646** | **4866** |

</details>

(Blank lines and tests excluded. On the Next side, I left out admin,
analytics and thumbnail generation, which the vanilla version didn't build.)

Components shrank by about 750 lines, because the code for `useState`,
`useEffect` and `"use client"` boundaries disappeared. But that much moved
elsewhere: **488 lines of framework replacement** (the JSX runtime, build and
dev server) and **336 lines of client modules** pulled out of components.

Dropping the framework doesn't drop the work. **The framework's work just moves
into my code.** The difference is that I can read all of that code, and there's
only as much as this blog needs.

## 7. What I Gave Up

It isn't free.

- **No client-side routing.** Every link click reloads the full page. There's
  no `<Link>` prefetching either.
- **No hashed static files.** `/styles.css` and `/js/*` get revalidated on
  repeat visits. Next's `/_next/static` files are hashed and cached forever.
- **Thin dev tooling.** No HMR; saving reloads the whole page. The error
  overlay only shows build errors, and type errors show up only in the
  terminal.
- **The JSX runtime needs ongoing care.** Every new attribute name has to be
  added to the table.

## Summary

- Across 98 URLs built from the same posts, the body, meta, JSON-LD, sitemap
  and robots came out identical.
- Builds got 3.5x faster, installed dependencies shrank to 1/11, and post page
  JS dropped to about 1/22.
- The amount of code is about the same. Components got lighter by roughly as
  much as I had to write to replace the framework.
- What I lost: client-side routing and Next's developer tooling.

**For a static blog with a few dozen posts, static HTML and a few small JS modules were enough.**
For pages whose main job is to be read, I'm not convinced they need about
183 KB (gzip) of client JavaScript, React and the Next.js runtime included.

It's a different story for apps where users move between pages a lot, or that
need server rendering, authentication or APIs. There, much more would have to
be built by hand.

Frameworks are the product of many developers spending years on productivity,
security and optimization. I'm curious how that changes in the age of AI.

## References

- [TSConfig: jsxImportSource](https://www.typescriptlang.org/tsconfig/#jsxImportSource) — the option that sets which module's functions JSX compiles to
- [Node.js: Subpath imports](https://nodejs.org/api/packages.html#subpath-imports) — mapping `#` paths to files with `imports` in package.json
- [Next.js: Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) — the RSC payload and Client Component hydration
- [Next.js: Static Exports](https://nextjs.org/docs/app/guides/static-exports) — building a static site with `output: "export"`
- [Superpowers](https://github.com/obra/superpowers) — a Claude Code plugin for the design, plan, subagent implementation and review workflow
