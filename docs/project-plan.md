# Web-Based Programming · Final Project Plan (v0.7 · PR rules aligned with the Software Engineering project "Shiying")

> Historical planning document, kept for the process record. The plan was drafted on 2026-12-16 and updated through the project; on 2026-12-30 its schedule was revised to the actual course timeline (classroom presentation on 30 December 2026 afternoon, online submission deadline 31 December 2026, 23:59) and the document was translated to English. The final implemented status is recorded in `README.md` and `docs/division-and-acceptance.md`.

> Note on the v2 engineering base (2026-12-17): the project has migrated to Vite + ES Modules + IndexedDB; old paths in this document have been replaced with the new layout. See `README.md` and `docs/architecture.md` for run and check commands.

> Group: Gao Longqing (team lead, 2024150179), He Yudi (2024150081), Zeng Ziyu (2024150078), Deng Wenrui (2024150054), Zhang Yi (2024150149) | Topic: Topic 1 "Campus Life and Friend-Making Platform" | Drafted: 2026-12-16 | Schedule revised: 2026-12-30

## 0. One-Page Overview

| Item | Conclusion |
| --- | --- |
| Topic | Topic 1: Campus life and friend-making platform (a simulated on-campus social platform) |
| Product name | Liyuan Circle |
| Technology | Native HTML5 + CSS3 + ES6+ (ES Modules) + Vite engineering; IndexedDB local persistence (localStorage fallback); no UI framework, no back end |
| Visual direction | The same dual-theme design tokens (Porcelain Sunlight / Obsidian Studio) and usable UI conventions as the Software Engineering project "Shiying", with the prefix changed to `--cl-`; the layout becomes "feed + right rail + relationship graph" |
| Scope | All 4 required modules + **all optional highlights** (F04, F05, F16–F19, F23–F25, F27–F30); no audio/video, no real back end |
| Collaboration | GitHub repository `campus-life` (Gao Longqing's account, public) + 5 module branches + PR merges + weekly tags; GitHub Pages enabled for the online demo |
| Members | Gao Longqing (team lead, A, 2024150179), He Yudi (B, 2024150081), Zeng Ziyu (C, 2024150078), Deng Wenrui (D, 2024150054), Zhang Yi (E, 2024150149) |
| Submission | Classroom presentation on 30 December 2026 (afternoon); online submission closes 31 December 2026, 23:59; one consolidated report with a 6–8 page part per member |

---

## 1. Topic and Boundaries

**Why Topic 1**: it can be closed with pure HTML5 + CSS3 + JS; the 4 required modules have clear boundaries and map one-to-one onto the five members; a social product shows visual results most easily (card feed, nine-grid, like animations), so visual (5), interaction (10) and innovation (5) points are easy to earn; the main demo flow fits in 3 minutes. Topic 2 needs prior approval from the instructor and requires learning Solidity; Topic 3 is about 2–3 times the workload of Topic 1 and is not recommended.

### In scope / out of scope

| In scope | Out of scope (explicitly cut) |
| --- | --- |
| All features of the 4 required modules | Video and audio upload/playback (not mentioned in Topic 1; browser local storage could not hold it anyway) |
| 1–9 images (both upload and link sources) | Real back end, database, server-side authentication |
| Topic tags, visibility scopes, edit/withdraw, emoji/image comments | Front-end frameworks such as Vue / React (the brief requires "mainly HTML5 + CSS3 + JS"; Vite is used only for dev and build) |
| Three-state dark mode, hot recommendations, new-content motion | WeChat mini program / app multi-platform |
| Site-wide search, topic plaza, check-in, interest recommendations | Real direct messaging (UI only) |
| Favourites, reposts, direct messages (UI only) | Payments, points and other unrelated content |
| Administrator: ban/unban, reset profile, take down posts, data overview | |

**Presentation Q&A notes**
- If asked "where is the back end": the data layer is encapsulated by domain in `src/core/` and `src/modules/*/data.js`; persistence is currently simulated with the browser's IndexedDB (through the `storage.js` adapter, falling back to localStorage), all business interfaces are `async`, and pages only depend on the public `store.*` interfaces, so a real API can be swapped in later without touching the pages.
- If asked "where is the video": the required publishing format is image-and-text posts, and both image sources (upload and link) are implemented; audio and video are a direction for future extension.

---

## 2. Technical Approach

### 2.1 Technical Points

- **Vite + ES Module engineering**: each HTML file keeps only one `<script type="module" src="/src/modules/<module>/...">` entry; `src/core/index.js` assembles `store`, and `src/components/` exports UI helpers by responsibility; `npm run dev/build/preview` unify dev and build, while `npm run lint/check/test` form the quality gate.
- **Storage**: main data lives in the IndexedDB database `campus-life` (object store `kv`, key `sy_db_v1`), falling back to the same key in `localStorage` when unavailable; session `sy_session`, theme `sy_theme_preference`, drafts `sy_draft_<uid>` and the home seen cursor `sy_seen_at` still use Web Storage, all with the `sy_` prefix.
- **Images**:
  - Upload: `<input type="file" accept="image/*" multiple>` → FileReader → canvas compression (longest side 1080px, JPEG 0.78) → dataURL stored in the database (about 80–150KB each).
  - Link: the URL is stored directly; a failed `<img>` load falls back to the placeholder image.
  - Seed images live in `public/assets/seed/`; only relative paths are stored, so they do not consume the 5MB quota.
- **Security**: a 16-byte random salt per user + `crypto.subtle.digest('SHA-256')` for the stored hash (with a built-in fallback hash when unavailable); 5 consecutive login failures lock the account for 5 minutes; all user input is rendered through `textContent` or the unified `esc()` to prevent XSS.
- **Responsiveness**: acceptance breakpoints 1920 / 1440 / 1366 / 1365 / 1200 / 1199 / 1024 / 1023 / 900 / 899 / 768 / 767 / 390 (plus ultra-wide and browser zoom); on desktop the shell fills the viewport up to 1920px and keeps the `--cl-app-max: 1920px` design width centred above 1920px (wide screens or zoomed out), with the sidebar aligned to the shell's left edge and the whole page shrinking proportionally instead of stretching images; a fixed icon rail on the left (76px by default, expanding to a 232px overlay on hover/focus) and a full-width frosted-glass top bar; the home page's "middle feed column + right hot rail" scroll independently, with the rail at `clamp(280px, 19vw, 360px)`; zooming in further compresses the left and right rails at the 1365 / 1199 / 1023 breakpoints (sidebar 68/60/56px, rail 260/230/210px) to give space to the middle column; ≤899px hides the right rail, ≤767px switches to a 56px top bar + 4-entry bottom navigation and restores normal page scrolling. Other pages have a 1280px maximum content width.
- **Browsers**: latest Chrome / Edge / Firefox; no experimental APIs.

### 2.2 Directory Structure

```
campus-life/
├── package.json          npm scripts: dev / build / preview / lint / check / test / test:browser / verify
├── vite.config.js        Vite multi-page entries + base
├── playwright.config.js  Vite + Chromium integration tests pinned to 127.0.0.1:5174
├── eslint.config.js      ESLint 9 flat config
├── index.html            Home feed (Gao Longqing)
├── login.html            Login (He Yudi)
├── register.html         Registration (He Yudi)
├── forgot.html           Forgot password (He Yudi)
├── publish.html          Publish / edit post (Zeng Ziyu · core module)
├── post.html             Post detail (Zeng Ziyu · core module)
├── profile.html          My profile (Deng Wenrui)
├── user.html             Other users' profile (Deng Wenrui)
├── discover.html         Discover / search / topic plaza (Zhang Yi)
├── admin.html            Admin console (Zhang Yi)
├── public/
│   └── assets/
│       ├── logo.svg      Brand mark (Gao Longqing)
│       ├── avatars/      Seed avatars (Gao Longqing)
│       └── seed/         Seed images (Gao Longqing)
├── src/
│   ├── styles/           tokens.css / base.css / shell.css (Gao Longqing)
│   ├── core/             Shared data layer: storage.js / store-core.js / seed.js / words.js / index.js (Gao Longqing)
│   ├── components/
│   │   └── *.js          Shared UI: shell / theme / routing / toast / modal / card / image compression (Gao Longqing)
│   └── modules/          Vertically split by the five members' responsibilities: data + page + styles
│       ├── feed/         page.js / checkin.js / seen.js / feed.css (Gao Longqing)
│       ├── auth/         page.js / data.js / rules.js / password.js / auth.css (He Yudi)
│       ├── post/         publish-page.js / detail-page.js / data.js / query.js / publish.css / post.css (Zeng Ziyu)
│       ├── social/       page.js / data.js / profile.css (Deng Wenrui)
│       └── discover-admin/ discover-page.js / admin-page.js / data.js / discover-data.js / checkin-data.js / admin-data.js / discover.css / admin.css (Zhang Yi)
├── scripts/check.mjs     Structural and boundary checks
├── tests/                *.test.mjs (Node unit tests) + browser/ (Playwright integration tests)
├── docs/
│   ├── architecture.md | data-contract.md | design-spec.md | division-and-acceptance.md | project-plan.md | contributing.md
│   └── page-template.html  Page template (Gao Longqing)
├── .github/
│   ├── pull_request_template.md
│   ├── CODEOWNERS
│   └── workflows/        ci.yml / pages.yml
└── README.md
```

### 2.3 Page and Permission Matrix

| Page | File | Guest | Student | Administrator | Owner |
| --- | --- | --- | --- | --- | --- |
| Home | index.html | Read-only | ✓ | ✓ | Gao Longqing |
| Discover / search | discover.html | Read-only | ✓ | ✓ | Zhang Yi |
| Post detail | post.html?id= | Read-only (public only) | ✓ (by visibility scope) | ✓ | Zeng Ziyu |
| Register / login / forgot | register / login / forgot.html | ✓ | — | — | He Yudi |
| Publish / edit | publish.html(?id=) | Redirects to login | ✓ | ✓ | Zeng Ziyu |
| My profile | profile.html | Redirects to login | ✓ | ✓ | Deng Wenrui |
| Other user's profile | user.html?id= | Read-only (public content only) | ✓ (by visibility scope) | ✓ | Deng Wenrui |
| Admin console | admin.html | Redirects to login | No-permission notice | ✓ | Zhang Yi |

Access guards are executed uniformly by `mountShell({ active, access? })`, which returns `{ user, canAccess }`: the home page, Discover page, public post details and other users' profiles are read-only for guests; interaction entries are guided to login by `requireLogin(message, { next? })`; publish, my profile and the admin console redirect to login with `loginHref(currentNext())` when logged out; an ordinary student opening the admin console keeps the shell and sees a no-permission empty state. When already logged in, visiting login/register/forgot redirects to a valid `next` or the home page, `next` keeps being passed between auth sub-pages, and both login and registration use `location.replace()` on success. `sanitizeNext()` accepts only the 7 app pages plus their query strings and anchors, rejecting external addresses, auth pages, directory traversal and unknown pages.

### 2.4 Data Model (IndexedDB / localStorage fallback)

```text
User   { id, studentId(unique, immutable), passwordHash, salt, nickname, avatar, bio,
         tags[], role:'student'|'admin', createdAt, lastActiveAt, visitCount,
         banned:{active,reason,until}|null, loginFail:{count,lockedUntil}, sessionRevokedAt }
Post   { id, authorId, content(≤1000 chars), images:[{src,kind:'upload'|'link'}], coverIndex,
         topics[], visibility:'public'|'friends'|'private', createdAt, updatedAt,
         likes:[uid], favorites:[uid], reposts:[{userId,createdAt}],
         comments:[{id,authorId,content,image?,createdAt}], status:'normal'|'taken_down' }
Follow { followerId, followeeId, createdAt }
Session{ userId, loginAt, remember:bool }        // "remember me" lasts 7 days, otherwise sessionStorage
Draft  { content, images, topics, visibility, updatedAt }   // key sy_draft_<uid>
Checkin{ userId, dates:['2026-12-16', ...] }
```

Visibility rules: `public` for everyone (including guests); `friends` only for users who **mutually follow** the author, plus the author; `private` for the author only. An administrator can review every visibility scope and take-down status in `getPost`, but cannot use that to like, favourite, repost, comment or edit across permissions; taken-down posts can only be restored or deleted by administrators. An explicit `viewerId` must match the current valid session, otherwise it degrades to guest.

### 2.5 Data-Layer Interface Contract (see `docs/data-contract.md` for the authoritative version; each module's `data.js` is maintained by its owner, and interface changes are reviewed with A)

```js
store = {
  on(event, cb), off(event, cb),              // data change event 'change'
  // Account (called by He Yudi)
  register({studentId, password, nickname, avatar, bio, tags}) -> {ok, user?, error?}
  login({studentId, password, remember}) -> {ok, user?, error?}
  logout(), currentUser() -> User|null,
  updateProfile(patch), changePassword(oldPwd, newPwd),
  resetPasswordByStudentId(studentId, newPwd), touchActive(),
  // User profile and visits (called by Deng Wenrui, social/data.js)
  getUser(id), touchVisit(), visitUser(targetId) -> {ok, visitCount},
  // Administrator user governance (called by Zhang Yi, discover-admin/admin-data.js)
  listUsers({keyword}) -> {ok, items, total, studentTotal},
  banUser(id, reason, days), unbanUser(id), resetUserProfile(id),
  // Posts (called by Zeng Ziyu / Gao Longqing / Deng Wenrui)
  listPosts({scope:'all'|'following'|'self'|'user'|'favorites', userId, viewerId,
             keyword, topic, sort:'latest'|'hot', page, size}) -> {items,total,hasMore}
  getPost(id, viewerId) -> {post, author, liked, favorited, reposted, canEdit, canDelete, canView, canInteract}
  createPost(data) -> post,  updatePost(id, patch),  deletePost(id),
  toggleLike(postId), toggleFavorite(postId), repost(postId),
  addComment(postId, content, image?, expectedAuthorId?), deleteComment(postId, commentId),
  saveDraft(uid, draft), getDraft(uid), clearDraft(uid),
  // Social (called by Deng Wenrui)
  follow(userId), unfollow(userId), isFollowing(userId),
  getFollowStats(userId) -> {following, followers, isMutual},
  getFollowers(userId), getFollowing(userId), getRecommendedUsers(limit),
  // Discover / extensions (called by Zhang Yi)
  search(keyword, opts?) -> { posts, users, topics }, getHotTopics(limit),
  checkin(userId?) / getCheckin(userId?) -> { checkedToday, streak, total, longest, today, calendar },
  adminStats() -> { stats: { users, posts, comments, likes, favorites, reposts, checkins, topics, ... }, latestUsers, latestPosts },
  resetDemo()                                   // assembled directly by src/core/index.js
}
```

`listPosts` returns an explicit error for an unknown `scope`, and an explicit non-empty topic that normalises to empty returns an empty page; querying `self / following / favorites` while logged out also returns an empty page. `checkin` requires login and accepts only no argument or the caller's own ID; `getCheckin` returns an empty 28-day calendar for a guest with no argument; both compute streaks over valid unique dates. `adminStats` counts only live posts in activity metrics, `latestUsers` excludes the administrator, and `checkins` ignores the administrator, orphan, duplicate, invalid and future dates. `getRecommendedUsers` prioritises case-insensitive shared interest tags, returns `commonTags`, and filters out actively banned users.

**Hot formula** (implemented by Gao Longqing): `hotScore = (likes*3 + comments*4 + favorites*2 + reposts*2) / (ageHours + 2)^0.5`, taking the top 5–6.

**New-content detection**: the home page reads and writes `sy_seen_at`; posts later than it show the NEW badge and enter the marquee.

### 2.6 Design System (following the "Shiying" v3.0 conventions and UI, prefix changed to `--cl-`)

| Token | Light Porcelain Sunlight | Dark Obsidian Studio | Purpose |
| --- | --- | --- | --- |
| `--cl-bg` | `#f7f7f5` | `#111113` | Canvas background |
| `--cl-surface` | `#ffffff` | `#1a1a1e` | Cards, forms, dialogs |
| `--cl-surface-elevated` | `#ffffff` | `#232328` | Floating layers |
| `--cl-surface-muted` | `#f2f2ef` | `#222227` | Search slot, pills, hover |
| `--cl-surface-paper` | `#fbfaf7` | `#1c1b19` | Text-only cards |
| `--cl-ink` | `#18181b` | `#f5f5f7` | Primary text |
| `--cl-ink-2` | `#52525b` | `#a1a1aa` | Secondary text |
| `--cl-ink-3` | `#8e8e93` | `#71717a` | Muted text / timestamps |
| `--cl-primary` | `#e0483e` | `#f06457` | Brand, likes, focus ring |
| `--cl-gold` | `#b87a14` | `#e6a93b` | Favourites, check-in |
| `--cl-danger` | `#c81e2b` | `#ff6b72` | Delete, ban warnings |
| `--cl-success` | `#1f7a5c` | `#3ec497` | Success, live posts |
| `--cl-border` | `rgba(24,24,27,.08)` | `rgba(255,255,255,.09)` | Dividers |

- **Typography**: sans-serif `SF Pro Text / PingFang SC / HarmonyOS Sans SC / Noto Sans SC`; essay serif `Noto Serif SC / Songti SC / Georgia`; numerals `tabular-nums`.
- **Radius**: 6 / 10 / 16 / 22 / 999px. **Motion curve**: `cubic-bezier(0.22, 1, 0.36, 1)`, honouring `prefers-reduced-motion`.
- **Shell**: fills the viewport up to 1920px; above 1920px (wide screens or zoomed out) keeps the `--cl-app-max: 1920px` fixed design width centred and shrinks the whole page proportionally (images are not stretched on their own) + a fixed left icon rail (76px by default with icons only, aligned to the shell's left edge, expanding to a 232px overlay with labels on hover or keyboard focus) + a 64px frosted-glass top bar (search pill / publish / avatar menu) + mobile bottom 4-entry navigation; the home page is "masonry main column + right rail (check-in card / hot recommendations / hot topics / suggested follows)", where the middle area lays out 4 / 3 / 2 / 1 masonry columns by width (first image at its original ratio, `1/N` badge for multi-image posts), the two columns scroll independently, and the rail is `clamp(280px, 19vw, 360px)`, capped at 360px at 1920px; when zooming in, the sidebar/rail compress by breakpoint (68/260 → 60/230 → 56/210 → rail hidden).
- **Shared components** (reusing the UI conventions already validated in the Software Engineering project): BrandLogo, TopBar search pill, SideNav, ThemeToggle (light/dark/system + anti-FOUC), Avatar (6-colour hash Morandi palette), TagChip, PostCard, ImageGrid (1 / 2 / 3+ images), LikeButton, CommentItem, Toast, Modal, ConfirmDialog, Skeleton, EmptyState; the home page adds a dedicated masonry card `feedCard` (first image + `1/N` badge for multi-image posts).
- **Differences from "Shiying"**: ① the product name "Liyuan Circle", logo and all pages are redesigned; ② the home page borrows its multi-column masonry card shape but shows only the first image + `1/N` badge, layered with a social feed, check-in / hot right rail and relationship graph rather than being a pure content gallery; ③ it adds check-in, search, admin governance and other different content; ④ the report and screenshots are not reused.

**Home page wireframe (desktop)**

```
┌──────┬──────────────────────────────────────────────────┬────────────────┐
│ rail │ Top bar 64px frosted glass: search pill [Post] avatar             │
│ 76px │──────────────────────────────────────────────────┼────────────────┤
│ Logo │ Marquee: latest posts…                           │ Check-in card  │
│ Home │ [All posts][Following]          Sort             │ Hot picks Top5 │
│ Find │ ┌──────────┐┌──────────┐┌──────────┐             │ Hot topics     │
│ Post │ │ cover 1/N││ cover    ││ cover 1/2│             │ Suggested      │
│ Me   │ │ title    ││ title    ││ title    │             │ follows        │
│ Saved│ │ excerpt  ││ excerpt  ││ excerpt  │             │                │
│ Theme│ │ #topic   ││ #topic   ││ #topic   │             │                │
│ Login│ │author ♡♡ ││author ♡♡ ││author ♡♡ │             │                │
│      │ └──────────┘└──────────┘└──────────┘             │                │
└──────┴──────────────────────────────────────────────────┴────────────────┘
  The middle area is a 4/3/2/1-column masonry (3 columns shown); the feed column and the right rail scroll independently; the sidebar expands to 232px on hover / keyboard focus to show labels
```

---

## 3. Feature List and Acceptance Matrix

| ID | Function | Level | Owner | Acceptance criterion |
| --- | --- | --- | --- | --- |
| F01 | Home page: site logo, navigation menu and latest post feed | Required | Gao Longqing | A guest sees the complete home page on first open without logging in |
| F02 | Guests can browse public posts but cannot comment or interact | Required | Gao Longqing | Liking / commenting / publishing as a guest opens the login prompt and writes no data |
| F03 | Unified visual style, clear layout and smooth interaction | Required | All members | Shared tokens/components site-wide; no horizontal scrolling at the five breakpoint tiers |
| F04 | Hot recommendations update dynamically with likes | Optional | Gao Longqing | After liking a post and returning home, the hot ranking order changes according to the formula |
| F05 | New-content motion hints (marquee and NEW badge) | Optional | Gao Longqing | After publishing a new post, refreshing the home page shows the marquee and the NEW badge |
| F06 | Home page switch between "Following" and "All posts" | Required | Gao Longqing | The two tabs show different results when logged in; guests clicking the Following tab are prompted to log in |
| F07 | Dual theme (light / dark / system) with anti-flash | Supporting | Gao Longqing | Switching syncs all pages; refreshing does not flash white |
| F08 | Student-ID registration with validation and error hints | Required | He Yudi | Live hints for student ID format/duplicates, password strength and nickname length |
| F09 | Avatar, nickname, bio and interest tags at registration | Required | He Yudi | Avatar upload crops 1:1; up to 5 tags, each selectable and removable |
| F10 | Login: remember me, password visibility, forgot password | Required | He Yudi | All three interactions work; remember me keeps the user logged in for 7 days |
| F11 | Salted password hashing and login-failure lockout | Recommended | He Yudi | No plaintext password in storage; 5 consecutive failures lock for 5 minutes |
| F12 | Publish image-and-text posts (upload or link) | Required | Zeng Ziyu | Both sources publish successfully and appear on the home feed |
| F13 | 1–9 images, nine-grid layout, cover and reordering | Recommended | Zeng Ziyu | 1/2/3+ images lay out correctly; cover can be set and order changed |
| F14 | Like, comment and delete posts (author only) | Required | Zeng Ziyu | The delete button appears only on one's own posts and asks for confirmation |
| F15 | Detail page: full text, like count, comments and timestamps | Required | Zeng Ziyu | Complete information when entering from the home page; comments shown chronologically |
| F16 | Topic tags (selector) | Optional | Zeng Ziyu | Topics can be added, and clicking one jumps to the matching topic on the Discover page |
| F17 | Visibility scope (public / friends / only me) | Optional | Zeng Ziyu | Switching accounts confirms correct filtering (guest / mutual follower / author) |
| F18 | Edit or withdraw posts | Optional | Zeng Ziyu | Only the author can edit; an edited post shows "Edited" |
| F19 | Comment emoji and image replies | Optional | Zeng Ziyu | Comments may carry emoji or an image thumbnail |
| F20 | Visit another user's homepage and browse public posts | Required | Deng Wenrui | `user.html?id=` renders correctly; invisible posts never appear |
| F21 | Follow / unfollow, follower and following counts, user's posts | Required | Deng Wenrui | Counts update by +1 immediately after following and the button switches to "Following" |
| F22 | Profile page: view / edit profile and post history | Required | Deng Wenrui | Nickname/avatar/bio changes sync site-wide |
| F23 | Last active time, visit counts and album wall | Optional | Deng Wenrui | Visiting another profile adds +1 visit; the album wall shows historical images |
| F24 | Favourites and reposts | Optional | Deng Wenrui | Favourites appear in the personal favourites list; reposts only record the repost relationship (`reposts`) and generate no separate quote card |
| F25 | Direct messages (UI only) | Optional | Deng Wenrui | Opening the drawer shows the conversation list and input box; real sending is not required |
| F26 | Administrator: ban users, reset profiles | Required | Zhang Yi | A banned user cannot log in and sees the reason; resetting a profile restores the defaults |
| F27 | Site-wide search (keyword / topic / sort / highlight) | Optional | Zhang Yi | Keywords are highlighted in results; sorting and filtering can be switched |
| F28 | Check-in (streak and calendar) | Optional | Zhang Yi (A provides the home card) | Once per day; the streak accumulates correctly |
| F29 | Interest recommendations (users / posts) | Optional | Zhang Yi | 3–5 recommendations ranked by shared interest tags |
| F30 | Administrator post take-down and data overview | Optional | Zhang Yi | Taken-down posts are not shown on the home page; overview numbers match the data |

> All optional features were confirmed and **fully implemented** (F04, F05, F16–F19, F23–F25, F27–F30).

---

## 4. Core Flows and Demo Script

**Guest**: browse the home page → click a card to view details (read-only) → click like / comment / publish → the "log in to take part" prompt appears → go to login / registration.
**Student**: register (student ID → validation → avatar / profile → interest tags → user agreement) → log in (password visibility / remember me) → home page → publish a multi-image post → like and comment on the detail page → click the author to open their profile → follow → back home and switch to "Following" → view / edit my profile → dark mode.
**Administrator**: log in → admin console → user management → ban a user (with a reason) → that user is blocked at login → reset a user's profile.

**Classroom demo script (about 5 minutes, 30–60 seconds per member)**

| Step | Action | Presenter |
| --- | --- | --- |
| 1 | Guest opens the home page, browses posts and searches | Gao Longqing |
| 2 | Registration: invalid student ID hint → successful registration, avatar, interest tags | He Yudi |
| 3 | Login: password visibility, remember me, forgot-password entry | He Yudi |
| 4 | Publish a multi-image post + topics + visibility | Zeng Ziyu |
| 5 | The NEW badge and marquee appear on the home page; like → hot recommendations change | Gao Longqing / Zeng Ziyu |
| 6 | Detail page: like, emoji comment, edit / delete | Zeng Ziyu |
| 7 | Open another user's profile → follow → follower count changes → switch to the following feed | Deng Wenrui |
| 8 | My profile: edit profile, album wall, favourites | Deng Wenrui |
| 9 | Administrator logs in → bans a user → the banned user sees the login notice | Zhang Yi |
| 10 | Search keyword highlighting, check-in, switch to dark mode to finish | Zhang Yi / Gao Longqing |

---

## 5. Five-Member Division

**Role mapping**: A = Gao Longqing (team lead, 2024150179) | B = He Yudi (2024150081) | C = Zeng Ziyu (2024150078, core module + shared-layer technical co-maintainer) | D = Deng Wenrui (2024150054) | E = Zhang Yi (2024150149)

**Three principles**: ① one module per member, owning HTML + CSS + JS in full, with complete report material; ② the shared layer (tokens / base / shell / core / seed / UI) is led by Gao Longqing with technical co-maintenance by Zeng Ziyu — in the end only Gao Longqing merges it, everyone else only calls it; ③ one branch per member, at least 2 PRs and more than 10 commits each, so the contribution graph is traceable.

**Core module note**: Zeng Ziyu is the strongest technical contributor in the team, responsible for the most feature-dense module "Post publishing and details" (F12–F19: 3 required + 4 optional + 1 recommended) and serving as technical co-maintainer of the shared layer, participating in the design and code drafts for complex extensions of `src/core/*` / `components/*` / `shell.css`; Zhang Yi moved to the Discover page and admin console (F26 required + F27–F30 optional + the 28-day check-in calendar), ensuring everyone has independent and sufficient report material (≥6 screenshots, 3–4 technical points worth writing up in depth).

| Member | Student ID | Module | Pages | Own files | Workload |
| --- | --- | --- | --- | --- | --- |
| Gao Longqing (team lead, A) | 2024150179 | Shared framework + home feed | index.html | `src/styles/*`, `src/core/*`, `src/components/*`, `src/modules/feed/*`, `public/assets/*`, engineering config, README, docs | about 23% |
| He Yudi (B) | 2024150081 | User system (registration · login · account security) | register / login / forgot | `src/modules/auth/*` | about 16% |
| Zeng Ziyu (C) | 2024150078 | Post publishing and details (core module) + shared-layer technical co-maintenance | publish / post | `src/modules/post/*`; co-maintains `src/core/*` / `components/*` / `shell.css` | about 25% |
| Deng Wenrui (D) | 2024150054 | Profile and social relationships | profile / user | `src/modules/social/*` | about 18% |
| Zhang Yi (E) | 2024150149 | Discover page and admin console | discover / admin | `src/modules/discover-admin/*` | about 18% |

### Gao Longqing (team lead, A) · Shared framework + home feed

- **Files**: `index.html`, `src/styles/tokens.css`, `src/styles/base.css`, `src/styles/shell.css`, `src/modules/feed/*`, `src/core/*`, `src/components/*`, `public/assets/*`, engineering config (`package.json`, `vite.config.js`, `eslint.config.js`, `scripts/`, `tests/`), `docs/`, `.github/`, `README.md`.
- **Scope**: design tokens and dual themes (light/dark/system + anti-FOUC); full-width responsive shell (expandable icon rail 76→68/60/56px, 64px frosted-glass top bar, mobile bottom navigation); shared component library; home All/Following tabs, sorting, infinite loading, guest state, hot recommendations, marquee + NEW badge, skeletons, empty states; the full `src/core/` interface set (split by account / post / social / discover / admin domains) and seed data (8 users, 18 posts, 31 comments), `resetDemo()`; GitHub repository setup, merges and releases.
- **Report highlights**: ① CSS custom-property dual themes and the anti-FOUC script; ② Grid/Flex shell and breakpoint design; ③ IndexedDB storage adapter and async data-layer wrapper (Promises + publish/subscribe); ④ hot-ranking formula; ⑤ new-content snapshot comparison motion; ⑥ IntersectionObserver infinite loading.
- **Acceptance**: a guest opening the home page sees the full feed; no horizontal scrolling at the five breakpoint tiers; the hot ranking changes in real time after a like.

### He Yudi (B) · User system (registration · login · account security)

- **Files**: `register.html`, `login.html`, `forgot.html`, `src/modules/auth/data.js`, `src/modules/auth/auth.css`, `src/modules/auth/page.js`, `src/modules/auth/rules.js`, `src/modules/auth/password.js`.
- **Scope**: student-ID registration (format validation, duplicate detection, password strength bar, confirm password, user-agreement dialog); avatar upload with canvas 1:1 cropping; nickname / bio / interest tags (≤5, preset + custom); login (remember me for 7 days, password visibility, forgot password reset by student ID + new password); notice locking login for 5 minutes after 5 failures; calling `store` for salted SHA-256 registration and login; `next` redirect after login.
- **Report highlights**: ① form validation rule engine (live validation + error location); ② `crypto.subtle` salted hashing; ③ remember me: localStorage vs sessionStorage; ④ login-failure lockout state machine; ⑤ canvas avatar cropping; ⑥ password strength algorithm.
- **Acceptance**: every kind of invalid input gets a clear hint; no plaintext password in storage; after lockout the remaining time is shown correctly.

### Zeng Ziyu (C, 2024150078) · Post publishing and details (core module) · shared-layer technical co-maintainer

- **Files**: `publish.html`, `post.html`, `src/modules/post/data.js`, `src/modules/post/publish.css`, `src/modules/post/post.css`, `src/modules/post/publish-page.js`, `src/modules/post/detail-page.js`, `src/modules/post/query.js`.
- **Technical co-maintenance**: as the team's technical mainstay, works with Gao Longqing on complex shared-layer extensions (`src/core/*` / `components/*` / `shell.css`, such as multi-image compression and drafts, comment images, visibility integration); the shared layer still follows the single-owner principle and is merged by Gao Longqing, while Zeng Ziyu contributes designs and code drafts.
- **Scope**: publish page (content ≤1000 characters with counter, image upload/link sources, up to 9 images, thumbnail preview, set cover, delete and reorder, topic selector (separate `topics` field, up to 5), visibility, draft auto-save and restore); edit / withdraw posts; detail page (full text, nine-grid / lightbox image viewing, like count, favourites, reposts, comment list and timestamps, posting comments, emoji picker, image comments, confirmation before deleting own posts/comments); cooperating with Gao Longqing on the data format needed by home cards.
- **Report highlights**: ① multi-image FileReader → canvas compression → base64 pipeline; ② CSS Grid nine-grid for 1/2/3+ images; ③ drag/button reordering and cover selection; ④ topic selector and the separate `topics` field; ⑤ visibility filtering; ⑥ debounced draft saving; ⑦ comment emoji and images.
- **Acceptance**: both uploaded and linked images can be published; the nine-grid layout is correct; only the author can delete; data persists after refresh.

### Deng Wenrui (D) · Profile and social relationships (interaction and social)

- **Files**: `profile.html`, `user.html`, `src/modules/social/data.js`, `src/modules/social/profile.css`, `src/modules/social/page.js`.
- **Scope**: my profile (profile card, edit profile, three tabs: my posts / album wall / favourites, last active time, visit count); other user's profile (`user.html?id=`, profile card, follower and following counts, their posts, `visitUser(id)` on entry to add a visit for them, follow/unfollow button and mutual-follow mark); following/follower list dialogs; favourites and repost entries; direct-message drawer (UI only); the "following feed" filtering rules in cooperation with `store`.
- **Report highlights**: ① follow-relationship data model and optimistic follow/unfollow updates; ② following-feed filtering; ③ profile editing and site-wide sync; ④ album wall grid and tab switching; ⑤ favourite/repost interactions.
- **Acceptance**: follower/following counts change immediately after following; invisible posts of other users never appear; the home page nickname/avatar syncs after editing the profile.

### Zhang Yi (E, 2024150149) · Discover page and admin console

- **Files**: `discover.html`, `admin.html`, `src/modules/discover-admin/data.js` (with `discover-data.js`, `checkin-data.js`, `admin-data.js`), `src/modules/discover-admin/discover.css`, `src/modules/discover-admin/admin.css`, `src/modules/discover-admin/discover-page.js`, `src/modules/discover-admin/admin-page.js`.
- **Scope**: Discover page (site-wide search: debounce, keyword highlighting, post/user filtering, latest/hottest sort, empty states; topic plaza = hot-topic ranking + posts under a topic; recommended users/posts; 28-day check-in calendar and streak); admin console (role guard, 4 overview cards, user management table: search/filter/ban (reason + confirmation)/unban/reset profile, post take-down, reset demo data entry). The lightweight check-in card in the home right rail was provided by A in P0; E implemented the full 28-day check-in calendar on the Discover page, and both share `store.checkin / getCheckin`.
- **Report highlights**: ① search debounce and keyword highlighting; ② check-in streak algorithm and calendar rendering; ③ page role guards and no-permission handling; ④ confirmation and status feedback for ban/reset; ⑤ overview statistics.
- **Acceptance**: search results are highlighted and sortable; banned users cannot log in; check-in streaks are correct; non-administrators are blocked from admin.

### Shared conventions (to avoid collisions)

- Everyone **only changes the files they own**; business data is read and written only through `store.*` (`import { store } from '../../core/index.js'`), and UI capabilities are called through the named exports of the matching module in `src/components/`; direct use of `localStorage` / `sessionStorage` / `indexedDB` or reliance on `window.SY` is forbidden; for shared styles/interfaces, raise it in the group chat and Gao Longqing (with Zeng Ziyu's technical co-maintenance) evaluates and changes `src/styles/*` / `src/core/*` / `src/components/*`.
- Naming prefixes: page-specific classes use `feed-` / `auth-` / `pub-` / `post-` / `prof-` / `disc-` / `admin-`; shared components use `cl-`.
- Fixed import order per page: CSS `src/styles/tokens.css → src/styles/base.css → src/styles/shell.css → module-private CSS`; JS: each page has exactly one `<script type="module" src="/src/modules/<module>/<entry>.js">`, imports shared modules inside the entry, takes `store` from `src/core/index.js`, and imports component functions by name from `src/components/*`; no aggregate `ui` object.
- Page redirect conventions: `index.html`, `post.html?id=`, `user.html?id=`, `discover.html?q=`, `discover.html?topic=`; login redirects uniformly use `sanitizeNext / currentNext / loginHref` instead of per-page private cleaning rules.
- Cross-page session conventions: a profile change on the same account updates only parts of the shell and keeps the search input; an identity or role change closes shared dialogs and menus first; `profile` redirects or refreshes immediately under the new identity, while `publish` and public pages keep the content and show a notice when there is unsent input, and redirect or refresh by page permission when there is none. Active logout returns to the home page on protected pages and refreshes public pages, avoiding the synchroniser leading the user back to the login page repeatedly.
- The avatar menu at the top right of every page and the shell structure are copied from `docs/page-template.html`.

---

## 6. GitHub Collaboration

1. Gao Longqing creates the repository `campus-life` (public) with his GitHub account and invites the 4 members via Settings → Collaborators; everyone clones it locally (GitHub Desktop recommended). The repository link is shared in the group chat as soon as it is created.
2. The repository contains `README.md`, `.github/pull_request_template.md`, `.github/CODEOWNERS` and `docs/` (including `docs/contributing.md`); `main` has the ruleset `protect-main` (Active, rules aligned with the Software Engineering project "Shiying"): no deletion or force push, changes only through PRs, **0 required approvals** (the author merges after self-testing and resolving conflicts; members may invite reviews as needed), the CI check `check` must pass, and branches must be up to date with `main`; the repository allows Merge commit / Squash / Rebase, and source branches are not deleted automatically after merging (long-lived module branches are kept).
3. One long-lived branch per member: `feat/feed` (Gao Longqing `@Gaolongqing`), `feat/auth` (He Yudi `@heshao218`), `feat/publish` (Zeng Ziyu `@awu123-create` · core module), `feat/social` (Deng Wenrui `@rainbow-dance`), `feat/discover-admin` (Zhang Yi `@toolate041`); small fixes use `fix/…`.
4. Commit convention: `feat(auth): student-ID registration form validation`, `fix(post): fix misaligned last row of the nine-grid`, `docs: …`, `style: …`. Small steps, one thing per commit.
5. Merge rhythm: everyday changes go through PRs at any time; the author merges after self-testing, resolving conflicts and passing the CI `check` (0 approvals, following the Software Engineering project "Shiying"); members may invite teammates or the team lead to review as needed; PRs follow the template "changes / self-test results / interfaces and configuration"; every Sunday at 21:00 there is a merge window + a 15-minute stand-up for integration, conflicts are resolved by `git merge main`, and changes touching the shared layer are confirmed with the team lead first.
6. Milestone tags: `v0.1` (12/20 foundation) → `v0.5` (12/27 required features complete) → `v1.0` (12/29 feature freeze) → `v1.1` (12/30 submission build).
7. **GitHub Pages (recommended)**: Settings → Pages → Source select **GitHub Actions** → save; `.github/workflows/pages.yml` runs `npm ci && npm run build` and deploys `dist/` whenever `main` is updated, giving the public address `https://<your-github-username>.github.io/campus-life/` about a minute later. It is GitHub's free static hosting for HTML/CSS/JS only, with no back end — a perfect match for this project. Benefits: ① demo directly from the link during the presentation, independent of the classroom computer; ② members can preview the latest `main` at any time; ③ the instructor and TAs can check it online at any time; ④ scan the QR code on a phone to see the mobile layout; ⑤ it updates automatically after merging into `main` (data still lives in each visitor's own browser IndexedDB, so visitors do not affect each other).
8. Contribution evidence (for the 5-point teamwork score): commit history, PR list, Insights → Contributors graph, CODEOWNERS file ownership, weekly meeting notes. Example CODEOWNERS:

```
*                    @Gaolongqing
/src/styles/tokens.css      @Gaolongqing
/src/core/           @Gaolongqing
/src/core/index.js         @Gaolongqing
/index.html          @Gaolongqing
/src/modules/feed/page.js          @Gaolongqing
/src/modules/auth/page.js          @heshao218
/register.html       @heshao218
/src/modules/post/publish-page.js       @awu123-create
/src/modules/post/detail-page.js          @awu123-create
/src/modules/social/page.js       @rainbow-dance
/user.html           @rainbow-dance
/src/modules/discover-admin/discover-page.js      @toolate041
/admin.html          @toolate041
```

> Note: the above is an excerpt; the complete ownership is in `.github/CODEOWNERS` (generated from the actual GitHub usernames; it only requests a review from the matching module owner as a reminder and never blocks merging).

---

## 7. Schedule (12/16 – 12/31)

| Phase | Dates | Team goal | Milestone |
| --- | --- | --- | --- |
| P0 Foundation | 12/16 Wed – 12/20 Sun | Repository setup, design system, data layer, empty page shells, static home feed | v0.1 (12/20) |
| P1 Required features | 12/21 Mon – 12/27 Sun | Main flows of the 4 required modules all runnable; first integration | v0.5 (12/27) |
| P2 Highlights | 12/28 Mon – 12/29 Tue | Optional highlights, motion and empty states, cross-page integration, English localisation, feature freeze | v1.0 (12/29) |
| P3 Wrap-up | 12/30 Wed – 12/31 Thu | Final regression, report and slides, classroom presentation (12/30 afternoon), packaging and online submission (12/31, 23:59) | v1.1 (12/30) |

**P0 (12/16–12/20)**
- 12/16–17: Gao Longqing creates the repository, README, PR template, CODEOWNERS, `docs/data-contract.md`, `docs/design-spec.md` and `docs/page-template.html`; everyone registers on GitHub, installs GitHub Desktop, clones the repository and creates their own branch.
- 12/18–19: Gao Longqing finishes tokens / base / shell + components/* + src/core/* + seed.js + the static home feed on index.html; He Yudi / Zeng Ziyu / Deng Wenrui / Zhang Yi each finish the empty page HTML skeletons with the shared styles, so the pages open and have navigation.
- 12/20 21:00: everyone opens their first PR (empty shells) → 30-minute stand-up to walk through the interfaces → tag v0.1.

**P1 (12/21–12/27)**
- Gao Longqing: home feed rendering, All/Following tabs, hot recommendations, marquee + NEW, infinite loading; syncing shared-layer extensions with Zeng Ziyu
- He Yudi: full registration / login / forgot-password flow + avatar cropping
- Zeng Ziyu (core module): publish page (upload/link/multi-image/compression/drafts) + detail page + like/comment/delete; reviewing shared-layer extensions (src/core/* / components/*) at the same time
- Deng Wenrui: my profile / other user's profile / follow and unfollow / following-feed filtering
- Zhang Yi: admin guard + user management (ban, reset profile) + first version of the search page
- 12/27: merge v0.5, the whole team walks through the demo script in §4, issues are filed.

**P2 (12/28–12/29)**
- Gao Longqing: skeletons, empty states, dark-theme walkthrough of all pages, keyboard focus, motion details; English localisation of the UI and demo data (PR #40–#41)
- Zeng Ziyu: topic tags, visibility scopes, edit/withdraw, emoji/image comments; helping B/D with difficult issues (avatar cropping, optimistic updates, etc.)
- Deng Wenrui: album wall, visit counts, last active time, favourites and reposts, direct-message UI
- Zhang Yi: topic plaza, check-in, interest recommendations, post take-down, data overview
- 12/29: feature freeze at the end of the day, tag v1.0.

**P3 (12/30–12/31)**
- 12/30 morning: final regression on `main` (`npm run verify`: lint + check + Node unit tests + Chromium browser tests + build); screenshot review; report and slides finalised; tag v1.1
- 12/30 afternoon: classroom presentation (in-class demo, one slide per member)
- 12/31: package the submission (report, slides, source code, demo video) and upload it online before 23:59 — the hard deadline, with no further buffer

---

## 8. Report Arrangement (one consolidated report, 6–8 pages per member)

| Section | Points | Author | Key points |
| --- | --- | --- | --- |
| 1. Overall analysis and platform design | 5 | Shared (Gao Longqing drafted the common baseline; everyone adjusted it to their own understanding) | Project goals, user roles and flows, technology choices, page structure diagram |
| 2. Personal module design and implementation | 20 | Each member | HTML structure / CSS design / JS implementation / screenshots / difficulties |
| 3. Project summary and reflection | 5 | Each member | Collaboration experience, Git flow, shortcomings and improvements |

**Suggested structure of "Personal module design and implementation"**
1. Module responsibilities and page structure (1 page screenshot + structure description)
2. HTML design (semantic tags, form/list structure, code snippets)
3. CSS design (layout approach, tokens and themes, breakpoints, motion, key code)
4. JS design (data flow, event delegation, core function flow, key code)
5. Difficulties and solutions (1–2: problem → approach → result)
6. Testing and results (≥6 screenshots of your own module)

**Screenshot requirements**: clear, one-to-one with the text, no real private data, no console errors or unfinished placeholders; **every screenshot used in the report is checked one by one before submission for correct content and compliance with the corresponding feature requirement**. In the final submission the 24 screenshots are embedded in the consolidated report (Fig. 1–24).

| Member | Suggested technical points (pick 3–4 to write up in depth) | Report screenshots (≥6) |
| --- | --- | --- |
| Gao Longqing | Dual-theme tokens and anti-FOUC; Grid shell responsiveness; async data layer with IndexedDB; hot ranking and NEW motion | Guest home, logged-in home, following feed, hot-ranking change, dark home, 390px mobile |
| He Yudi | Form validation rules; salted SHA-256; remember me / password visibility / forgot password; login lockout; canvas avatar cropping | Registration page with error hints, avatar cropping, login page, forgot password, lockout notice, password strength |
| Zeng Ziyu | Multi-image compression pipeline; nine-grid CSS; reordering and cover; topic selector; visibility filtering; emoji/image comments | Publish page with multiple images, nine-grid card, detail page, emoji comment, visibility settings, edit state |
| Deng Wenrui | Follow-relationship model and optimistic updates; following-feed filtering; profile-edit sync; album wall; favourites and reposts | My profile, edit profile, other user's profile (not following / following), follower list, favourites tab, album wall |
| Zhang Yi | Search debounce and highlighting; check-in streak; role guards; ban/reset confirmation; data overview | Search page highlighting, topic plaza, check-in calendar, user management table, ban confirmation, login notice after a ban |

---

## 9. Risks and Contingencies

| Risk | Impact | Contingency |
| --- | --- | --- |
| Insufficient browser storage quota | Cannot publish images / writes fail | Main data in IndexedDB (automatic fallback to localStorage with a notice); uploaded images compressed with canvas (longest side 1080 / JPEG 0.78); seed images in `public/assets/` with paths only; "Reset demo data" in the admin console |
| Several people editing the same file | Integration blow-up | Single owner for shared files; only change your own files; small PRs, Sunday merges |
| Team members unfamiliar with git | Progress stalls | GitHub Desktop; the team lead guides the first PR in P0; ≥2 PRs and ≥10 commits per member |
| Presentation venue environment problems | Demo fails | GitHub Pages online version + local `npm run preview` both work (after `npm run build`); a 6-minute screen-recorded demo video (`LiyuanCircle_DemoVideo.mp4`, 6 min 18 s) as backup; one-click seed reset; 5 preset demo accounts |
| Overlap with the Software Engineering project "Shiying" | Suspected duplicate submission | Product name "Liyuan Circle" / logo / all pages redesigned; the form is a feed + relationship graph; the report and screenshots are not reused (a shared visual lineage is a confirmed setting and not duplication) |
| Scope creep | Cannot finish | Audio/video and back end explicitly excluded; all optional features confirmed and implemented item by item by F number, no new features added on the spot |
| Unqualified screenshots | Report loses points | Check every screenshot before submission and archive it by checklist number |

**Demo accounts (preset)**: `admin` (Administrator); students `2024150101 / Lin Xiaoman`, `2024150102 / Chen Yu`, `2024150103 / Zhou Yuan`; the default password for all is `Campus@2027` (only hashes are stored in the seed data).

---

## 10. Confirmed Items and Open Questions (v0.5)

**Confirmed**
- Product name: **Liyuan Circle**.
- Member list, student IDs and GitHub usernames: Gao Longqing (team lead, A, `2024150179`, `@Gaolongqing`), He Yudi (B, `2024150081`, `@heshao218`), Zeng Ziyu (C, `2024150078`, `@awu123-create`), Deng Wenrui (D, `2024150054`, `@rainbow-dance`), Zhang Yi (E, `2024150149`, `@toolate041`).
- Division (after the v0.4 adjustment): as in §5 — Gao Longqing (A shared framework + home feed), He Yudi (B user system), Zeng Ziyu (C core module: post publishing and details + shared-layer technical co-maintenance), Deng Wenrui (D profile and social relationships), Zhang Yi (E Discover page and admin console).
- Core arrangement: Zeng Ziyu is the team's technical mainstay, taking the most feature-dense publish-and-detail module and co-maintaining the shared layer; Zhang Yi moved to the Discover page and admin console, and everyone still has independent and complete report material.
- GitHub: Gao Longqing creates the public repository `campus-life` (created and P0 skeleton pushed), with GitHub Pages enabled.
- GitHub collaboration rules (aligned with the Software Engineering project "Shiying"): all 5 members are collaborators; `.github/CODEOWNERS` automatically reminds the matching module owner (without blocking); the `main` ruleset `protect-main` is active (PR + 0 required approvals + CI `check` + branch up to date), the author may merge after self-testing and resolving conflicts; Merge commit / Squash / Rebase are allowed and branches are not deleted automatically after merging; see `docs/contributing.md`.
- Visuals: the same dual-theme style and reusable UI conventions as the Software Engineering project "Shiying", prefix `--cl-`.
- Optional features: all items marked "Optional" in §3 are implemented (F04, F05, F16–F19, F23–F25, F27–F30).

**Open questions**
- None (all information needed for development was in place); the GitHub Pages site has been enabled by the team lead in the repository Settings → Pages.

---

## Appendix: Version History

| Version | Date | Change |
| --- | --- | --- |
| v0.1 | 2026-12-16 | First draft of the plan (to be confirmed) |
| v0.2 | 2026-12-16 | Product name "Liyuan Circle" confirmed; division assigned to Gao Longqing, He Yudi, Zhang Yi, Deng Wenrui and Zeng Ziyu; GitHub under Gao Longqing's public account with Pages enabled; all optional features kept; visuals follow the dual-theme conventions of "Shiying" |
| v0.3 | 2026-12-16 | Five-member list and student IDs confirmed (E is Zeng Ziyu 2024150078); `checkin.js` assigned to A and the 28-day check-in calendar on the Discover page to Zeng Ziyu; only GitHub usernames left open |
| v0.4 | 2026-12-16 | Core-module reassignment: Zeng Ziyu (C) leads "Post publishing and details" + shared-layer technical co-maintenance (about 25% workload); Zhang Yi (E) moves to the Discover page and admin console; branches, demo script, schedule and report division updated accordingly |
| v0.5 | 2026-12-16 | All GitHub usernames confirmed (`@Gaolongqing`, `@heshao218`, `@awu123-create`, `@rainbow-dance`, `@toolate041`); CODEOWNERS completed; `main` ruleset `protect-main` enabled (PR 1 approval + CI `check` + Squash only) with Code Owner review; merge rhythm updated |
| v0.6 | 2026-12-17 | PR rules aligned with the Software Engineering project "Shiying": 0 required approvals, authors merge after self-testing and CI passes, Code Owner review changed to a non-blocking reminder; Merge commit / Squash / Rebase allowed, branches not deleted automatically; `docs/contributing.md` added and the PR template reduced to "changes / self-test results / interfaces and configuration" |
| v0.7 | 2026-12-30 | Schedule revised to the actual course timeline (classroom presentation 30 December afternoon, online submission deadline 31 December 23:59; the January dates in earlier drafts are obsolete); documentation file names and directory tree updated to the v2 layout; optional/required statuses finalised; translated to English |
