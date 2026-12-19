/* ============================================================
   荔园圈 · 展示格式化与安全资源地址
   ============================================================ */

var AVATAR_PALETTE = ['#d98a7f', '#c9a26a', '#8fae8b', '#7f9cb5', '#a58fc2', '#c98fa8'];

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
    if (!d) return '时间未知';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

function timeAgo(ts) {
    var d = validDate(ts);
    if (!d) return '时间未知';
    var diff = Date.now() - d.getTime();
    if (diff < 0) diff = 0;
    if (diff < 60 * 1000) return '刚刚';
    if (diff < 3600 * 1000) return Math.floor(diff / 60000) + ' 分钟前';
    if (diff < 24 * 3600 * 1000) return Math.floor(diff / 3600000) + ' 小时前';
    if (diff < 48 * 3600 * 1000) return '昨天 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (diff < 7 * 24 * 3600 * 1000) return Math.floor(diff / 86400000) + ' 天前';
    var n = new Date();
    if (d.getFullYear() === n.getFullYear()) return (d.getMonth() + 1) + '月' + d.getDate() + '日';
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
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
    var name = String(user.nickname || '同学');
    var cls = 'cl-avatar cl-avatar--' + size;
    var src = safeImageSrc(user.avatar);
    if (src) {
      return '<img class="' + cls + '" src="' + esc(src) + '" alt="' + esc(name) + '的头像" loading="lazy">';
    }
    var sum = 0;
    for (var i = 0; i < name.length; i++) sum += name.charCodeAt(i);
    var color = AVATAR_PALETTE[sum % AVATAR_PALETTE.length];
    var first = Array.from(name.trim() || '同学')[0];
    return '<span class="' + cls + '" style="--cl-avatar-bg:' + color + '" aria-hidden="true">' + esc(first) + '</span>';
  }

export { esc, formatDateTime, timeAgo, safeImageSrc, avatar, validDate };
