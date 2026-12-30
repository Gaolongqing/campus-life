# Liyuan Circle · Data Contract and Interface Reference

> Note on the v2 engineering base (2026-12-17): the project has migrated to Vite + ES Modules + IndexedDB; old paths in this document have been replaced with the new layout. See `README.md` and `docs/architecture.md` for run and check commands.

> Version: v0.2 (v2 engineering base) | Maintainer: Gao Longqing (A)
> Based on the source of `src/core/` and `src/modules/*/data.js`. **Everyone only calls `src/core/` and `src/components/` and never modifies them**; if a new interface is needed, raise it in the group chat, let the owner of the matching module implement it in their own `data.js`, and have A review the shared layer. See `docs/architecture.md` for layers and boundary rules.
>
> Convention: page modules use data interfaces through `import { store } from '../../core/index.js'` and import UI helpers by name from the matching files in `src/components/`; function names in this document are named exports. `window.SY.store` is kept only for compatibility debugging, components no longer provide `window.SY.ui`, and module code must not rely on the global `SY`.

---

## 1. Storage Locations and Keys

### 1.1 IndexedDB main database (default)

| Item | Value |
|---|---|
| Database name | `campus-life` (version 1) |
| Object store | `kv` |
| Key | `sy_db_v1` |
| Value | The whole database object: `{ users, posts, follows, checkins, meta }` (structured clone, no manual JSON serialisation) |
| Readers / writers | Only `src/core/store-core.js` through the `src/core/storage.js` adapter (pages go through `store.*`) |

> When IndexedDB is enabled for the first time, if a legacy `localStorage.sy_db_v1` is detected and IndexedDB is empty, the old data is migrated into IndexedDB automatically and the old key is removed; if the browser does not support IndexedDB or opening it fails, the app falls back to `localStorage.sy_db_v1`. The adapter in use can be checked with `store.storageMode()` (`'indexeddb'` / `'localStorage'`).

### 1.2 Web Storage (session and small synchronous preferences)

| Key | Content | Readers / writers |
|---|---|---|
| `sy_session` | Current session `{ userId, loginAt, remember }`; with `remember=true` it is stored in localStorage (7 days; `readSession()` checks `loginAt` and clears the session automatically when expired, treating the user as logged out), otherwise in sessionStorage (invalidated when the tab closes) | Only `src/core/store-core.js` (through the `src/core/storage.js` wrapper, `store.login / logout / currentUser`) |
| `sy_theme_preference` | `'light' \| 'dark' \| 'system'` | `src/components/theme.js` + the inline anti-FOUC script of each page (the latter must be inline to avoid a first-screen flash) |
| `sy_draft_<uid>` | Publish-page draft `{ content, images, coverIndex, topics, visibility, updatedAt }`; `images` stores only ready `{ src, kind }` entries, at most 9 valid addresses, normalised by the publish page on restore; `updatedAt` is metadata only and does not take part in the external-modification conflict fingerprint; when storage is insufficient it degrades to a text-only draft and clearly tells the user that images were not saved | `src/modules/post/data.js` (`publish-page.js` calls `store.saveDraft / getDraft / clearDraft`) |
| `sy_seen_at` | Timestamp of the last visit to the home page (used for NEW badges and the marquee) | `src/modules/feed/seen.js` (`feed/page.js` calls `getSeenAt / setSeenAt`) |

> All keys share the `sy_` prefix (following the key naming habit of the Software Engineering project "Shiying", which makes them easy to remember alongside the `--cl-` tokens: `sy_` is a legacy prefix and is not shown to users).

---

## 2. Data Model

### User

