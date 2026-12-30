# Liyuan Circle · Five-Member Division and Acceptance Matrix

> Note on the v2 engineering base (2026-12-17): the project has migrated to Vite + ES Modules + IndexedDB; old paths in this document have been replaced with the new layout. See `README.md` and `docs/architecture.md` for run and check commands.

> Maintainer: Gao Longqing (A, team lead) | Last updated: 2026-12-30 (final statuses aligned with the group report Appendix A; schedule revised to the actual course timeline: classroom presentation on 30 December 2026 afternoon, online submission deadline 31 December 2026, 23:59)

**Student IDs**: Gao Longqing `2024150179` (A) | He Yudi `2024150081` (B) | Zeng Ziyu `2024150078` (C) | Deng Wenrui `2024150054` (D) | Zhang Yi `2024150149` (E)

---

## 1. Members and Modules at a Glance

| Code | Name | Student ID | GitHub | Role / module | Long-lived branch | Pages | Page CSS / JS |
|---|---|---|---|---|---|---|---|
| A | Gao Longqing (team lead) | 2024150179 | `@Gaolongqing` | Shared framework + home feed | `feat/feed` | `index.html` | `src/modules/feed/feed.css` `src/modules/feed/page.js` `src/modules/feed/checkin.js` `src/modules/feed/seen.js`; shared `src/styles/*`, `src/core/*`, `src/components/*` |
| B | He Yudi | 2024150081 | `@heshao218` | User system (register / login / password recovery) | `feat/auth` | `login.html` `register.html` `forgot.html` | `src/modules/auth/auth.css` `src/modules/auth/page.js` `src/modules/auth/data.js` `src/modules/auth/rules.js` `src/modules/auth/password.js` |
| C | Zeng Ziyu | 2024150078 | `@awu123-create` | Post publishing and details (core module: comments, topics, visibility) + shared-layer technical co-maintainer | `feat/publish` | `publish.html` `post.html` | `src/modules/post/publish.css` `src/modules/post/post.css` `src/modules/post/publish-page.js` `src/modules/post/detail-page.js` `src/modules/post/data.js` `src/modules/post/query.js` |
| D | Deng Wenrui | 2024150054 | `@rainbow-dance` | Profile and social relationships (follow / favourites / repost / album wall) | `feat/social` | `profile.html` `user.html` | `src/modules/social/profile.css` `src/modules/social/page.js` `src/modules/social/data.js` |
| E | Zhang Yi | 2024150149 | `@toolate041` | Discover page and admin console (search / topics / check-in calendar / admin) | `feat/discover-admin` | `discover.html` `admin.html` | `src/modules/discover-admin/discover.css` `src/modules/discover-admin/admin.css` `src/modules/discover-admin/discover-page.js` `src/modules/discover-admin/admin-page.js` `src/modules/discover-admin/discover-data.js` `src/modules/discover-admin/checkin-data.js` `src/modules/discover-admin/admin-data.js` |

**Shared assets (owner A, read-only for everyone else):**

