# Liyuan Circle · Architecture

> Version: v0.3 (v2 engineering base) | Maintainer: Gao Longqing (A)
> Applies to: all pages and scripts in the `campus-life` repository. This document describes the engineering structure, layers, the five vertical modules, the IndexedDB storage adapter, boundary rules and how they map to the team division.

---

## 1. Overall Architecture

The project uses **HTML5 + CSS3 + vanilla JavaScript (ES Modules) + Vite** and remains a pure front-end application: **no back-end service, no external database and no UI framework such as React or Vue**. Vite only provides the local development server, ES Module resolution and the production build; all business rules run in the browser, and data is persisted in the browser's IndexedDB (falling back to localStorage when unavailable).

There is only one dependency direction:

```
Page entry (the single <script type="module" src="/src/modules/<module>/...page.js"> in each HTML file)
        │
        ▼
Vertical modules (src/modules/feed | auth | post | social | discover-admin)
        │  each module ships data.js (data interfaces) + page.js (page logic) + private CSS; auth also has rules.js and password.js
        ▼
Shared layer (src/core/* data-layer assembly, src/components/* shared UI, src/styles/* global styles)
        │
        ├── IndexedDB (src/core/storage.js: database campus-life / object store kv / key sy_db_v1)
        │        └─ falls back to the same key in localStorage when unavailable
        └── Seed data (src/core/seed.js → createSeed(now))
```

- Page HTML files no longer load a stack of global scripts in order; each keeps **a single ES Module entry**.
- The data layer assembles the data interfaces of the five modules into the single public object `store` through `src/core/index.js` (also exposed as `window.SY.store` for debugging). It exposes 48 interfaces in total (42 business + 6 base) with fixed names, parameters and return values.
- Shared UI is split by responsibility into `icons.js`, `format.js`, `routing.js`, `theme.js`, `overlay.js`, `post-card.js`, `image.js` and `shell.js`; pages import only the named exports they actually use. Login redirects are handled uniformly by the pure functions `sanitizeNext / currentNext / loginHref` in `routing.js`; there is no aggregate compatibility entry and no `window.SY.ui`.

---

## 2. Directory Responsibilities

| Path | Responsibility | Maintainer |
|---|---|---|
| `*.html` (10 pages) | Page structure, fixed shell containers, the single module entry script and stylesheet references | Owner of the module |
| `package.json`, `vite.config.js`, `eslint.config.js` | npm scripts, multi-page build, lint configuration | A |
| `public/assets/` | Logo, avatars, seed images (copied verbatim to `dist/assets/` at build time) | A |
| `src/styles/tokens.css` | Design tokens (colour / radius / shadow / breakpoint variables) | A |
| `src/styles/base.css` | Reset, typography, accessibility utilities | A |
| `src/styles/shell.css` | Shared shell and component styles (`cl-*`) | A |
| `src/core/storage.js` | IndexedDB adapter, localStorage fallback adapter, safe Web Storage wrapper | A |
| `src/core/store-core.js` | Constants, event bus, visibility rules, session, transactions and the mutate/ready core | A |
| `src/core/seed.js` | Seed data factory `createSeed(now)` (8 users / 18 posts / 19 follows) | A |
| `src/core/index.js` | Assembles the domain interfaces into `store` and exports `store` | A |
| `src/components/` | Shared UI: shell, icons, formatting, routing, theme, overlays, cards and image compression, split by responsibility | A |
| `src/modules/feed/` | Home feed `page.js`, check-in card `checkin.js`, seen cursor `seen.js`, `feed.css` | A |
| `src/modules/auth/` | User system `page.js`, data `data.js`, format validation `rules.js`, password hashing `password.js`, `auth.css` | B |
| `src/modules/post/` | Publish page `publish-page.js`, detail page `detail-page.js`, data `data.js`, pure queries `query.js`, styles | C |
| `src/modules/social/` | Profile / user profile `page.js`, data `data.js`, `profile.css` | D |
| `src/modules/discover-admin/` | Discover page `discover-page.js`, admin console `admin-page.js`, data `data.js` (with discover-data/checkin-data/admin-data), styles | E |
| `scripts/check.mjs` | Static checks for page shell, assets, module boundaries and absolute paths (shared by local runs and CI) | A |
| `tests/*.test.mjs` | Unit tests for pure functions, data-layer contracts and low-level fault injection (Node test + fake-indexeddb) | A |
| `tests/browser/`, `playwright.config.js` | Integration tests on real Vite pages: Chromium DOM/focus, IndexedDB, Web Storage and BroadcastChannel (Playwright) | A |
| `docs/`, `.github/` | Documentation, PR template, CODEOWNERS, CI and Pages workflows | A |

