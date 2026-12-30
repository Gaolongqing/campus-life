/* ============================================================
   荔园圈 · 展示格式化与安全资源地址
   ============================================================ */

var AVATAR_PALETTE = ['#d98a7f', '#c9a26a', '#8fae8b', '#7f9cb5', '#a58fc2', '#c98fa8'];
var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

function pad2(n) { return n < 10 ? '0' + n : '' + n; }

function validDate(ts) {
    if (typeof ts !== 'number' && typeof ts !== 'string') return null;
    var d = new Date(ts);
    return Number.isFinite(d.getTime()) ? d : null;
  }

function formatDateTime(ts) {
    var d = validDate(ts);
    if (!d) return 'Unknown time';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

function timeAgo(ts) {
    var d = validDate(ts);
    if (!d) return 'Unknown time';
    var diff = Date.now() - d.getTime();
    if (diff < 0) diff = 0;
    if (diff < 60 * 1000) return 'Just now';
    if (diff < 3600 * 1000) return Math.floor(diff / 60000) + ' min ago';
    if (diff < 24 * 3600 * 1000) return Math.floor(diff / 3600000) + ' hr ago';
    if (diff < 48 * 3600 * 1000) return 'Yesterday ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (diff < 7 * 24 * 3600 * 1000) return Math.floor(diff / 86400000) + ' days ago';
    var n = new Date();
    if (d.getFullYear() === n.getFullYear()) return MONTHS[d.getMonth()] + ' ' + d.getDate();
    return MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }

function safeImageSrc(src) {
    if (typeof src !== 'string') return '';
    var s = src.trim();
    if (!s || /\s|\\/.test(s)) return '';
    if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(s)) return s;
    if (/(?:^|\/)\.\.(?:\/|$|[?#])/.test(s)) return '';
    s = s.replace(/^(?:\.\/|\/)assets\//, 'assets/');
    if (/^https?:\/\//i.test(s) || /^assets\/.+/.test(s)) return s;
    return '';
  }

function avatar(user, size) {
    if (!user) return '';
    size = size || 'md';
    var name = String(user.nickname || 'Classmate');
    var cls = 'cl-avatar cl-avatar--' + size;
    var src = safeImageSrc(user.avatar);
    if (src) {
      return '<img class="' + cls + '" src="' + esc(src) + '" alt="' + esc(name) + ' avatar" loading="lazy">';
    }
    var sum = 0;
    for (var i = 0; i < name.length; i++) sum += name.charCodeAt(i);
    var color = AVATAR_PALETTE[sum % AVATAR_PALETTE.length];
    var first = Array.from(name.trim() || 'C')[0];
    return '<span class="' + cls + '" style="--cl-avatar-bg:' + color + '" aria-hidden="true">' + esc(first) + '</span>';
  }

export { esc, formatDateTime, timeAgo, safeImageSrc, avatar, validDate };