```js
{
  id: 'u01',                    // 'u_admin' or 'u' + random
  studentId: '2024150101',      // login account, unique; the administrator is 'admin'
  passwordHash: '<hex64>',      // sha256(salt + ':' + password), never returned
  salt: '<hex32>',              // 16-byte random salt, never returned
  nickname: 'Lin Xiaoman',      // 2–16 characters, unique
  avatar: 'assets/avatars/a01.jpg', // image address; empty string falls back to the initial colour block
  bio: 'School of Journalism & Communication · Photography Club | …',   // ≤120 characters
  tags: ['Photography', 'Citywalk'],   // ≤5, each ≤12 Unicode code points
  role: 'student' | 'admin',
  createdAt: 1765000000000,
  lastActiveAt: 1765000000000,
  visitCount: 9,
  banned: null | { active: true, reason: '…', until: 0 /* 0 = permanent */ },
  loginFail: { count: 0, lockedUntil: 0 },  // never returned
  sessionRevokedAt: 0                       // internal session revocation timestamp, never returned
}
```

Output always goes through `publicUser()` (which strips `passwordHash`, `salt`, `loginFail` and `sessionRevokedAt`). When a temporary ban expires, the output is normalised to `banned: null` in real time without rewriting the original ban record in the database.

`tags` and `topics` share `src/core/words.js`: split on whitespace, ASCII and Chinese commas, the enumeration comma, semicolons and `# / ＃`; de-duplicated case-insensitively; at most 5. The registration page parses and validates with the same rules and rejects a single tag longer than 12 Unicode code points on the page; the data layer still truncates to the first 12 code points as a fallback for direct programmatic calls.

Topics on the publish page are a separate field maintained by the topic selector and are not parsed from the content: the page rejects input containing whitespace, commas, the enumeration comma, semicolons or `#`, rejects a single topic longer than 12 Unicode code points in the same way, and allows at most 5; on submit a `topics` array is passed, and the data layer still normalises it with the rules above as a fallback.

### Post

```js
{
  id: 'p01',
  authorId: 'u01',
  content: 'Post text, ≤1000 characters, may be empty (image-only post)',
  images: [{ src: 'assets/seed/s02.jpg', kind: 'upload' | 'link' }], // ≤9 images
  coverIndex: 0,                // cover index (placed first when the card is displayed)
  topics: ['CampusSunset'],     // ≤5; without #
  visibility: 'public' | 'friends' | 'private',
  createdAt, updatedAt,
  likes: ['u02'],               // array of user ids
  favorites: ['u04'],
  reposts: [{ userId: 'u02', createdAt: 0 }],
  comments: [{ id: 'c_p01_1', authorId: 'u02', content: '…', image: '', createdAt: 0 }],
  status: 'normal' | 'taken_down',
  takedownReason?: '…'          // present only when taken down
}
```

`images[].src` accepts only three sources, otherwise the interface rejects it:
- `data:image/(png|jpeg|webp|gif);base64,…` (dataURL of a compressed local upload)
- starting with `http://` or `https://` (image link)
- starting with `assets/` or `/assets/` (seed image in the repository)

### Follow / Checkin

```js
Follow  { followerId, followeeId, createdAt }
checkins: { 'u01': ['2026-12-16', '2026-12-15'] }   // db.checkins, de-duplicated by day key
```

### Session

```js
{ userId: 'u01', loginAt: 0, remember: false }
```

---

## 3. Visibility Rules

| visibility | Who can see it |
|---|---|
| `public` | Everyone (including guests) |
| `friends` | The author + users who **mutually follow** the author |
| `private` | The author only |

- `status === 'taken_down'`: visible to administrators only (`getPost` lets administrators through; ordinary users and guests treat it as invisible); `listPosts` filters it out by default, and administrators must pass `includeHidden: true` to get it. A taken-down post can only be viewed, restored or deleted by an administrator; even the author cannot delete it while it is under review.
- In `getPost` an administrator can review every status and visibility scope, but review permission does not include ordinary social interactions; liking, favouriting, reposting or commenting on someone else's private or taken-down post is still blocked by ordinary visibility and normal-status checks, and editing remains restricted to the author.
- When `viewerId` is passed explicitly it must be a non-empty string matching the current valid session, otherwise it degrades to guest; `null` explicitly means guest, and it cannot be used to impersonate another user or an administrator.
- The following ordinary visibility read interfaces all have filtering built in; the page layer neither needs nor should assemble its own visibility checks:

```js
// internal implementation in src/core/* (read-only reference)
if (post.visibility === 'private') return viewerId === post.authorId;
if (post.visibility === 'friends') {
  if (!viewerId) return false;
  if (viewerId === post.authorId) return true;
  return isMutualIn(db, viewerId, post.authorId);
}
return true;
```

---

## 4. Interface Conventions

- Every interface that modifies data returns `{ ok: true, ...data }` or `{ ok: false, error: '<message>' }` (messages are English strings shown in the UI).
- Every asynchronous interface returns a Promise; `listPosts / search / adminStats / relationship lists / check-in / login and registration` and so on can all be awaited.
- Page entries must `await store.ready()` before calling synchronous interfaces such as `store.currentUser()` / `mountShell()`; `store.ready()` can be called repeatedly and returns `Promise<void>` (resolving to `undefined` on success and rejecting when initialisation fails), never handing the internal database object to the caller; business data is read and written only through `store.*`.
- The current logged-in user is `store.currentUser()` (returns a `publicUser` or `null`); when the `viewerId` parameter is omitted it defaults to the current session.
- Pages do not need to check "logged in?" first — the data layer returns `{ ok: false, error: 'Please log in first' }` (or a more specific message such as `'Log in to like posts'`); for interaction it is better to call `requireLogin('message', { next? })` first to show a login prompt. `next` must pass the 7-page whitelist of `sanitizeNext()`, and `loginHref(target?)` builds the login link.

### 4.1 Events

| Interface | Description |
|---|---|
| `store.on(evt, fn)` | Subscribes to an event and returns an unsubscribe function. Events: `'change'` (any data change), `'auth'` (repeatable notification that the identity may have changed, payload `{user}`; subscribers re-read `currentUser()` and must be idempotent), `'storage-error'` (write failed) |
| `store.off(evt, fn)` | Unsubscribes |

> Pages do not share memory, so **state across pages always relies on IndexedDB (or the localStorage fallback) plus re-reading**; for in-page coordination listen to `'change'` and debounce yourself, and every page initialisation starts with `await store.ready()`. When BroadcastChannel is available, `db-sync / auth-sync` drive real-time synchronisation, while `storage / focus / visibilitychange` only mark the revision as stale; only when BroadcastChannel is unavailable do those events fall back to scheduling a remote refresh. The shell uses `store.currentUser()` as the single source of truth for identity: a profile change on the same account only redraws parts of the shell; an identity or role change closes dialogs and menus first, then redirects, refreshes or shows an in-place notice according to the page's access policy and dirty input. `profile` always redirects or refreshes immediately under the new identity, while `publish` and public pages only enter the in-place protection branch when there is unsent content.
>
> The delegated like, favourite, repost and delete operations only use their promises for the re-entrancy lock, login check, error toast and the existing success toast; busy uses `data-busy="1" + aria-disabled="true"` without setting the native `disabled`, so the original button stays focusable. On success they do not directly change like counts, selected states or remove cards, nor do they dispatch substitute DOM events. Liking only adds an `.is-bump` heartbeat class that survives this re-render and is cleared when the animation ends or times out. The final data state is always driven by the `store` `change` event: pages re-query and re-render. The home feed listens to both `auth / change`, synchronises the latest identity, guest banner and marquee, silently re-queries all currently loaded page windows and restores list focus, without clearing the existing list into skeletons. `active / visit / visit-user` do not refresh the home page, and `checkin` refreshes only the right rail.

### 4.2 Account and Profile