The page template is `docs/page-template.html`.

---

## 3. Vertical Modules and Data Interface Ownership

Each member owns the whole directory of their module (data logic + page logic + styles); changes never cross into another member's directory:

| Module directory | Owner | Data interface files | Interfaces exposed on `store` |
|---|---|---|---|
| `src/modules/auth/` | B He Yudi | `data.js` (assisted by `rules.js` / `password.js`) | `register`, `login`, `logout`, `currentUser`, `updateProfile`, `changePassword`, `resetPasswordByStudentId`, `touchActive` |
| `src/modules/post/` | C Zeng Ziyu | `data.js` (pure queries in `query.js`) | `listPosts`, `getPost`, `createPost`, `updatePost`, `deletePost`, `toggleLike`, `toggleFavorite`, `repost`, `addComment`, `deleteComment`, `saveDraft`, `getDraft`, `clearDraft` |
| `src/modules/social/` | D Deng Wenrui | `data.js` | `getUser`, `follow`, `unfollow`, `isFollowing`, `getFollowStats`, `getFollowers`, `getFollowing`, `getRecommendedUsers`, `touchVisit`, `visitUser` |
| `src/modules/discover-admin/` | E Zhang Yi | `discover-data.js` + `checkin-data.js` + `admin-data.js` (explicitly re-exported by `data.js`) | `search`, `getHotTopics`, `checkin`, `getCheckin`, `adminStats`, `takeDownPost`, `restorePost`, `listUsers`, `banUser`, `unbanUser`, `resetUserProfile` |
| `src/modules/feed/` | A Gao Longqing | No domain interfaces of its own (calls `store.listPosts/getHotTopics/getRecommendedUsers/checkin`, etc.) | Home feed, check-in card, seen cursor `seen.js` |
| `src/core/` + `src/components/` + `src/styles/` | A Gao Longqing | `store-core.js` / `storage.js` / `seed.js` / `words.js` / `index.js` / `components/*` | Base infrastructure: `KEYS`, `on`, `off`, `ready`, `storageMode`, `resetDemo`; named exports of shared UI |

> `store-core.js` owns the base rules shared across modules (follow-relationship checks, visibility `canViewPostIn`, hot score `hotScore`, data enrichment `enrichPost/enrichComment`, etc.), while the domain data files only implement CRUD for their own domain; the two cooperate through `import { core } from '../../core/store-core.js'`. Inside the auth module, `rules.js` centralises student ID / password / nickname format validation and `password.js` provides SHA-256 and salted hashing; both are shared by `auth/page.js` and `auth/data.js`.

### 3.1 ES Module Dependencies

```
HTML → src/modules/<module>/page.js
          ├── import { store } from '../../core/index.js'
          ├── import { mountShell } from '../../components/shell.js' (other components imported by name as needed)
          ├── auth/page.js additionally imports rules.js (student ID / password / nickname format validation)
          └── only discover-admin/discover-data.js calls listPostsIn from post/query.js across modules (search reuses the post query on the same db snapshot)
src/core/index.js
          ├── store-core.js ← seed.js + storage.js
          ├── auth/data.js ← rules.js + password.js
          ├── post/data.js ← query.js
          ├── social/data.js
          └── discover-admin/data.js ← discover-data.js + checkin-data.js + admin-data.js
src/components/shell.js + overlay.js + post-card.js → import { store } from '../core/index.js'
src/components/theme.js → overlay.js; shell.js → theme.js / overlay.js / post-card.js (no circular dependencies)
```

`admin-data.js` reuses `cleanCheckinDates / dayKey` from `checkin-data.js`; `discover-admin/data.js` explicitly exports `search / getHotTopics` from `discover-data.js` and `checkin / getCheckin` from `checkin-data.js`, so internal helpers such as the calendar and `calcCheckinStats` are never assembled onto `store`. `post/query.js` provides the pure query `listPostsIn(db, opts)`; the public `listPosts(opts)` in `post/data.js` first reuses the query-parameter validation, then calls `prepareRead()` and delegates to it; `search` also calls `prepareRead()` once and reuses the same db. Keeping `query.js` separate prevents `...postApi` in `core/index.js` from leaking internal query helpers onto the public `store`.

### 3.2 Initialisation Order (Important)

Because the data layer now uses IndexedDB, reading the database is **asynchronous**. Every page entry must `await store.ready()` at the start of `init()` before calling `mountShell(...)` or any other data interface:

