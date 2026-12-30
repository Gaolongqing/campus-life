# Liyuan Circle · Design Specification (Design Spec v1.0)

> Note on the v2 engineering base (2026-12-17): the project has migrated to Vite + ES Modules + IndexedDB; old paths in this document have been replaced with the new layout. See `README.md` and `docs/architecture.md` for run and check commands.

> Follows the dual-theme visual system and component conventions of the Software Engineering project "Shiying" v3.0, with **all code rewritten from scratch in native HTML5 + CSS3 + JS**; the token prefix is changed uniformly from `--sy-` to `--cl-`.
> Maintainer: Gao Longqing (A). Any change to `src/styles/tokens.css`, `base.css` or `shell.css` must be merged by A.

---

## 1. Visual Tone

- **Dual themes**: light **Porcelain Sunlight** (warm-white paper with coral-red accents) / dark **Obsidian Studio** (obsidian black with soft coral).
- **Brand colours**: coral red `#e0483e` (dark `#f06457`), matching the "coral aperture shutter dot" of the logo; secondary amber gold `#b87a14` / `#e6a93b`.
- **Character**: restrained whitespace, soft large radii of 16/22px, light shadows, `cubic-bezier(0.22, 1, 0.36, 1)` easing, no flashy decoration.
- **Typography**: `SF Pro Text / Display → PingFang SC → HarmonyOS Sans SC → Noto Sans SC`; numerals always use `font-variant-numeric: tabular-nums`; the body of text-only posts uses a serif face (`Noto Serif SC`) on the `--cl-surface-paper` paper background, echoing the text-card feel of "Shiying".

---

## 2. Design Tokens (`src/styles/tokens.css`)

### Colours

| Token | Light | Dark | Purpose |
|---|---|---|---|
| `--cl-bg` | `#f7f7f5` | `#111113` | Page background |
| `--cl-surface` | `#ffffff` | `#1a1a1e` | Cards, sidebar, top bar |
| `--cl-surface-elevated` | `#ffffff` | `#232328` | Dropdown menus, floating layers |
| `--cl-surface-muted` | `#f2f2ef` | `#222227` | Inputs, chips, hover background |
| `--cl-surface-paper` | `#fbfaf7` | `#1c1b19` | Paper background of text-only posts |
| `--cl-border` | `rgba(24,24,27,.08)` | `rgba(255,255,255,.09)` | Standard borders |
| `--cl-border-strong` | `rgba(24,24,27,.14)` | `rgba(255,255,255,.16)` | Strong borders, hover |
| `--cl-ink` | `#18181b` | `#f5f5f7` | Primary text |
| `--cl-ink-2` | `#52525b` | `#a1a1aa` | Secondary text |
| `--cl-ink-3` | `#8e8e93` | `#71717a` | Muted text, placeholders |
| `--cl-primary` | `#e0483e` | `#f06457` | Primary buttons, active states, likes |
| `--cl-primary-soft` | 10% coral | 14% coral | Soft primary background |
| `--cl-gold` | `#b87a14` | `#e6a93b` | Favourites, check-in, #2 in the hot-topic ranking |
| `--cl-danger` | `#c81e2b` | `#ff6b72` | Delete, ban, errors |
| `--cl-success` | `#1f7a5c` | `#3ec497` | Success notices, checked in |
| `--cl-ink-btn` | `#18181b` | `#f5f5f7` | Inverted button / toast background |
| `--cl-ink-btn-ink` | `#ffffff` | `#18181b` | Inverted button text |
| `--cl-glass` | `rgba(255,255,255,.74)` | `rgba(26,26,30,.72)` | Frosted glass of top bar / bottom nav |
| `--cl-overlay` | `rgba(24,24,27,.44)` | `rgba(0,0,0,.58)` | Dialog backdrop |

### Radius / Motion / Sizing