| Interface | Parameters | Returns / notes |
|---|---|---|
| `register(data)` | `{ studentId, password, nickname, avatar?, bio?, tags? }` | `{ ok, user }`. Validation: student ID 5–20 letters or digits and unique; password 6–32 characters containing both letters and digits; nickname 2–16 characters and unique (case-insensitive). On success the user is **logged in automatically** (remember=false) |
| `login(data)` | `{ studentId, password, remember? }` | `{ ok, user }`. Errors: `'Incorrect student ID or password (N attempts left)'` / `'Five failed attempts in a row. The account is locked for 5 minutes'` (with `lockedUntil`) / `'Account banned: <reason>'` (with `banned: true`) |
| `logout()` | — | Clears the session and emits `auth` |
| `currentUser()` | — | `publicUser \| null` (a banned account is automatically treated as logged out) |
| `updateProfile(patch)` | `{ nickname?, avatar?, bio?, tags? }` | `{ ok, user }`. Validates field by field; if any field fails nothing takes effect |
| `changePassword(oldPassword, newPassword)` | — | `{ ok }`, checks the old password and the new-password rules; on success it rotates the current session in this tab and sibling tabs and revokes earlier old sessions |
| `resetPasswordByStudentId(studentId, newPassword)` | — | `{ ok, user }`, clears the login-failure lockout and revokes the account's old sessions after resetting; the administrator account and actively banned accounts are rejected; other accounts' sessions are unaffected |
| `getUser(id)` | — | `publicUser \| null` (synchronous, belongs to `social/data.js`) |
| `touchActive()` | Current logged-in user | Synchronous, updates `lastActiveAt` (called automatically by `mountShell` when it first grants access; not called again on session-sync redraws) |
| `touchVisit()` | Current logged-in user | Synchronous, `visitCount++` (called when `profile.html` is entered; only increments your own count; belongs to `social/data.js`) |
| `visitUser(targetId)` | Any visitor (guest or logged in) | `{ ok, visitCount }`, asynchronous, belongs to `social/data.js`; visiting someone else does `visitCount++`, a self-visit does not increment again or bump the revision; does not modify the target's `lastActiveAt`, and the local silent commit emits no `change`; an invalid ID or missing user returns `{ ok:false, error }` |

### 4.3 Posts