```js
import { store } from '../../core/index.js';
import { mountShell } from '../../components/shell.js';

async function init() {
  await store.ready();          // initialise / read IndexedDB, writing seed data or falling back to localStorage if needed
  const shell = mountShell({ active: 'xxx' });
  if (!shell.canAccess) return; // stop business initialisation when a guard blocks access or the role is not allowed
  // ...business logic
}
```

`store.ready()` can be called repeatedly (it reuses the same internal init promise). It resolves to `undefined` (`Promise<void>`) on success and rejects on failure; once initialised it resolves immediately, and it never hands the internal database object to the caller.

`mountShell({ active, access? })` returns `{ user, canAccess }`. When `access` is omitted it is derived from `document.body.dataset.page`: `login / register / forgot` are `guest`, `publish / profile` are `authenticated`, `admin` is `admin`, and everything else is `public`. When an ordinary student opens the admin console, the shell stays mounted and shows a no-permission empty state, so it also returns `canAccess: false`.

The shell synchroniser uses `store.currentUser()` as the single source of truth for identity. When the same account's summary changes, only the three navigation areas are redrawn and the search input is preserved, without calling `touchActive()`. When the identity or role changes, shared dialogs and dropdowns are closed first and the access policy is then applied. `profile` redirects or refreshes immediately under the new identity so that the previous account's private content does not linger; `publish` and public pages keep the draft text and show a notice when there is unsaved input, and redirect or refresh when there is none. For a "remember me" session shorter than 24 hours, an expiry re-check is scheduled; theme changes are synchronised through `storage` events.

---

## 4. Storage Layer: IndexedDB Adapter

Main data storage moved from `localStorage` to **IndexedDB** behind an adapter:

- `src/core/storage.js`
  - `createIndexedDbAdapter(opts)`: the default adapter. Opens database `campus-life` (version 1), object store `kv`, with the whole database object stored under key `sy_db_v1`; `load()` returns the object, `save(db)` resolves after the transaction's `oncomplete`, and `clear()` deletes the key.
  - `createLocalDbAdapter(opts)`: the fallback adapter, reading and writing `localStorage.sy_db_v1` (a JSON string).
  - `createStorageAdapter({ mode })`: `auto` (default) / `indexeddb` / `localStorage`.
  - Web Storage wrappers: `localGet/localSet/localRemove/localKeys`, `sessionGet/sessionSet/sessionRemove`.
- `src/core/store-core.js`
  - `initStore()`: tries IndexedDB first; when opening or reading fails it logs a warning and falls back to localStorage automatically; when the database is empty it first tries to migrate a legacy `localStorage.sy_db_v1` into IndexedDB, then writes the seed data.
  - `mutate(txFn, opts)`: runs the transaction on the latest snapshot inside the write queue and cross-page locks and commits through revision / CAS; every business write goes through `await mutate()`, nothing is committed on failure, and `change / storage-error` events are emitted according to `opts`.
  - `ready()`: returns `Promise<void>`, resolving to `undefined` on success and rejecting when initialisation fails; pages and tests uniformly `await store.ready()`. The internal database object is not exposed through `ready()` / `initStore()`, only used inside the data layer via `prepareRead / mutate / loadDb`.
  - `storageMode()`: returns the adapter actually in use (`'indexeddb'` / `'localStorage'`), for debugging and acceptance checks.
  - Password hashing (SHA-256 / random salt) lives in `src/modules/auth/password.js`, and student ID / password / nickname format validation lives in `src/modules/auth/rules.js`; both are internal to the auth module. `store-core.js` and the internal `core` no longer export these helpers.
- Small synchronous data kept in Web Storage:
  - `sy_session` ("remember me" for 7 days; `readSession()` checks `loginAt` and clears an expired session automatically / temporary session) — needed for synchronous session reads;
  - `sy_theme_preference` (the anti-FOUC inline script must read it synchronously before CSS loads);
  - `sy_draft_<uid>` (publish-page drafts, keeping the synchronous API `saveDraft/getDraft/clearDraft`);
  - `sy_seen_at` (home seen cursor, wrapped in `src/modules/feed/seen.js`).

> All keys share the `sy_` prefix. Pages and components must never access `localStorage` / `sessionStorage` / `indexedDB` directly.

---

## 5. Boundary Rules (Hard Constraints, Checked Automatically by `npm run check`)