| Category | Tokens |
|---|---|
| Radius | `--cl-radius-xs: 6px` `-sm: 10px` `-md: 16px` `-lg: 22px` `-pill: 999px` |
| Motion | `--cl-ease: cubic-bezier(0.22, 1, 0.36, 1)`; `--cl-dur-fast: 160ms`; `--cl-dur: 260ms` |
| Shadows | `--cl-shadow-sm` / `-md` / `-lg` |
| Layout | `--cl-sidebar-collapsed: 76px` (default icon rail; 68 / 60 / 56px in the zoomed-in tiers; hidden at ≤767px); `--cl-sidebar-expanded: 232px` (expanded width on hover / keyboard focus); `--cl-sidebar-w` alias of the current collapsed width; `--cl-topbar-h: 64px` (56px on phones); `--cl-content-max: 1280px`; `--cl-app-max: 1920px` (maximum design width of the desktop shell); `--cl-page-max` (maximum width of the content container on non-home pages, default = content-max); `--cl-rail-w: clamp(280px, 19vw, 360px)` (260 / 230 / 210px in the zoomed-in tiers; hidden at ≤899px); when the viewport is ≤1920px the shell fills the width, above 1920px it stays centred at 1920px |
| Layers | Top bar 40 / sidebar 50 / dropdown 60 / dialog 80 / toast 90 |

> **Never hard-code hex colours in page CSS** (except the six-colour avatar hash palette and SVG data URIs); always use `var(--cl-*)`, otherwise dark mode breaks.

---

## 3. Theme Switching

- Storage key: `sy_theme_preference`, values `light | dark | system` (default `system`).
- How it applies: `<html data-theme="light|dark">`, set uniformly by `applyTheme()` in `theme.js` / `mountShell()` in `shell.js`; **every page must keep the inline anti-FOUC script in `<head>`** (see `docs/page-template.html`), before all CSS.
- User entry points:
  - Desktop / tablet: theme button at the bottom of the sidebar (icon only when collapsed; shows the current mode icon + label after the sidebar expands on hover/focus);
  - Phone: theme icon button on the right of the top bar;
  - Click cycles: `light → dark → system`, with a live `prefers-color-scheme` listener; after listening to `storage`, a theme change in another tab is applied as well and the button state is refreshed.
- Acceptance: in both themes every page meets text contrast requirements, shows no white flash (FOUC), keeps the choice after refresh, and stays instantly consistent across two tabs when the theme is switched.

---

## 4. Layout and Responsiveness

| Breakpoint (viewport CSS width; browser zoom behaves like the equivalent tier) | Shell | Home content area |
|---|---|---|
| ≥1366px and ≤1920px | Full-width shell filling the viewport (no side margins); fixed 76px icon rail on the left (expands to a 232px overlay on hover / keyboard focus, showing logo / navigation / theme / user or login-register details); 64px frosted-glass top bar | Middle feed column `minmax(0, 1fr)` + right rail `clamp(280px, 19vw, 360px)`; right rail capped at 360px at 1920px; the two columns scroll independently |
| >1920px (wide screen or zoomed out) | Shell keeps a fixed design width of `--cl-app-max: 1920px` and is centred, with the page background outside; the sidebar stays fixed and aligned to the shell's left edge | Internal layout dimensions match 1920px; when zooming out, sidebar, text, cards, images and rail shrink together proportionally, and the middle column and images are no longer stretched |
| 1200–1365px | 68px sidebar icon rail + 64px top bar | 260px right rail, adaptive middle column |
| 1024–1199px | 60px sidebar icon rail | 230px right rail, tighter padding and cards |
| 900–1023px | 56px sidebar icon rail | 210px right rail, further tightened rail padding / font sizes |
| 768–899px | 56px sidebar icon rail | Right rail hidden, single adaptive middle column that still scrolls independently |
| ≤767px | Sidebar hidden; 56px top bar (logo + publish + theme + login/avatar) + bottom 4-entry navigation (publish as a floating circular primary button) | Back to normal document scrolling, single full-width column; safe-area padding for the bottom bar |

