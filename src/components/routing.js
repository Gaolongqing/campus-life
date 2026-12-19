/* ============================================================
   荔园圈 · 站内安全回跳
   ============================================================ */

var APP_PAGES = ['index.html', 'publish.html', 'post.html', 'profile.html', 'user.html', 'discover.html', 'admin.html'];
  var AUTH_PAGES = ['login.html', 'register.html', 'forgot.html'];

function sanitizeNext(raw) {
    if (typeof raw !== 'string') return '';
    var s = raw.trim();
    if (!s || s.length > 1024 || /[\u0000-\u001F\u007F\\]/.test(s) || s.charAt(0) === '/') return '';
    try {
      var u = new URL(s, 'https://campus.invalid/app/');
      if (u.origin !== 'https://campus.invalid' || !u.pathname.startsWith('/app/')) return '';
      var file = u.pathname.slice('/app/'.length);
      if (APP_PAGES.indexOf(file) === -1) return '';
      return file + u.search + u.hash;
    } catch {
      return '';
    }
  }

function currentNext(loc) {
    if (loc === undefined) loc = typeof location !== 'undefined' ? location : null;
    if (!loc) return 'index.html';
    var pathname = typeof loc.pathname === 'string' ? loc.pathname : '/';
    var seg = pathname.split('/').pop() || 'index.html';
    var search = typeof loc.search === 'string' ? loc.search : '';
    var hash = typeof loc.hash === 'string' ? loc.hash : '';
    if (AUTH_PAGES.indexOf(seg.toLowerCase()) > -1) {
      try {
        return sanitizeNext(new URLSearchParams(search).get('next')) || 'index.html';
      } catch {
        return 'index.html';
      }
    }
    return sanitizeNext(seg + search + hash) || 'index.html';
  }

function loginHref(target) {
    if (target === undefined) target = currentNext();
    var clean = sanitizeNext(target);
    return clean && clean !== 'index.html' ? 'login.html?next=' + encodeURIComponent(clean) : 'login.html';
  }

  /* ---------------- 主题 ---------------- */

export { sanitizeNext, currentNext, loginHref };