| Interface | Parameters | Returns / notes |
|---|---|---|
| `listPosts(opts)` | `{ scope = 'all' \| 'following' \| 'self' \| 'user' \| 'favorites', userId?, viewerId?, keyword?, topic?, sort = 'latest' \| 'hot', page = 1, size = 6, includeHidden? }` | `{ ok, items, total, hasMore, page, size }`. `items[i]` already carries `author` (publicUser) and `hotScore`. An unknown `scope` returns an error; querying `following / self / favorites` while logged out returns an empty page; `scope='user'` requires a non-empty `userId`; an explicit non-empty topic that normalises to empty returns an empty list instead of falling back to the whole site; pagination accepts only complete positive integers, and `size` is at most 50 |
| `getPost(id, viewerId?)` | — | `{ ok, post, author, liked, favorited, reposted, canEdit, canDelete, canView, canInteract }`; `post.comments[i]` carries `author`. `canInteract` says whether the current viewer may perform ordinary social interactions on the post (`true` when it is live and visible to the viewer, including public posts for guests; `false` when an administrator reviews someone else's private or taken-down post), and the detail page switches between the interactive area and a read-only area accordingly. Administrators can review every status; authors can edit only live posts, and only administrators can delete taken-down posts. Failures return `{ ok:false, error, code }`: `code` is `'POST_NOT_FOUND'` (missing or deleted), `'POST_TAKEN_DOWN'` (taken down and viewer is not an administrator, with `forbidden: true`), `'POST_FORBIDDEN'` (not allowed to view, with `forbidden: true`) |
| `createPost(data)` | `{ content, images?, topics?, visibility?, coverIndex?, expectedAuthorId? }` | `{ ok, post }`. Content and images cannot both be empty; images ≤9, content ≤1000, topics ≤5. Rolls back when storage is full |
| `updatePost(id, patch)` | Author only | `{ ok, post }`; `patch` may contain `content/images/topics/visibility/coverIndex`. Taken-down posts cannot be edited |
| `deletePost(id)` | Live post: author or administrator; taken-down post: administrator only | `{ ok, id }`; cascades the deletion of comments / likes / favourites (all stored on the post) |
| `toggleLike(id)` | Logged in | `{ ok, liked, likeCount }` |
| `toggleFavorite(id)` | Logged in | `{ ok, favorited, favoriteCount }` |
| `repost(id)` | Logged in | Toggle repost `{ ok, reposted, repostCount }` |
| `addComment(id, content, image?, expectedAuthorId?)` | Logged in; `content` ≤300 characters; with an image `content` ≤150 characters; text and image cannot both be empty | `{ ok, comment, commentCount }` (`comment.author` is attached) |
| `deleteComment(postId, commentId)` | Live post: comment author / post author / administrator; taken-down post: administrator only | `{ ok, commentCount }` |

The optional `data.expectedAuthorId` of `createPost` and the optional 4th parameter `expectedAuthorId` of `addComment` guarantee attribution inside the submit window: the page passes `store.currentUser().id` at the moment of clicking submit, and the data layer compares it with `currentUserRaw(db).id` inside the write transaction; on mismatch it returns `{ ok:false, error:'Your account changed, please submit again' }` and writes nothing. Only the user id is compared, not `loginAt`; omitting the parameter keeps the original behaviour, so existing callers need no change.

**Hot formula** (used by `sort: 'hot'` in `listPosts` and by `getHotTopics`):

```
hotScore = (likes×3 + comments×4 + favorites×2 + reposts×2) / √(ageHours + 2)
```

`ageHours` is `(now - createdAt) / 3600000`, never less than 0; `items[i].hotScore` is rounded to two decimals.

### 4.4 Social Relationships

| Interface | Parameters | Returns / notes |
|---|---|---|
| `follow(targetId)` | Logged in, cannot follow yourself | `{ ok, following: true }` (idempotent) |
| `unfollow(targetId)` | Logged in; like `follow`, requires a non-empty string and trims it first | `{ ok, following: false }` (idempotent); an empty target or logged-out caller returns an explicit failure |
| `isFollowing(targetId, viewerId?)` | Synchronous | `boolean` |
| `getFollowStats(userId)` | — | `{ ok, following, followers, isFollowing, isMutual }` (`isFollowing/isMutual` are relative to the current logged-in user) |
| `getFollowers(userId)` | — | `{ ok, items, total }`, `items` is an array of publicUser |
| `getFollowing(userId)` | — | Same as above |
| `getRecommendedUsers(limit = 3)` | — | `{ ok, items }`; excludes yourself, users already followed, the administrator and actively banned users; deterministic ordering by shared interest tags, mutual-follow and follower score, activity time and ID; carries `followerCount`, de-duplicated `commonTags` that keep their original display form, and `reason` (shared interests first); an invalid `limit` falls back to 3, maximum 20 |

### 4.5 Search / Topics / Check-in / Statistics

| Interface | Parameters | Returns / notes |
|---|---|---|
| `search(keyword, opts?)` | `opts: { sort?, page?, size?, viewerId? }` | `{ ok, posts: { items, total, hasMore, … }, users: publicUser[], topics: [{topic,count}] }`; user results exclude the administrator and actively banned users, and return after an unban |
| `getHotTopics(limit = 6)` | — | `{ ok, items: [{ topic, count }] }`, counts only public, normal posts |
| `checkin(userId?)` | Must be logged in; omit it or pass your own ID string | `{ ok, already, today, checkedToday, streak, total, longest }`; proxy check-ins, empty values, non-strings and event objects are all rejected; repeated check-ins on the same day are idempotent, and both check-in and statistics clean duplicate, invalid and future dates |
| `getCheckin(userId?)` | Omitted = current user; a guest with no argument gets a 28-day empty calendar and all-zero statistics; passing an argument is limited to yourself | `{ ok, checkedToday, streak, total, longest, today, calendar: [{ date, day, checked, isToday } ×28] }` |
| `listUsers({ keyword? })` | Administrator only, belongs to `discover-admin/admin-data.js` | `{ ok, items, total, studentTotal }`; keeps the administrator row; `studentTotal` is the number of students in the filtered result; an expired temporary ban is output as `banned:null` |
| `banUser(userId, reason, days)` | Administrator only; omitted or `days === null` = permanent ban; a temporary ban must be an integer 1–3650, numeric strings such as `'7'` are accepted and converted with `Number`; `0`, negative numbers, decimals, empty strings, booleans, non-finite numbers, non-numeric strings and anything above 3650 return `'Invalid ban duration'` without writing to the database or bumping the revision | `{ ok, user }`; the administrator cannot be operated on; a permanent ban still writes `banned.until = 0` internally; a blank reason falls back to `'violation of community guidelines'`; on success the account's old sessions are revoked |
| `unbanUser(userId)` | Administrator only | `{ ok, user }`, idempotent with no commit when the user is not banned |
| `resetUserProfile(userId)` | Administrator only | Clears avatar, bio and tags; the administrator cannot be operated on |
| `adminStats()` | Administrator only | `{ ok, stats: { users, bannedUsers, activeUsers, posts, hiddenPosts, todayPosts, comments, likes, favorites, reposts, checkins, topics }, latestUsers, latestPosts }`; user statistics exclude the administrator; post activity metrics count only live posts, and topics count only normal public posts; `checkins` accumulates only valid unique dates of existing students; `latestUsers` lists students only, while `latestPosts` includes taken-down posts |
| `takeDownPost(id, reason?)` | Administrator only | `{ ok, post }`, `status → 'taken_down'` |
| `restorePost(id)` | Administrator only | `{ ok, post }`, `status → 'normal'` |

### 4.6 Drafts / Reset

| Interface | Notes |
|---|---|
| `store.saveDraft(uid, draft)` | Synchronously writes `sy_draft_<uid>`; accepts only a non-empty string uid and a plain-object draft, passes the object through as given, and returns `false` if serialisation fails; the draft shape is `{ content, images, coverIndex, topics, visibility, updatedAt }`, where `images` holds only ready images as `{ src, kind }`, keeping at most 9 valid addresses, and the publish page normalises on restore; `updatedAt` does not take part in the conflict fingerprint; when capacity is insufficient and images are present, the publish page degrades to a text-only draft with the same `updatedAt` and tells the user that images were not saved |
| `store.getDraft(uid)` | Synchronously reads a plain object, returning `null` when there is no draft; corrupted JSON, arrays or scalar garbage are cleared automatically and `null` is returned; the result is passed through as-is, and legacy formats and image cleaning are handled by the publish page |
| `store.clearDraft(uid)` | Synchronous delete; returns `true` for a valid uid and `false` for an invalid one |
| `store.resetDemo()` | Asynchronously restores the 8 seed accounts, 18 posts and 19 follow relationships and writes them back to IndexedDB; clears `sy_seen_at` and all drafts; keeps sessions that are still valid (returns a Promise) |

---

## 5. Seed Data Overview (restored after reset)

- **Accounts (8, all with the password `Campus@2027`)**

| userId | Student ID | Nickname | Role | Avatar |
|---|---|---|---|---|
| `u_admin` | `admin` | Administrator | admin | empty (initial colour block) |
| `u01` | `2024150101` | Lin Xiaoman | student | `assets/avatars/a01.jpg` |
| `u02` | `2024150102` | Chen Yu | student | `assets/avatars/a02.jpg` |
| `u03` | `2024150103` | Zhou Yuan | student | `assets/avatars/a06.jpg` |
| `u04` | `2024150104` | Xu Zhixia | student | `assets/avatars/a04.jpg` |
| `u05` | `2024150105` | Liang Yiming | student | `assets/avatars/a05.jpg` |
| `u06` | `2024150106` | Su He | student | `assets/avatars/a07.jpg` |
| `u07` | `2024150107` | Gu Bei | student | `assets/avatars/a03.jpg` |

- **Posts (18, `p01`–`p18`)**: all on campus-life themes; `p07`, `p14` and `p16` are text-only; `p02`, `p09` and `p13` are multi-image; `p12` is `friends` (posted by u04, visible to mutual followers); `p17` is `private` (posted by u02, visible to the author only). Images come from `assets/seed/s01.jpg`–`s17.jpg`.
- **Follow relationships (19)**: 7 mutual pairs (u01-u02, u01-u03, u01-u04, u01-u06, u02-u04, u03-u06, u04-u07). Therefore, when `u01` is logged in, the friends-only post `p12` is visible, while guests and other non-mutual users cannot see it.
- **Check-ins**: initially empty; counting starts from day 1 after the first check-in.
- The seed password hashes were computed offline in advance as `sha256(salt + ':' + 'Campus@2027')` (`passwordHash` + `salt` in `src/core/seed.js`); logging in with `Campus@2027` verifies that `hashPassword()` matches the seed data.

---

## 6. Security and Coding Conventions

1. **XSS**: all user input must pass through `esc()` (which escapes `& < > " '`) before being concatenated into HTML, or use `textContent`. Never assign `innerHTML = user input` directly.
2. **Image addresses**: `<img src>` accepts only the three sources defined in §4.3 (validated by `normalizeImageSrc()` in `src/core/store-core.js`); the rendering layer filters whitespace, backslashes and `..` path segments again, normalises `/assets/...` and `./assets/...` to `assets/...`, and turns invalid addresses into an initial avatar or no image. Every `<img>` has the global `error` fallback placeholder attached.
3. **Passwords**: the page layer only passes the `password` string into the interface; plaintext passwords and hashes must never be printed, stored or echoed anywhere.
4. **IDs**: new record ids are generated by `src/core/` (`p_xxx` / `c_xxx` / `u_xxx`); pages must not invent ids themselves.
5. **Time**: millisecond timestamps throughout; display with `timeAgo(ts)` or `formatDateTime(ts)`. An invalid date shows "Unknown time"; post cards do not output `datetime`, and show "Edited" only when both creation and update times are valid and differ by more than 5 seconds.
6. **Capacity**: the main database lives in IndexedDB (capacity far larger than localStorage, though browsers may still enforce a per-site quota), about 5MB when falling back to localStorage; `createPost/updatePost/addComment` return `{ok:false, error}` and roll back when storage is full, so uploaded images must still go through `compressImage(file, { maxSide: 1080, quality: 0.78 })`.
7. **Disclaimer**: this is a pure front-end demo project — data lives only in the current browser; changing browsers or clearing site data resets it; the administrator's "Reset demo data" also resets everything in one click.

---

## 7. Page Permission Matrix (as implemented)

| Page | Guest | Student | Administrator | When not logged in |
|---|---|---|---|---|
| `index.html` | Read-only + guest welcome banner | ✓ | ✓ | — |
| `discover.html` | Read-only | ✓ | ✓ | — |
| `post.html?id=` | Public posts only | By visibility scope | Everything, including taken-down | Public posts are viewable directly; interaction prompts login |
| `user.html?id=` | Public content only | By visibility scope | ✓ | Viewable; following prompts login |
| `login.html` / `register.html` / `forgot.html` | ✓ | Redirects to a valid `next` or the home page when already logged in | Redirects to a valid `next` or the home page when already logged in | Direct access |
| `publish.html` | ✗ | ✓ | ✓ | `login.html?next=publish.html` |
| `profile.html` | ✗ | ✓ (own profile only) | ✓ (own profile only) | `login.html?next=profile.html` |
| `admin.html` | ✗ | ✗ (no-permission empty state) | ✓ | `login.html?next=admin.html` |

> Page entries must first `await store.ready()` to finish loading IndexedDB, then call `const shell = mountShell({ active: 'xxx' })`; if `!shell.canAccess`, stop business initialisation. `access` can be overridden explicitly and is otherwise derived from `data-page`. The shell handles the theme, the first `touchActive()`, global event delegation and cross-page session synchronisation.
>
> Auth pages chain login, registration and password-recovery links through `?next=`; both login and registration redirect back with `location.replace(currentAuthNext() || 'index.html')`. `next` only accepts `index.html / publish.html / post.html / profile.html / user.html / discover.html / admin.html` plus their query strings and anchors, rejecting auth pages, external addresses, directory traversal, unknown pages and input longer than 1024 characters. A bare `index.html` omits `next`, while a home page with a query or anchor keeps its parameters.