| File | Purpose |
|---|---|
| `src/styles/tokens.css` | Dual-theme design tokens `--cl-*` |
| `src/styles/base.css` | Reset / typography / accessibility utilities |
| `src/styles/shell.css` | Shell + all shared components |
| `src/core/seed.js` | Seed data (8 users / 18 posts / 19 follows) |
| `src/core/` + `src/core/index.js` | Shared core (`storage.js` / `store-core.js` / `seed.js` + entry `src/core/index.js`; each module's `data.js` is maintained by its owner, and the public API and storage keys stay unchanged) |
| `src/components/` | Shared UI named exports (`mountShell` / `postCard` / `toast` / `modal` / `compressImage` / global event delegation), split by responsibility |
| `public/assets/` | Logo, 7 avatars, 17 seed images |
| `README.md`, `docs/*` | Documentation and specifications |
| `.github/*` | PR template, CODEOWNERS, CI checks |

> Each member **only modifies the HTML / page CSS / page JS / module `data.js` they own**. When the shared layer (`src/core/`, `src/components/`, `src/styles/`) needs a new interface or style, raise it in the group chat; A merges it into `main` and everyone else syncs with `git pull`.

---

## 2. Task Lists per Member (P1–P3, all completed)

> Status: every item listed below was implemented, integrated into `main` and verified on the final branch (commit `a9df7be`, 30 December 2026). All 30 items F01–F30 are implemented; see §3 for the per-item status.

### A · Gao Longqing (team lead) — shared framework + home feed

- **P0 (completed)**: repository setup; dual-theme tokens + anti-FOUC; full-width shell (expandable icon-rail sidebar, frosted-glass top bar, 4-entry bottom nav); component library; `src/core/*` shared core + 5 vertical modules' `data.js` assembled into 48 public interfaces (42 business + 6 base); `seed.js` (8 users / 18 posts / 19 follows / 31 comments); home feed (all/following tabs, latest/hottest sort, skeletons, IntersectionObserver infinite loading, guest welcome banner, marquee + NEW badges); right rail (check-in card / Hot picks Top 5 / Hot topics / Suggested follows); page skeletons and script placeholders; documentation and page template; CI running lint → check → test → test:browser → build.
- **P1 (completed)**: real-data integration (following feed, hot ranking), NEW badge regression, check-in card synced with E's Discover-page check-in, theme-switch regression, five-tier breakpoint walkthrough, shared-layer maintenance as requested by members.
- **P2 (completed)**: first-screen performance and visual polish (marquee, hover, transitions), empty/error states, main-branch integration and weekly merges, English localisation of the UI and demo data (PR #40–#41), tags v0.5 / v1.0 / v1.1.
- **P3 (completed)**: final regression (42/42 Node unit tests, 76/76 browser tests, build), report and screenshot review, classroom presentation on 30 December afternoon, submission package before 31 December 23:59.
- **Report highlights**: CSS custom-property dual themes and the FOUC inline script, CSS Grid/Flex full-width shell and responsiveness (icon rail expanding on hover + two independently scrolling columns + zoom-in tiers), REST-style async data layer with IndexedDB persistence (localStorage fallback), Vite + ES Module engineering, hot-score ranking, `IntersectionObserver` infinite loading, NEW badges and marquee motion.
- **Report screenshots (≥6)**: ① home in light theme (with shell and right rail) ② home in dark theme ③ guest welcome banner + login prompt when clicking like ④ Following vs All posts (logged in as u01) ⑤ hottest-first sorting and hot ranking ⑥ NEW badge + marquee after publishing a new post ⑦ 390px phone view (top bar + bottom nav) ⑧ check-in success toast.

### B · He Yudi — user system

- **Files**: `login.html`, `register.html`, `forgot.html`, `src/modules/auth/auth.css`, `src/modules/auth/page.js`, `src/modules/auth/data.js`, `src/modules/auth/rules.js`, `src/modules/auth/password.js`.
- **Tasks**:
  - Registration: student ID (5–20 letters or digits, unique), nickname (2–16 characters, unique), password (6–32 characters with letters + digits), confirm password, avatar (`compressImage` crop/compress), interest tags (up to 5, addable and removable); live validation field by field; on success the user is logged in automatically and redirected with `location.replace()` to a valid `next` or the home page.
  - Login: password visibility toggle, "Remember me (7 days)", safe `?next=` redirect (reusing the 7-page whitelist of `sanitizeNext`, up to 1024 characters), countdown notice after 5 consecutive failures locking the account for 5 minutes (the interface returns `lockedUntil`), and the ban reason shown when a banned account tries to log in.
  - Password recovery: student ID → new password → `store.resetPasswordByStudentId`; the page notes "Course demo only"; recovery links and the post-success login link keep carrying a valid `next`.
  - Page guards: when already logged in, visiting login/register/forgot is redirected by `mountShell({ access: 'guest' })` to a valid `next` or the home page; `next` is passed through between login, registration and recovery, and the forgot-password link on the login page can carry both `studentId` and `next`.
- **Report highlights**: form validation and error-state management, `crypto.subtle` salted SHA-256 with a pure-JS fallback, `localStorage / sessionStorage` session strategy and "remember me", login-failure lockout state machine, canvas avatar cropping.
- **Report screenshots (≥6)**: ① empty registration form ② duplicate student ID / weak password error hints ③ avatar crop or preview ④ registration success landing on the home page (avatar at top right) ⑤ login page with remember me checked + password visibility toggle ⑥ lockout notice after 5 consecutive failures ⑦ password reset success ⑧ visiting login.html while logged in redirects to the home page.

### C · Zeng Ziyu (2024150078) — post publishing and details (core module + shared-layer technical co-maintainer)

- **Files**: `publish.html`, `post.html`, `src/modules/post/publish.css`, `src/modules/post/post.css`, `src/modules/post/publish-page.js`, `src/modules/post/detail-page.js`, `src/modules/post/data.js`, `src/modules/post/query.js`.
- **Tasks**:
  - Publish page (login guard → `login.html?next=publish.html`): content ≤1000 characters with a live counter; topic selector adding up to 5 topic chips (a separate `topics` field, not parsed from the content); visibility scope (public / mutual followers only / only me); multi-image upload of 1–9 images (`<input type="file" multiple accept="image/*">`, each compressed with `compressImage`, retry/remove on failure), adding images by link (the `<img>` onerror fallback is handled globally in `shell.js`), drag-to-reorder, set as cover (`coverIndex`); draft auto-save (`store.saveDraft(currentUser().id, draft)`) and restore; after `createPost` succeeds, jump to `post.html?id=`.
  - Edit mode `publish.html?id=`: prefill and `updatePost` (author only; taken-down posts cannot be edited).
  - Detail page `post.html?id=`: `getPost(id)` shows the full text / large images (click to zoom in an overlay) / topics / time / visibility; empty states for no permission or missing post; the author sees "Edit / Delete", administrators see "Take down / Restore"; comment list (including image-comment thumbnails), posting comments (text + emoji inserted at the cursor + one local image, ≤150 characters with an image, Ctrl/Cmd+Enter to submit), deleting comments by permission with keyboard focus management; like / favourite / repost work directly through `data-action="like|favorite|repost"` + `data-id` (already delegated globally in `shell.js`). `getPost` returns `liked / favorited / reposted / canEdit / canDelete / canView / canInteract` at the top level; taken-down posts can only be reviewed, restored or deleted by administrators.
  - Verify delete, like, favourite and comment-count display on home cards (the base was provided in P0; C handled regression and bug fixes).
- **Report highlights**: multi-image compression pipeline (FileReader → Image → canvas → `toDataURL`), nine-grid CSS Grid 1/2/3+/4 layouts, array reordering for cover and order, visibility model and filtering, drafts and auto-restore, image comments.
- **Report screenshots (≥6)**: ① empty publish page (with 0/1000 counter) ② nine-grid thumbnails and cover badge after uploading 3 images ③ image link added successfully ④ topic selector chips + visibility selection ⑤ publishing jumps to the detail page ⑥ detail comment area with an image comment ⑦ "Edited" shown after editing a post ⑧ delete confirmation dialog.

### D · Deng Wenrui — profile and social relationships

- **Files**: `profile.html`, `user.html`, `src/modules/social/profile.css`, `src/modules/social/page.js`, `src/modules/social/data.js`.
- **Tasks**:
  - Profile page (login guard → `login.html?next=profile.html`): profile card (xl avatar, nickname, student ID, bio, tags, following/follower counts, last active time, visit count `visitCount`); calls `store.touchVisit()` on entry; "Edit profile" dialog (nickname / avatar / bio / tags via `updateProfile`, synced site-wide); "Change password" form (`changePassword`); tabs: My posts (`scope:'self'`) / My favourites (`scope:'favorites'`, supports direct `?tab=favorites`, which the home sidebar "My favorites" links to) / My album (all images from own posts in a thumbnail grid).
  - User profile `user.html?id=`: `getUser(id)` + `getFollowStats(id)` + `listPosts({scope:'user', userId:id})`; calls `store.visitUser(id)` on entry to add a visit for the visited user (guests may call it too; self-visits are not counted again and emit no local `change`); three-state follow button (Follow / Following / Mutual, `follow / unfollow`, optimistic count update with rollback on failure); guests clicking follow get `requireLogin`; following/follower list dialogs (`getFollowing / getFollowers`); visiting one's own `user.html?id=` redirects to `profile.html`.
  - Optional F24: favourites and reposts (the repost button `data-action="repost"` is wired by C on the detail page; reposts only record the `reposts` relationship and generate no separate quote card; D handles the display on the profile/user pages and the favourites list); optional F25: direct-message drawer (**UI only**: conversation list + input box + the notice "Demo version, sending is not connected yet", writing nothing to the data layer).
- **Report highlights**: follow-relationship data model and mutual-follow detection, optimistic three-state button with rollback, following-feed filtering, multi-page sync after profile edits, album wall and favourites list, UI-only design of the DM drawer.
- **Report screenshots (≥6)**: ① profile card + tags ② edit-profile dialog ③ top bar and home page synced after saving a new nickname ④ My favourites tab (u01 has favourited p02/p07) ⑤ My album wall ⑥ user profile (u02) three-state follow button ⑦ follower count +1 and following list dialog after following ⑧ the followed user's post appearing in the Following tab.

### E · Zhang Yi (2024150149) — Discover page and admin console

- **Files**: `discover.html`, `admin.html`, `src/modules/discover-admin/discover.css`, `src/modules/discover-admin/admin.css`, `src/modules/discover-admin/discover-page.js`, `src/modules/discover-admin/admin-page.js`, `src/modules/discover-admin/discover-data.js`, `src/modules/discover-admin/checkin-data.js`, `src/modules/discover-admin/admin-data.js`.
- **Tasks**:
  - Discover page (read-only for guests): reads `?q=` / `?topic=`; search input debounced at 300ms calling `store.search(keyword)` (returns `posts / users / topics`), keywords highlighted in results (escape with `esc` first, then wrap in `<mark>`); sort switch (latest / hottest); hot-topic chip filtering; user result cards; 28-day check-in calendar and streak (`getCheckin` / `checkin`).
  - Admin console (role guard: guests → `login.html?next=admin.html`; students → no-permission empty state; administrator `admin / Campus@2027`): overview cards (`adminStats()`; post metrics count only live content, `latestUsers` excludes the administrator); user management (`listUsers({keyword})` returns `items / total / studentTotal` and keeps the administrator row; `banUser(id, reason, days)` accepts an integer 1–3650 days or omitted / `null` for permanent (`until: 0` internally); `unbanUser`; `resetUserProfile`; dangerous actions use `confirmDialog`; the administrator account cannot be operated on); post management (`listPosts({scope:'all', includeHidden:true})`, `takeDownPost`, `restorePost`, both confirmed); the "Reset demo data" button (`resetDemo()` + confirmation).
  - Optional F29 interest recommendations: recommended users (`getRecommendedUsers`) and posts recommended by topic/tag overlap on the Discover page.
- **Report highlights**: search debounce and highlighting (escape order for XSS safety), multi-condition filter state management, check-in streak and calendar calculation, role guards and no-permission states, ban/reset/take-down confirmations, admin overview consistency, resetting demo data.
- **Report screenshots (≥6)**: ① Discover search for "library" with highlighted results ② topic filter `?topic=Citywalk` ③ hottest sort comparison ④ 28-day check-in calendar + streak ⑤ admin overview ⑥ user management list + ban dialog (7 days) ⑦ login failure notice for a banned account ⑧ a taken-down post invisible on the home page but restorable in the admin console ⑨ reset demo data confirmation.

---

## 3. F01–F30 Acceptance Matrix

> Legend: ✅ Implemented and verified on the final `main` branch (commit `a9df7be`, 30 December 2026). Every item below was re-checked against the running application, the automated tests and the screenshots used in the report.

| ID | Function | Level | Owner | Final status | Acceptance criterion |
|---|---|---|---|---|---|
| F01 | Home page: site logo, navigation menu and latest post feed | Required | Gao Longqing | ✅ Shared shell + masonry feed on `index.html` (18 seed posts; All/Following tabs, Latest/Hottest sort) | A guest sees the complete home page on first open without logging in |
| F02 | Guests can browse public posts but cannot comment or interact | Required | Gao Longqing | ✅ `listPosts` visibility filter + `requireLogin` prompt; guest clicks on like/comment/publish open the login prompt with a valid `next` and write no data | Liking or commenting as a guest opens the login prompt; clicking the shell publish entry leads to login with `next=publish.html` and writes no data |
| F03 | Unified visual style, clear layout and smooth interaction | Required | All members | ✅ Shared tokens/components across all 10 pages; breakpoint walkthrough from 390px to 3840px | Shared tokens/components site-wide; no horizontal scrolling at any of the five breakpoint tiers |
| F04 | Hot recommendations update dynamically with likes | Optional | Gao Longqing | ✅ Right-rail Hot picks Top 5 + `hotScore` formula, 250ms debounced refresh after a like | After liking a post and returning home, the hot ranking order changes according to the formula |
| F05 | New-content motion hints (marquee and NEW badge) | Optional | Gao Longqing | ✅ `sy_seen_at` cursor, NEW badges and latest-posts marquee | After publishing a new post, refreshing the home page shows the marquee and the NEW badge |
| F06 | Home page switch between "Following" and "All posts" | Required | Gao Longqing | ✅ Tab wired to `scope:'following'` | The two tabs show different results when logged in; guests clicking the Following tab are prompted to log in |
| F07 | Dual theme (light / dark / system) with anti-flash | Supporting | Gao Longqing | ✅ Inline anti-FOUC script on every page + sidebar/top-bar toggle; cross-tab sync through `storage` | Switching syncs all pages and both tabs instantly; refreshing does not flash white |
| F08 | Student-ID registration with validation and error hints | Required | He Yudi | ✅ `register.html` validates student ID format/duplicates, password strength and nickname length live | Live hints for student ID format/duplicates, password strength and nickname length |
| F09 | Avatar, nickname, bio and interest tags at registration | Required | He Yudi | ✅ 1:1 avatar crop upload, nickname/bio, up to 5 interest tags | Avatar upload crops 1:1; up to 5 tags, each selectable and removable |
| F10 | Login: remember me, password visibility, forgot password | Required | He Yudi | ✅ Remember me and password visibility on `login.html`; reset by student ID + new password on `forgot.html` | All three interactions work; remember me keeps the user logged in for 7 days |
| F11 | Salted password hashing and login-failure lockout | Recommended | He Yudi | ✅ 16-byte salt + SHA-256 (pure-JS fallback); 5 failures lock for 5 minutes | No plaintext password is found in storage; 5 consecutive failures lock login for 5 minutes |
| F12 | Publish image-and-text posts (upload or link) | Required | Zeng Ziyu | ✅ `createPost` with local upload (`compressImage`) and image links | Both sources publish successfully and appear on the home feed |
| F13 | 1–9 images, nine-grid layout, cover and reordering | Recommended | Zeng Ziyu | ✅ Up to 9 images, cover badge, move/remove/reorder; CSS Grid 1/2/3+/4 layouts | 1/2/3+ images lay out correctly; cover can be set and order changed |
| F14 | Like, comment and delete posts (author only) | Required | Zeng Ziyu (with A on the shared layer) | ✅ Home like/delete global delegation, detail comments, author-only delete with confirmation; admin take-down/restore | The delete button appears only on one's own posts and asks for confirmation; the detail page shows a not-found state after deletion |
| F15 | Detail page: full text, like count, comments and timestamps | Required | Zeng Ziyu | ✅ `post.html` shows full text/large images, topics, time, interactions, comments, and distinguishes the no-permission and taken-down states by `code` | Complete information when entering from the home page; comments shown chronologically and can be posted and deleted by permission |
| F16 | Topic tags (selector) | Optional | Zeng Ziyu | ✅ Selector writes the separate `topics` field (decoupled from the content); card chips link to `discover.html?topic=` | Topics can be added, and clicking one jumps to the matching topic on the Discover page |
| F17 | Visibility scope (public / friends / only me) | Optional | Zeng Ziyu | ✅ Data-layer filtering through `canViewPostIn` (verifiable with `p12` friends and `p17` private) | Switching accounts confirms correct filtering (guest / mutual follower / author) |
| F18 | Edit or withdraw posts | Optional | Zeng Ziyu | ✅ Edit mode `publish.html?id=`, `updatedAt`, and the "Edited" mark on cards | Only the author can edit; an edited post shows "Edited" |
| F19 | Comment emoji and image replies | Optional | Zeng Ziyu | ✅ Emoji panel inserted at the cursor and one compressed local image per comment | Comments may carry emoji or an image thumbnail; ≤300 characters without an image, ≤150 with one; image-only comments allowed |
| F20 | Visit another user's homepage and browse public posts | Required | Deng Wenrui | ✅ `user.html?id=` loads the profile, stats and visible posts via `getUser` / `getFollowStats` / `listPosts({scope:'user'})` | `user.html?id=` renders correctly; invisible posts never appear |
| F21 | Follow / unfollow, follower and following counts, user's posts | Required | Deng Wenrui | ✅ Three-state follow button with optimistic counts and rollback; following/follower list dialogs | Counts update by +1 immediately after following and the button switches to "Following" |
| F22 | Profile page: view / edit profile and post history | Required | Deng Wenrui | ✅ Profile card, edit-profile and change-password dialogs, tabs for posts / favourites / album; same-account updates redraw only the shell and keep the search input without repeating `touchActive`; password change rotates the current session smoothly while old sessions become invalid | Nickname/avatar/bio changes sync site-wide; the shell is redrawn locally with the search input preserved; password change keeps the current session logged in |
| F23 | Last active time, visit counts and album wall | Optional | Deng Wenrui | ✅ `visitUser` / `touchVisit` / `visitCount` / `lastActiveAt`; visiting another user increments the count once and self-visits are idempotent; album wall collects images from own posts | Visiting another profile adds +1 visit without changing the target's active time; self-visits are idempotent; the album wall shows historical images |
| F24 | Favourites and reposts | Optional | Deng Wenrui | ✅ `toggleFavorite` / `repost` plus the card favourite button; favourites tab reachable via `?tab=favorites` | Favourites appear in the personal favourites list; reposts only record the repost relationship and generate no separate quote card |
| F25 | Direct messages (UI only) | Optional | Deng Wenrui | ✅ Demo DM drawer (conversation list + input box + read-only notice), writing nothing to the data layer | Opening the drawer shows the conversation list and input box; real sending is not required |
| F26 | Administrator: ban users, reset profiles | Required | Zhang Yi | ✅ `banUser` / `unbanUser` / `resetUserProfile` / `listUsers` with confirmation dialogs; the administrator account is protected | A banned user cannot log in and sees the reason; resetting a profile restores the defaults |
| F27 | Site-wide search (keyword / topic / sort / highlight) | Optional | Zhang Yi | ✅ `search()` returns posts/users/topics; 300ms debounce, escaped keyword highlighting, latest/hottest sort, topic filter; top-bar search points to `discover.html?q=` | Keywords are highlighted in results; sorting and filtering can be switched |
| F28 | Check-in (streak and calendar) | Optional | Zhang Yi (A provides the home card) | ✅ Data layer + home right-rail check-in card + 28-day calendar on the Discover page; duplicate, invalid and future dates are cleaned and de-duplicated | Once per day and only for oneself; duplicate, invalid and future dates are cleaned; streak and longest streak are correct |
| F29 | Interest recommendations (users / posts) | Optional | Zhang Yi | ✅ `getRecommendedUsers` (shared tags first, returns `commonTags` and a reason; excludes followed users, the administrator and actively banned users) and topic/tag-based post recommendations on the Discover page | Shared interest tags rank first; 3–5 recommendations are shown |
| F30 | Administrator post take-down and data overview | Optional | Zhang Yi | ✅ `adminStats` / `takeDownPost` / `restorePost` + `includeHidden`; activity metrics count only live posts | Taken-down posts are not shown on the home page; post, interaction and topic overviews count live content only, and the numbers recover after restoring |

**Summary**: 14 required items (F01 F02 F03 F06 F08 F09 F10 F12 F14 F15 F20 F21 F22 F26); 13 optional items (F04 F05 F16–F19 F23–F25 F27–F30, all implemented); 3 supporting/recommended items (F07 F11 F13). **All 30 items are implemented and verified.**

---

## 4. Schedule

| Phase | Dates | Goal | Milestone tag | Output |
|---|---|---|---|---|
| P0 Skeleton | 12/16 (Wed) – 12/20 (Sun) | Repository setup, shared layer, seed data, runnable home page, empty page shells, docs and collaboration configuration | `v0.1` | Runnable skeleton + first PR merged |
| P1 Core features | 12/21 (Mon) – 12/27 (Sun) | B/C/D/E finish their module bodies; A integrates the home page and maintains the shared layer | `v0.5` | All 14 required items demonstrable |
| P2 Optional features and polish | 12/28 (Mon) – 12/29 (Tue) | All 13 optional items; English localisation of the UI and demo data (PR #40–#41); error states, empty states, responsive walkthrough, performance | `v1.0` | Fully demonstrable + first-round screenshots |
| P3 Presentation and submission | 12/30 (Wed) – 12/31 (Thu) | Final regression, screenshot review, report and slides; classroom presentation on 12/30 afternoon; packaging and online submission before 12/31 23:59 | `v1.1` | Report + slides + source code + demo video |

> Weekly merge window: every Sunday at 21:00 members push their branches and open PRs; the team lead reviews and merges into `main` and tags the milestone (v0.1 / v0.5 / v1.0 / v1.1). The final integration was completed on the morning of 12/30, before the classroom presentation in the afternoon; the online submission closed on 12/31 at 23:59.

---

## 5. Collaboration Flow and Branch Rules

- **Branch model**: `main` is protected (changes enter only through PRs), with 5 long-lived feature branches:
  - `feat/feed` (Gao Longqing) · `feat/auth` (He Yudi) · `feat/publish` (Zeng Ziyu · core module) · `feat/social` (Deng Wenrui) · `feat/discover-admin` (Zhang Yi)
  - Each member commits only on their own branch, never pushes to `main` directly and does not touch files owned by others; cross-module changes are discussed first, and changes that must touch the shared layer are made by A.
- **Sync rhythm**: at the start of each day run `git pull origin main` → switch to your branch → `git merge main`; resolve conflicts by aligning with the relevant member first, never overwrite someone else's code.
- **Commit convention**: `type(scope): short description`, e.g. `feat(auth): remember me on the login page`, `fix(feed): fix empty state on the first screen of the following feed`, `docs(report): add screenshot notes for module B`; one commit does one thing.
- **PR flow** (aligned with `docs/contributing.md` of the Software Engineering project "Shiying"):
  1. Push the branch to GitHub → open a PR to `main` (the template auto-fills: changes / self-test results / interfaces and configuration);
  2. The author completes self-testing, resolves conflicts and blocking issues, and CI (`.github/workflows/ci.yml`) passes: ESLint, structural and boundary static checks, data-layer unit tests, Chromium browser tests and the production build (i.e. `npm run lint → check → test → test:browser → build`);
  3. **0 required approvals**: the author may merge after self-testing, resolving conflicts and confirming CI passes; members may invite others to review as needed (`CODEOWNERS` automatically requests a review from the matching module owner as a reminder, not a blocker); confirm with the team lead first for shared-layer changes;
  4. Merge commit / Squash / Rebase are all supported; source branches are not deleted automatically after merging (long-lived branches are kept), temporary sub-branches may be deleted manually, and milestone tags are created; members update their local `main` after merging.
- **CODEOWNERS**: `.github/CODEOWNERS` is complete for all members — shared layer / docs / `.github` belong to `@Gaolongqing`; B to `@heshao218`, C to `@awu123-create`, D to `@rainbow-dance`, E to `@toolate041`; PRs automatically request a review from the matching owner as a reminder, without blocking merges. See `docs/contributing.md` for the detailed rules.
- **Issue convention**: each module opens at least one Issue list (e.g. "B · User system TODO") breaking F08–F11 into checklists, which makes the process traceable for the report.
- **Demo data reset**: after logging in as administrator, click "Reset demo data" in the admin console (`store.resetDemo()`), or clear the site data (IndexedDB + Web Storage) and refresh.

---

## 6. Report and Screenshot Requirements

- **Form**: one consolidated English design report, `LiyuanCircle_GroupReport.docx` / `.pdf` (40 pages), built on the Shenzhen University answer-sheet template and including the signed integrity commitment page. Each member contributes a 6–8 page part for their own module (sections 2–6); section 1 (overall analysis and platform design) is shared, and sections 7–8 cover testing and the collaboration summary. A five-slide English presentation (one slide per member, with English speaker notes) and a 6-minute English demo video accompany the report.
- **Grading breakdown**: demo 70 points (feature completeness 40, interaction 10, visual 5, adaptation 5, collaboration 5, innovation 5) + report 30 points (overall analysis and platform design 5, personal module design and implementation 20, summary and reflection 5).
- **Suggested structure of each member's part**: ① module requirements and design ② HTML / CSS / JS design and implementation of the module ③ key implementation (core function logic, data flow, problems met and solved) ④ testing and result screenshots ⑤ collaboration process (PR / commit links) ⑥ summary and reflection.
- **Screenshots**: 24 interface screenshots (Fig. 1–24) are embedded in the report, four to five per module; they were checked one by one before submission.
- **Screenshot quality requirements (important)**: every screenshot used in the report must be checked one by one — whether the content proves exactly the function it is meant to prove, whether the account identity is right, whether the data matches the text, and whether any irrelevant private data, console errors or incomplete crops are visible; refresh to a clean state before capturing and reset the demo data with the administrator account when necessary.
- **Collaboration score (5 points) material**: GitHub repository link, each member's branches and PR records, Issue checklist completion, weekly merge tags, team division table.

---

## 7. Version History

| Date | Change |
|---|---|
| 2026-12-17 | First version: member list, student IDs and GitHub usernames confirmed; `main` ruleset and CODEOWNERS in effect; PR rules aligned with the Software Engineering project "Shiying" |
| 2026-12-30 | Final update: F01–F30 statuses set to the final implemented state (aligned with the report Appendix A); schedule revised to the actual course timeline (classroom presentation 30 December afternoon, online submission deadline 31 December 23:59); report and screenshot section updated to the delivered materials; translated to English |
