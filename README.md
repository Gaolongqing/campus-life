# Liyuan Circle · Campus Life Circle

> Course project for *Web-Based Programming* · Topic 1 "Campus Life and Friend-Making Platform" | 5-member team project
> **HTML5 + CSS3 + vanilla JavaScript (ES Modules) + Vite**, no back end and no database service; business data is persisted in the browser's `IndexedDB` (falling back to `localStorage` when unavailable).

![status](https://img.shields.io/badge/status-v1.1%20Final-1f7a5c)
![stack](https://img.shields.io/badge/stack-HTML5%20%2B%20CSS3%20%2B%20ES%20Module%20%2B%20Vite-e0483e)
![license](https://img.shields.io/badge/use-course--project-b87a14)

---

## 1. Project Overview

**Liyuan Circle** is a campus life sharing and friend-making platform for university students: users can register and log in, publish image-and-text posts with multiple images, join topics, like / favorite / repost / comment, follow classmates and browse the "Following" feed, and view post history and albums on their profile; administrators can manage users and posts.

- **Visual system**: follows the dual-theme design of the Software Engineering course project "Shiying" v3.0 (light theme Porcelain Sunlight / dark theme Obsidian Studio), with the `--cl-` token prefix and a native rewrite.
- **Engineering form**: an `npm + Vite + ES Module` multi-page project; `src/modules/` is split vertically by the five members' responsibilities, each owning their own data logic, page logic and styles.
- **Out of scope**: no real back end, no external database service, no audio/video upload (the topic only requires image-and-text posts; images can be uploaded locally or added by link).
- **Final version**: v1.1 (30 December 2026). All 30 checklist items F01–F30 (14 required, 13 optional, 3 supporting/recommended) are implemented and verified; the user interface, demo data, this README and every document under `docs/` are in English.

**Online preview (GitHub Pages)**: <https://gaolongqing.github.io/campus-life/> (automatically built and deployed by GitHub Actions whenever `main` updates)

---

## 2. Current Progress (final)

| Phase | Status | Notes |
|---|---|---|
| **P0 Skeleton v0.1** | ✅ Done (2026-12-16) | GitHub repository + shared layer + seed data + runnable home feed + empty page skeletons + docs + CI |
| **v2 Engineering Base** | ✅ Done (2026-12-17) | npm + Vite + ES Modules, 5 vertical module directories, IndexedDB storage adapter, unit tests, ESLint, Pages workflow |
| **P1 Core features v0.5** | ✅ Done (2026-12-27) | B User system, C Publishing & details, D Profile & social, E Discover & admin, A integration; all 14 required items demonstrable |
| **P2 Optional features & polish v1.0** | ✅ Done (2026-12-29) | All 13 optional items, English localisation of the UI and demo data (PR #40–#41), responsive and error-state walkthrough |
| **P3 Presentation & submission v1.1** | ✅ Done (2026-12-30) | Final integration regression, report and screenshot review, in-class presentation on 30 December afternoon, package submitted before the 31 December 23:59 deadline |

**Final verification** on the last `main` (merged through PR #41, commit `a9df7be`, 30 December 2026): `npm run lint` and `npm run check` pass, Node unit tests 42/42 pass, Playwright browser tests 76/76 pass (7 spec files), and `npm run build` succeeds. F01–F30 are all implemented; see the group report Appendix A and `docs/division-and-acceptance.md` for the per-item status and evidence.

What the codebase provides:

- **Engineering scripts**: `npm run dev` (local dev), `npm run build` (multi-page production build), `npm run preview` (preview the build), `npm run lint` (ESLint 9), `npm run check` (static checks for page structure / assets / boundaries), `npm test` (Node built-in test runner + `fake-indexeddb`), `npm run test:browser` (Playwright + real Chromium), `npm run verify` (one-shot full checks and build).
- **Vertical modules**: `src/modules/feed` (A), `auth` (B), `post` (C), `social` (D), `discover-admin` (E); each module contains its own data interfaces, page entry and styles.
- **Thin shared layer**: `src/core/` (storage adapter, event bus, base models and visibility rules, data-layer assembly), `src/modules/auth/rules.js` (student ID / password / nickname format validation), `src/modules/auth/password.js` (SHA-256 and salted hashing), `src/components/` (shared UI ES Modules split into shell, icons, format, routing, theme, overlay, post card and image compression), `src/styles/` (design tokens, base styles, shared shell styles).
- **IndexedDB data layer**: main database `campus-life` (object store `kv`, key `sy_db_v1`), keeping all 48 public `store` interfaces (42 business + 6 base) and their return values; automatically migrates from legacy `localStorage.sy_db_v1` on first open; falls back to `localStorage` when IndexedDB is unavailable.
- **Home feed**: All posts / Following tabs, Latest / Hottest sort, masonry cards with skeletons, `IntersectionObserver` infinite loading, guest welcome banner, NEW badges + latest-posts marquee, right rail (daily check-in card / Hot picks Top 5 / Hot topics / Suggested follows).
- **CI and Pages**: `.github/workflows/ci.yml` runs lint → check → Node unit tests → Chromium browser tests → build on PRs and pushes to main; `.github/workflows/pages.yml` builds and deploys `dist/` automatically.

---

## 3. Demo Accounts

All seed accounts share the password **`Campus@2027`**:

| Role | Student ID | Nickname | Notes |
|---|---|---|---|
| Administrator | `admin` | Administrator | Can enter `admin.html` and manage users and posts |
| Student (team lead demo account) | `2024150101` | Lin Xiaoman | Follows u02/u03/u04/u06; can see the friends-only post `p12` |
| Student | `2024150102` | Chen Yu | Mutual follow with u01; has a private post `p17` |
| Student | `2024150103` | Zhou Yuan | Mutual follow with u01 and u06; posts multi-image and text-only reading notes |
| Others | `2024150104`–`2024150107` | Xu Zhixia / Liang Yiming / Su He / Gu Bei | Same password |

> Passwords are stored in the local database as a "16-byte random salt + SHA-256 (`salt:password`)" hash (`src/modules/auth/password.js`); no plaintext password appears in the source or in storage.

---

## 4. Running Locally

Requires Node.js `^20.19.0 || >=22.12.0` (required by Vite 8; Node.js 22 LTS or newer recommended, verification runs used v24.22.3) and npm; check with `node -v` first.

```bash
npm install          # install Vite / ESLint / fake-indexeddb / Playwright
npx playwright install chromium  # install Chromium before running browser tests for the first time
npm run dev          # dev server, default http://localhost:5173/
npm test             # Node unit tests for pure functions, data layer and fault injection
npm run test:browser # starts Vite automatically and runs integration tests in a real Chromium
npm run build        # production build to dist/ (base is /campus-life/)
npm run preview      # preview the build, default http://localhost:4173/campus-life/
npm run verify       # lint + check + Node unit tests + browser tests + build
```

Browser tests use Playwright to open the real Vite pages on a dedicated test port `127.0.0.1:5174`; every test uses its own browser context and covers the real DOM, IndexedDB, Web Storage, BroadcastChannel and focus interactions. Node unit tests continue to cover pure functions, data contracts, and low-level faults that need deterministic injection such as slow IndexedDB, quota failures and delayed password digest.

> The project uses ES Modules and Vite, so **you cannot open the HTML files directly via `file://`**; access them through `npm run dev` or `npm run preview`.

**Reset demo data**: log in as administrator and click "Reset demo data" on `admin.html`, or run `SY.store.resetDemo()` in the browser console, or clear the site data and refresh (the seed data is written again).

---

## 5. Directory Structure

```text
campus-life/
├── package.json                # npm scripts: dev / build / preview / lint / check / test / test:browser / verify
├── vite.config.js              # Vite multi-page entries + base (dev /, build and preview /campus-life/)
├── playwright.config.js        # Vite + Chromium integration tests pinned to 127.0.0.1:5174
├── eslint.config.js            # ESLint 9 flat config
├── index.html                  # Home feed (A Gao Longqing)
├── login.html / register.html / forgot.html   # User system (B He Yudi)
├── publish.html / post.html    # Post publishing and details (C Zeng Ziyu · core module)
├── profile.html / user.html    # Profile and user profile pages (D Deng Wenrui)
├── discover.html / admin.html  # Discover page and admin console (E Zhang Yi)
├── public/
│   └── assets/                 # Logo, avatars, seed images (copied to dist/assets/ at build time)
├── src/
│   ├── styles/                 # Global foundation: tokens.css / base.css / shell.css
│   ├── core/                   # Shared data layer
│   │   ├── storage.js          # IndexedDB adapter + localStorage fallback + Web Storage wrapper
│   │   ├── store-core.js       # Constants, event bus, visibility, session, transactions and persistence core
│   │   ├── seed.js             # Seed data factory createSeed(now)
│   │   ├── words.js            # Shared tag / topic splitting and normalisation
│   │   └── index.js            # Assembles the 5 modules' data interfaces into store
│   ├── components/             # Shared UI: icons / format / routing / theme / overlay / post-card / image / shell
│   └── modules/                # Vertically split by the five members' responsibilities: data + page + styles
│       ├── feed/               # A: page.js / checkin.js / seen.js / feed.css
│       ├── auth/               # B: page.js / data.js / rules.js / password.js / auth.css
│       ├── post/               # C: publish-page.js / detail-page.js / data.js / query.js / publish.css / post.css
│       ├── social/             # D: page.js / data.js / profile.css
│       └── discover-admin/     # E: discover-page.js / admin-page.js / data.js / discover-data.js / checkin-data.js / admin-data.js / discover.css / admin.css
├── scripts/check.mjs           # Static structure and boundary checks shared by local and CI runs
├── tests/
│   ├── *.test.mjs              # Node unit tests for pure functions, data layer and low-level fault injection
│   └── browser/                # Playwright tests for real pages, cross-tab sessions and registration interactions
├── docs/
│   ├── architecture.md         # Layers, directory responsibilities, vertical modules, boundary rules and ownership
│   ├── data-contract.md        # Data model + store interface reference (read this first when coding)
│   ├── design-spec.md          # Tokens / layout / components / naming conventions
│   ├── division-and-acceptance.md  # 5-member division, F01–F30 acceptance matrix, collaboration flow, report requirements
│   ├── project-plan.md         # Project plan (historical planning document, v0.7; schedule revised to the actual course timeline)
│   ├── contributing.md         # Branch and PR rules (aligned with the SE project "Shiying")
│   └── page-template.html      # New page template
└── .github/
    ├── pull_request_template.md
    ├── CODEOWNERS              # Assigns owners by module directory
    └── workflows/
        ├── ci.yml              # lint + check + Node unit tests + Chromium browser tests + build
        └── pages.yml           # Build and deploy to GitHub Pages
```

---

## 6. Quick Start for Contributors

1. **Read three documents first**: `docs/data-contract.md` → `docs/architecture.md` → `docs/design-spec.md` (then check `docs/division-and-acceptance.md` to find your module and F numbers).
2. **Clone, switch branch and install dependencies**:

   ```bash
   git clone https://github.com/Gaolongqing/campus-life.git
   cd campus-life
   git checkout -b feat/auth   # use your branch: feat/feed / feat/publish / feat/social / feat/discover-admin
   npm install
   npm run dev
   ```

3. **Only change your own module directory**:
   - B changes `src/modules/auth/` and `login.html / register.html / forgot.html`;
   - C changes `src/modules/post/` and `publish.html / post.html`;
   - D changes `src/modules/social/` and `profile.html / user.html`;
   - E changes `src/modules/discover-admin/` and `discover.html / admin.html`;
   - A owns `src/core/`, `src/components/`, `src/styles/`, `src/modules/feed/`, engineering config and docs.
4. **Page entry convention**: keep only one `<script type="module" src="/src/modules/your-module/page.js">` in the HTML; the entry script first does `import { store } from '../../core/index.js'` and imports named functions from `src/components/` as needed (for example `import { mountShell } from '../../components/shell.js'`), then in `init()` calls `mountShell({ active: 'xxx' })` after `await store.ready()`. Business data only goes through `store.*`, and UI capabilities only through named module exports; do not read or write `localStorage` / `IndexedDB` directly.
5. **Commits and PRs**: follow `feat(scope): short description` (e.g. `feat(auth): remember me on the login page`); push and open a PR to `main` on GitHub, filling in "Changes / Self-test results / Interfaces and config" per the template; run `npm run verify` locally first, and merge yourself once CI passes with no conflicts (0 required approvals; invite reviewers as needed; see `docs/contributing.md`); weekly merge window and stand-up integration every Sunday at 21:00.
6. **Screenshots**: check every screenshot before it goes into the report — the content is correct, the account identity is right, the data matches the text, and there are no private data, console errors or incomplete crops.

---

## 7. Document Index

| Document | Contents |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Overall layers, directory responsibilities, 5 vertical modules, IndexedDB adapter, boundary rules and technology choices |
| [docs/contributing.md](docs/contributing.md) | Branch and Pull Request rules (aligned with "Shiying": 0 required approvals, authors merge after self-test passes) |
| [docs/data-contract.md](docs/data-contract.md) | IndexedDB / Web Storage keys, data model, all `store` interface signatures and return values, visibility rules, seed data, security and coding conventions |
| [docs/design-spec.md](docs/design-spec.md) | Dual-theme token tables, responsive breakpoints, shared components and usage, naming conventions, visual notes per module |
| [docs/division-and-acceptance.md](docs/division-and-acceptance.md) | Task lists and screenshot lists for the 5 members, final F01–F30 acceptance matrix, schedule, collaboration flow, report format |
| [docs/project-plan.md](docs/project-plan.md) | Project plan (historical planning document, v0.7): topic analysis, pages and permissions, F01–F30, 5-member division, schedule, report and presentation guidelines |
| [docs/page-template.html](docs/page-template.html) | New page template (already adapted to the Vite / ES Module layout) |

---

## 8. Team Members and Division of Work

| Code | Name | Student ID | Module | Directory | Branch |
|---|---|---|---|---|---|
| A | Gao Longqing (team lead) | 2024150179 | Shared framework + home feed | `src/core/`, `src/components/`, `src/styles/`, `src/modules/feed/` | `feat/feed` |
| B | He Yudi | 2024150081 | User system (register / login / password recovery) | `src/modules/auth/` | `feat/auth` |
| C | Zeng Ziyu | 2024150078 | Post publishing and details (core module) | `src/modules/post/` | `feat/publish` |
| D | Deng Wenrui | 2024150054 | Profiles and social relationships | `src/modules/social/` | `feat/social` |
| E | Zhang Yi | 2024150149 | Discover page and admin console | `src/modules/discover-admin/` | `feat/discover-admin` |

> For demonstration and learning purposes only, as the course project of *Web-Based Programming*.