1. **Business data only goes through `store.*`**: `store` is imported from `src/core/index.js`; pages must not read or write `localStorage` / `sessionStorage` / IndexedDB directly. `scripts/check.mjs` scans `src/`; only `src/core/storage.js` and `src/core/store-core.js` may use low-level storage APIs.
2. **UI only goes through named component exports**: shell mounting, card rendering, toasts, dialogs, confirm dialogs, image compression, themes and so on are imported by name from the matching module in `src/components/`; modules must not depend on the `window.SY` global (only `src/core/index.js` keeps the `window.SY.store` debugging bridge; components do not provide `window.SY.ui`).
3. **Shared layer is read-only**: `src/core/`, `src/components/`, `src/styles/`, `public/assets/`, the engineering configuration and CI are maintained by A. When another member needs a new shared capability or a change to a shared interface, they raise it in the group chat first, and A makes the change and updates `docs/data-contract.md`.
4. **Module autonomy**: the data interfaces, page logic and styles inside a module directory are maintained by its owner; cross-module cooperation is only allowed through `store.*`, named component exports or explicit module exports (currently only `discover-data.js` reusing `listPostsIn` from `post/query.js`).
5. **Ownership of new interfaces**: new business interfaces must be added to the data file of the matching module and assembled onto `store` by `src/core/index.js`; business logic must not be pushed back into `src/core/` or page scripts.
6. **Page-private conventions**: module CSS stays in its own `*.css` file and uses its own class prefix (`feed-` / `auth-` / `pub-` / `post-` / `prof-` / `disc-` / `admin-`), without redefining the shared `cl-*` components.
7. **HTML entry conventions**: every root HTML file must contain the complete shell ids (`cl-sidebar / cl-topbar / cl-main / cl-bottomnav / cl-overlays`), the global styles (`tokens.css / base.css / shell.css`), its own module CSS, and **exactly one** `<script type="module" src="/src/modules/...">`.
8. **Test layers**: `npm test` runs Node tests for pure functions, data contracts and low-level fault injection; `npm run test:browser` opens the real Vite pages through Playwright and verifies DOM, focus, real storage and cross-tab synchronisation in Chromium. Every browser test uses its own Browser Context; only for exact races may a real asynchronous interface be wrapped temporarily, and probes are destroyed with the context so nothing needs to be restored manually in `afterEach`. Before the first local run, execute `npx playwright install chromium`.
9. **CI gate**: PRs and pushes to main trigger `npm ci → npm run lint → npm run check → npm test → npx playwright install --with-deps chromium → npm run test:browser → npm run build`; the Pages workflow builds and deploys `dist/` on main.

---

## 6. Five-Member Division and Report Mapping

| Member | Module directory / pages | Suggested focus in the report |
|---|---|---|
| A Gao Longqing (team lead) | `src/core/`, `src/components/`, `src/styles/`, `src/modules/feed/`, engineering config, scripts and docs | Engineering (Vite / ESM / npm scripts / CI), layered architecture, IndexedDB adapter and fallback, event bus, visibility/permissions, home feed and responsive layout, collaboration rules |
| B He Yudi | `src/modules/auth/`, `login.html / register.html / forgot.html` | Student ID / password / nickname validation, salted password hashing, registration and login flow, 5-failure lockout, remember me, password recovery, profile and security |
| C Zeng Ziyu (core module) | `src/modules/post/`, `publish.html / post.html` | Multi-image / image-and-text publishing, image compression, drafts and editing, visibility scopes, topics, detail-page interactions (like / favorite / repost / comment), shared-layer API review and integration |
| D Deng Wenrui | `src/modules/social/`, `profile.html / user.html` | Own profile / other users' profiles, follow / unfollow / mutual follow, follower and following lists, recommended users, album wall |
| E Zhang Yi | `src/modules/discover-admin/`, `discover.html / admin.html` | Search and topic aggregation, check-in calendar, admin console statistics, post take-down / restore, resetting demo data |

---

## 7. Why No UI Framework, No Back End and No External Database

- **Course orientation**: the project brief requires an implementation "mainly with HTML5 + CSS3 + JS" and examines the design analysis and implementation details of HTML/CSS/JS. Keeping native DOM/CSS with modular ES Modules demonstrates engineering ability while staying aligned with the course's assessment focus.
- **No back end**: all data and business logic run in the browser; `src/core/` plus each module's `data.js` play the role of a "lightweight service layer" (validation, permissions, hashing, relationships, visibility). There is no server or deployment dependency, so the app runs on any static host.
- **No external database service**: the browser's IndexedDB handles persistence, so no database has to be installed. The `storage.js` adapter isolates the underlying storage; if a real back end is added later, only the adapter and data-layer implementation need replacing, while pages and interface contracts stay largely unchanged.
- **Vite/npm are engineering tools only**: they provide the dev server, ES Module resolution, multi-page bundling and the GitHub Pages build output; they introduce no runtime framework and hand no business logic to third-party packages.