- `.cl-app` has max-width `var(--cl-app-max)` (1920px) and `margin: 0 auto`: it fills the width with no side margins when the viewport is ≤1920px, and stays centred at 1920px when the viewport is >1920px (wide screen or zoomed out), with the page background outside. The sidebar uses `position: fixed; left: max(0px, calc(50% - var(--cl-app-max) / 2)); top: 0; height: 100dvh; width: var(--cl-sidebar-collapsed)`, always aligned to the shell's left edge; on mouse hover or keyboard `:focus-within` it expands to `--cl-sidebar-expanded`, overlaying the content with a shadow, and collapses back to the icon rail when the pointer leaves / focus is lost. In the collapsed state the logo shows only the mark, and navigation / theme / login-register / user show only icons or the avatar, with `title` / `aria-label`.
- Home page `body[data-page="home"]`: `.cl-app` is fixed to `height: 100vh/100dvh; overflow: hidden`, `.cl-app-body` and `.cl-main--home` converge to the remaining height below the top bar; `.cl-home-grid` is 100% tall with `gap: 0`; `.cl-feed-col` and `.cl-rail` both use `min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable` so each scrolls independently without dragging the whole page; the right rail has a left divider and the `--cl-surface-paper` background. On phones (≤767px) the fixed height and inner scrolling are removed and normal document flow returns.
- Home feed: `.feed-masonry` is a multi-column masonry laid out by JS according to column heights (four columns at 1920, three at 1366, two at 1024, one at ≤767; thresholds depend on the available width of the middle column); each `.feed-card` shows only its first image at the original aspect ratio, complete and uncropped; multi-image posts show a translucent `1/N` pill at the top-right of the cover; the first sentence of the text is the bold title and the rest is an excerpt of at most 3 lines (text-only cards use the `--cl-surface-paper` background), followed by topics, author/time and like / comment / favourite actions; the NEW, visibility and "Edited" marks are kept.
- Post cards in non-home lists (Discover page, profile pages, etc.) still use `postCard`: a single image keeps its original aspect ratio, complete and uncropped, up to `780×520px` (limited by the container's 100% width), centred horizontally in the card content area with a 16px radius; multi-image posts keep the nine-grid cropping.
- Other pages `cl-main`: max-width `var(--cl-page-max)` (1280px), centred in the area to the right of the sidebar, padding 24px (20px at ≤1365px; `16px 14px calc(88px + env(safe-area-inset-bottom, 0px))` on phones); `cl-topbar` left/right padding aligns with `cl-main`. The phone bottom bar is `calc(62px + env(safe-area-inset-bottom, 0px))` tall; the publish button hides only its label and keeps the plus icon.
- Zooming in (browser zoom narrows the viewport CSS width): the right rail's `clamp` upper bound gives up space first, then at 1365 / 1199 / 1023 both the left navigation and the right hot rail narrow tier by tier to give space to the middle feed column; ≤899px hides the right rail; ≤767px switches to the phone bottom-bar layout.
- Zooming out (browser zoom widens the viewport CSS width, or ultra-wide screens): beyond 1920px the shell stops growing and stays centred at `--cl-app-max`; the outer margins show the page background, all content shrinks proportionally, and the middle column must not keep eating the extra width and stretching images.
- **Acceptance breakpoints: 1920 / 1440 / 1366 / 1365 / 1200 / 1199 / 1024 / 1023 / 900 / 899 / 768 / 767 / 390**, plus 2560 / 3440 / 3840 wide (equivalent to zooming out), checking that the shell is centred with element sizes identical to 1920px (including common PC screens 1280×720, 1366×768 and 1920×1080), that there are no side margins initially, that the middle column and right rail scroll independently, that the sidebar expands on hover/focus, that images are not stretched when zoomed out, and that there are no horizontal scrollbars, overlaps or overflowing buttons.

---

## 5. Shared Component Inventory (`src/styles/shell.css` + `src/components/`)

| Component | CSS class | Factory / usage |
|---|---|---|
| Shell | `.cl-app` `#cl-sidebar` `#cl-topbar` `#cl-bottomnav` `#cl-main` | `mountShell({ active, access? })` returns `{ user, canAccess }`. `access` defaults to `public / guest / authenticated / admin` derived from `data-page`; when access is blocked the page should stop business initialisation |
| Brand | `.cl-brand` `.cl-brand-logo` `.cl-brand-name` | Rendered automatically by the shell; logo file `assets/logo.svg` |
| Nav item | `.cl-nav-item` `.is-active` | Rendered automatically by the shell; administrators get an extra "Admin console" entry |
| Top-bar search | `.cl-search` (form `action="discover.html" name="q"`) | Rendered automatically by the shell; pre-fills `?q=` on the discover page |
| Button | `.cl-btn` + `--primary` `--ink` `--ghost` `--outline` `--danger`; sizes `--sm` `--lg` | `<button class="cl-btn cl-btn--primary cl-btn--sm">` |
| Icon button | `.cl-icon-btn` | Top bar, dialog close, etc. |
| Icon | `.cl-ic` | `icon(name)` (`components/icons.js`): `home compass plus user bookmark shield sun moon monitor search heart comment repost trash close lock sparkles users logout edit flame check calendar eye image` |
| Avatar | `.cl-avatar` `--xs/sm/md/lg/xl` | `avatar(user, 'md')` (`components/format.js`); without an avatar it hashes the nickname to one of six Morandi colours plus the initial |
| Chip | `.cl-chip` + `--primary` `--gold` `--danger` `--success` `--topic` | `#topic` chips use `.cl-chip--topic` |
| Tabs | `.cl-tabs` `.cl-tab` `.is-active` | Home "All posts / Following"; reusable on other pages |
| Card | `.cl-card` `.cl-card-title` `.cl-card-title-main` `.cl-card-more` | Cards in the right rail |
| Post card | `.cl-postcard` (text-only adds `.cl-postcard--text`) `.cl-post-head` `.cl-post-body` `.cl-imgrid` `.cl-post-actions` `.cl-action` | **`postCard(post, { isNew })`** (`components/post-card.js`) returns an HTML string; like / favourite / repost / delete are handled by global delegation calling `store`, and the page re-queries and re-renders on `change` |
| Home masonry card | `.feed-masonry` `.feed-masonry-col` `.feed-card` `.feed-card-media` `.feed-card-badge--count` `.feed-card-title` `.feed-card-excerpt` `.feed-card-footer` `.feed-card-action` | **`feedCard(post, { isNew, ratios })`** (`components/post-card.js`) outputs only the first image and the `1/N` badge for multi-image posts; the home page appends each card to the shortest column, re-flows across column-count breakpoints and restores focus |
| Nine-grid | `.cl-imgrid--1` `--2` `--4` `--multi` (3 columns) | Chosen automatically by `postCard` from the number of images; the cover image (`coverIndex`) is placed first |
| Dropdown | `.cl-menu-wrap` `.cl-menu` `.cl-menu-item` | Rendered automatically by the shell's user menu; `data-action="toggle-menu"` |
| Toast | `.cl-toast` | `toast(message, 'success' \| 'error' \| undefined, 2400)` (`components/overlay.js`) |
| Dialog | `.cl-modal-backdrop` `.cl-modal` | `modal({ title, bodyHtml, actionsHtml, onMount(el, close), onClose })` |
| Confirmation | — | `const ok = await confirmDialog({ title, message, confirmText, danger: true })` |
| Login prompt | Shared function | `requireLogin(message, { next? })`; returns `true` when logged in, otherwise opens a dialog and returns `false`; `next` can name a valid return page |
| Route redirect | Shared functions | `sanitizeNext(raw)` in `routing.js` accepts only the 7 app pages; `currentNext(location?)` derives the current page's return target; `loginHref(target?)` builds the canonical login link |
| Form | `.cl-field` `.cl-label` `.cl-input` `.cl-textarea` `.cl-select` `.cl-field-error` `.is-invalid` | B extends them in `auth.css` |
| Skeleton | `.cl-skeleton` `.cl-skel-card` `.cl-skel-line` `.cl-skel-img` | `skeletonCards(3)` (other pages); `feedSkeletonCards(n)` (home masonry) |
| Empty state | `.cl-empty` `.cl-empty-art` `.cl-empty-title` `.cl-empty-desc` | `emptyState({ title, desc, actionHtml })` |
| Page heading | `.cl-page-head` `.cl-page-title` `.cl-page-sub` | Top of each page |
| Placeholder block | `.cl-placeholder` | Used only by the page template `docs/page-template.html`; page modules replace it with their own content |

### Built-in Global Interactions (`shell.js` event delegation, no need to bind again)

- `[data-action="like"][data-id]`: like / unlike, calls `store.toggleLike`; only handles the re-entrancy lock, error toasts and the `.is-bump` heartbeat class, and does not directly change the selected state or count on success — the page re-queries and re-renders on the store's `change` event; the heartbeat survives this re-render and is cleared when the animation ends or times out.
- `[data-action="favorite"][data-id]`: favourite / unfavourite, calls `store.toggleFavorite`; keeps the existing success/failure toasts, and the data state is re-queried and re-rendered on `change`.
- `[data-action="repost"][data-id]`: repost / undo, calls `store.repost`; keeps the existing success/failure toasts, and the data state is re-queried and re-rendered on `change` (the detail page may use `[data-repost-count]` by convention).
- `[data-action="delete-post"][data-id]`: after a second confirmation, calls `store.deletePost`; keeps the success/failure toasts, does not remove the card directly and dispatches no extra DOM event — the list is re-queried and re-rendered on the store's `change`.
- The promises above only handle the busy lock, login check, error toasts and the existing success toast; they never write button data state, counts or remove cards directly. Busy state uniformly uses `data-busy="1" + aria-disabled="true"` without setting the native `disabled`, so the original button stays focusable and the page restores focus after the list re-renders. Pages listen to the store's `auth / change` to invalidate stale requests and re-query.
- `[data-action="theme-cycle"]`, `[data-action="toggle-menu"]`, `[data-action="logout"]`: built into the shell. Publish, like, favourite, repost, delete and logout all have re-entrancy locks.
- When a guest clicks "Publish" in the top bar, sidebar or bottom bar, the shell intercepts the navigation and calls `requireLogin('Log in to publish image and text posts.', { next: 'publish.html' })`; the bottom-bar "Me" entry links to `loginHref('profile.html')` (i.e. `login.html?next=profile.html` for guests).
- Every `<img>` that fails to load is replaced by a placeholder image; clicking outside a menu or pressing Esc closes it. Dialogs use a stack: Esc closes only the top one, with a Tab focus loop, `inert` background, scroll lock and protection against accidental closing by dragging the backdrop.

---

## 6. Naming and Coding Conventions

1. **Page-specific class prefixes**: `feed-` (home) / `auth-` (B) / `pub-` (C publish) / `post-` (C detail) / `prof-` (D) / `disc-` (E discover) / `admin-` (E admin). Shared components use `cl-`; **never redefine `cl-` components in page CSS** (override under your own prefix when you need a variant).
2. **CSS import order** (fixed): `src/styles/tokens.css → src/styles/base.css → src/styles/shell.css → src/modules/<module>/xxx.css`.
3. **JS import style** (fixed): each HTML file has exactly one `<script type="module" src="/src/modules/<module>/<entry>.js">`; the entry imports its dependencies explicitly, `store` from `src/core/index.js` and named functions from the matching files in `src/components/`; modules import each other as needed (e.g. the home entry imports `checkin.js`). The old multi-`<script>` ordered loading is gone.
   - **Data-layer boundary**: pages read and write business data through `import { store } from '../../core/index.js'` and must not use `localStorage` / `sessionStorage` / `indexedDB` directly; UI capabilities are called through the named exports in `src/components/` (the theme key `sy_theme_preference` is managed by each page's inline anti-FOUC script and `theme.js`; the home seen cursor goes through `src/modules/feed/seen.js`; see `docs/architecture.md` for details).
4. **Modularity**: use ES Modules; page entries import `store` from `src/core/index.js` and named functions from the matching modules in `src/components/`; the home check-in card is rendered by `src/modules/feed/page.js` directly importing `render(el)` from `checkin.js`. Vite is used as the dev and build tool, but no UI framework such as React or Vue is introduced.
5. **HTML structure**: copy `docs/page-template.html`; keep `#cl-sidebar / #cl-topbar / #cl-main / #cl-bottomnav / #cl-overlays` and the inline anti-FOUC script.
6. **JS style**: bind events with `addEventListener`, use event delegation for list interactions; use `async/await` throughout; handle errors with toasts, never `alert`.
7. **Accessibility**: buttons must have readable text or `aria-label`; form controls must have a `<label>` or `aria-label`; dialogs use `role="dialog" aria-modal="true"`; core operations must be completable by keyboard; animations switch off automatically under `prefers-reduced-motion` (handled globally in `base.css`).
8. **Security**: user input must pass through `esc()` before entering HTML; image sources are limited to `data:image/…`, `http(s)://` and `assets/…`; never concatenate user data into inline `onclick="…"`.

---

## 7. Page-Level Visual Notes (by module)

- **Top of every page** keeps the same `.cl-page-head` (left: 24px bold title + 13px muted subtitle; right: optional action buttons).
- **List pages** uniformly use `emptyState / skeletonCards`; loading states use skeletons rather than spinners.
- **Form pages** (B): centred `.auth-card`, max-width 420px, 22px radius, full-width primary button, errors as small red text plus an input border.
- **Publish page** (C): single column, max-width 720px; nine-grid image thumbnails with a delete corner badge and a "Cover" label; the content `textarea` is borderless inside the card, with an `n/1000` counter at the bottom.
- **Detail page** (C): max-width 680px; images in a single large column; the comment area is separated by rounded `--cl-surface-muted` blocks.
- **Profile page** (D): profile card on top (xl avatar + nickname + bio + tags + stats + buttons), tab content below using the `.cl-feed-list` spacing.
- **Discover page / admin console** (E): information density may be higher, but card radii, spacing (16/20/24px) and chip styles must reuse the shared components so the visual language matches the home page.
- **Restrained motion**: keep only "like heartbeat, NEW pulse, marquee, card hover shadow, dialog entrance", each ≤ 450ms.

---

## 8. Appendix: "Shiying" → "Liyuan Circle" Mapping

| Shiying (Software Engineering, Vue3 + uni-app + Spring Boot) | Liyuan Circle (this course, native static site) |
|---|---|
| Dual-theme tokens `--sy-*` | Dual-theme tokens `--cl-*` (same colour values, renamed prefix) |
| UTS theme helper + page lifecycle | `applyTheme` in `theme.js` + `mountShell` in `shell.js` + per-page inline anti-FOUC script |
| Components: Avatar / TagChip / PostCard / ImageGrid / LikeButton / Toast / EmptyState / Skeleton | Same capabilities rebuilt as named functions in `components/` + `shell.css` (see §5) |
| Vue Router navigation guards | `mountShell()` intercepts according to page policy; interaction entries are guided by `requireLogin(message, { next })` |
| Spring Boot REST API + MySQL | REST-style async interfaces in `src/core/` and each module's `data.js` + IndexedDB (through the `storage.js` adapter, localStorage fallback) |
| Three separate repositories (miniapp / admin-web / backend) | A single static site; `admin.html` shares the same shell and data layer with the user-facing pages |
| Masonry gallery (content consumption oriented) | The home page borrows its multi-column masonry card shape but shows only the first image + `1/N` badge, layered with a social feed, check-in / hot right rail and relationship graph |
