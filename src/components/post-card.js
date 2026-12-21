/* ============================================================
   荔园圈 · 动态卡片、骨架屏与空状态
   ============================================================ */

import { store } from '../core/index.js';
import { ICONS, icon } from './icons.js';
import { esc, avatar, validDate, formatDateTime, timeAgo, safeImageSrc } from './format.js';

/* ---------------- 动态卡片 ---------------- */
  function imageList(post) {
    var source = Array.isArray(post && post.images) ? post.images : [];
    var imgs = source.map(function (i) {
      return safeImageSrc(typeof i === 'string' ? i : i && i.src);
    }).filter(Boolean).slice(0, 9);
    var coverValue = post && post.coverIndex;
    var cover = (typeof coverValue === 'number' || typeof coverValue === 'string') ? Number(coverValue) : NaN;
    if (Number.isInteger(cover) && cover > 0 && cover < imgs.length) {
      var picked = imgs.splice(cover, 1)[0];
      imgs.unshift(picked);
    }
    return imgs;
  }

  function postCard(post, opts) {
    opts = opts || {};
    var viewer = store.currentUser();
    var author = post.author || { id: post.authorId, nickname: '未知用户', avatar: '' };
    var isOwn = !!(viewer && viewer.id === post.authorId);
    var likes = Array.isArray(post.likes) ? post.likes : [];
    var favorites = Array.isArray(post.favorites) ? post.favorites : [];
    var topics = Array.isArray(post.topics) ? post.topics : [];
    var comments = Array.isArray(post.comments) ? post.comments : [];
    var liked = !!(viewer && likes.indexOf(viewer.id) > -1);
    var favorited = !!(viewer && favorites.indexOf(viewer.id) > -1);
    var imgs = imageList(post);
    var visText = post.visibility === 'friends' ? '仅好友可见' : post.visibility === 'private' ? '仅自己可见' : '';
    var visHtml = visText ? '<span class="cl-vis-chip">' + icon('lock') + visText + '</span>' : '';
    var createdDate = validDate(post.createdAt);
    var updatedDate = validDate(post.updatedAt);
    var edited = createdDate && updatedDate && updatedDate.getTime() - createdDate.getTime() > 5000 ? '<span class="cl-dot">已编辑</span>' : '';
    var topicsHtml = topics.length
      ? '<div class="cl-post-topics">' + topics.map(function (t) {
          return '<a class="cl-chip cl-chip--topic" href="discover.html?topic=' + encodeURIComponent(t) + '">' + esc(t) + '</a>';
        }).join('') + '</div>'
      : '';
    var gridClass = imgs.length === 1 ? 'cl-imgrid--1' : imgs.length === 2 ? 'cl-imgrid--2' : imgs.length === 4 ? 'cl-imgrid--4' : 'cl-imgrid--multi';
    var imgHtml = imgs.length
      ? '<div class="cl-imgrid ' + gridClass + '">' + imgs.map(function (src, i) {
          return '<a href="post.html?id=' + encodeURIComponent(post.id) + '" aria-label="查看动态大图 ' + (i + 1) + '"><img src="' + esc(src) + '" alt="动态配图 ' + (i + 1) + '" loading="lazy"></a>';
        }).join('') + '</div>'
      : '';
    var favCount = favorites.length;
    var authorHref = isOwn ? 'profile.html' : 'user.html?id=' + encodeURIComponent(post.authorId);
    var timeHtml = '<time' + (createdDate ? ' datetime="' + createdDate.toISOString() + '"' : '') + ' title="' + esc(formatDateTime(post.createdAt)) + '">' + timeAgo(post.createdAt) + '</time>';

    return '' +
      '<article class="cl-postcard' + (imgs.length ? '' : ' cl-postcard--text') + '" data-post-id="' + esc(post.id) + '">' +
        '<header class="cl-post-head">' +
          '<div class="cl-post-author">' +
            '<a class="cl-post-avatar-link" href="' + authorHref + '" aria-label="查看 ' + esc(author.nickname) + ' 的主页">' + avatar(author, 'md') + '</a>' +
            '<div class="cl-post-who">' +
              '<a class="cl-post-name" href="' + authorHref + '">' + esc(author.nickname) + '</a>' +
              '<div class="cl-post-meta">' +
                timeHtml +
                visHtml + edited +
                (opts.isNew ? '<span class="cl-badge-new">NEW</span>' : '') +
              '</div>' +
            '</div>' +
          '</div>' +
          (isOwn ? '<button type="button" class="cl-icon-btn cl-action--danger" data-action="delete-post" data-id="' + esc(post.id) + '" title="删除动态" aria-label="删除动态">' + icon('trash') + '</button>' : '') +
        '</header>' +
        (post.content ? '<div class="cl-post-body">' + esc(post.content) + '</div>' : '') +
        topicsHtml +
        imgHtml +
        '<footer class="cl-post-actions">' +
          '<button type="button" class="cl-action cl-action--like' + (liked ? ' is-liked' : '') + '" data-action="like" data-id="' + esc(post.id) + '" aria-pressed="' + (liked ? 'true' : 'false') + '" aria-label="点赞">' + icon('heart') + '<span data-like-count>' + likes.length + '</span></button>' +
          '<a class="cl-action" href="post.html?id=' + encodeURIComponent(post.id) + '" aria-label="查看评论">' + icon('comment') + '<span>' + comments.length + '</span></a>' +
          '<button type="button" class="cl-action cl-action--fav' + (favorited ? ' is-active' : '') + '" data-action="favorite" data-id="' + esc(post.id) + '" aria-pressed="' + (favorited ? 'true' : 'false') + '" aria-label="收藏">' + icon('bookmark') + '<span data-fav-count>' + (favCount > 0 ? favCount : '收藏') + '</span></button>' +
          '<span class="cl-action-spacer"></span>' +
          '<span class="cl-post-viewall"><a class="cl-link" href="post.html?id=' + encodeURIComponent(post.id) + '">查看详情</a></span>' +
        '</footer>' +
      '</article>';
  }

  /* ---------------- 首页瀑布流卡片 ---------------- */
  function splitFeedContent(content) {
    var raw = String(content == null ? '' : content).replace(/\r\n?/g, '\n').trim();
    if (!raw) return { title: '', excerpt: '' };
    var lines = raw.split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
    if (lines.length > 1) {
      return { title: lines[0], excerpt: lines.slice(1).join(' ') };
    }
    var text = lines[0];
    var match = text.match(/^([\s\S]*?[。！？!?；;])\s*([\s\S]+)$/);
    if (match) return { title: match[1].trim(), excerpt: match[2].trim() };
    return { title: text, excerpt: '' };
  }

  function feedCard(post, opts) {
    opts = opts || {};
    var viewer = store.currentUser();
    var author = post.author || { id: post.authorId, nickname: '未知用户', avatar: '' };
    var authorName = author.nickname || '同学';
    var isOwn = !!(viewer && viewer.id === post.authorId);
    var likes = Array.isArray(post.likes) ? post.likes : [];
    var favorites = Array.isArray(post.favorites) ? post.favorites : [];
    var topics = Array.isArray(post.topics) ? post.topics.filter(function (t) { return t != null && String(t).trim(); }) : [];
    var comments = Array.isArray(post.comments) ? post.comments : [];
    var liked = !!(viewer && likes.indexOf(viewer.id) > -1);
    var favorited = !!(viewer && favorites.indexOf(viewer.id) > -1);
    var imgs = imageList(post);
    var cover = imgs.length ? imgs[0] : '';
    var imageCount = imgs.length;
    var parts = splitFeedContent(post.content);
    var title = parts.title || '分享了一条动态';
    var excerpt = parts.excerpt;
    var postHref = 'post.html?id=' + encodeURIComponent(post.id);
    var authorHref = isOwn ? 'profile.html' : 'user.html?id=' + encodeURIComponent(post.authorId);
    var createdDate = validDate(post.createdAt);
    var updatedDate = validDate(post.updatedAt);
    var edited = createdDate && updatedDate && updatedDate.getTime() - createdDate.getTime() > 5000;
    var visText = post.visibility === 'friends' ? '仅好友可见' : post.visibility === 'private' ? '仅自己可见' : '';
    var ratio = opts.ratios && cover ? opts.ratios[cover] : null;
    var ratioStyle = ratio && ratio.width && ratio.height
      ? ' style="aspect-ratio:' + Number(ratio.width) + ' / ' + Number(ratio.height) + '"'
      : '';
    var mediaHtml = cover
      ? '<a class="feed-card-media' + (ratio ? ' is-ratio-ready' : '') + '" href="' + postHref + '" aria-label="查看动态' + (imageCount > 1 ? '，共 ' + imageCount + ' 张图片' : '') + '"' + ratioStyle + '>' +
          '<img src="' + esc(cover) + '" alt="动态配图 1" loading="lazy" decoding="async">' +
          (opts.isNew ? '<span class="feed-card-badge feed-card-badge--new">NEW</span>' : '') +
          (imageCount > 1 ? '<span class="feed-card-badge feed-card-badge--count" aria-label="共 ' + imageCount + ' 张图片">1/' + imageCount + '</span>' : '') +
        '</a>'
      : '';
    var topicItems = topics.slice(0, 3);
    var topicsHtml = topicItems.length
      ? '<div class="feed-card-topics">' + topicItems.map(function (t) {
          return '<a class="feed-card-topic" href="discover.html?topic=' + encodeURIComponent(t) + '">' + esc(t) + '</a>';
        }).join('') + (topics.length > topicItems.length ? '<span class="feed-card-topic feed-card-topic--more">+' + (topics.length - topicItems.length) + '</span>' : '') + '</div>'
      : '';
    var timeHtml = '<time' + (createdDate ? ' datetime="' + createdDate.toISOString() + '"' : '') + ' title="' + esc(formatDateTime(post.createdAt)) + '">' + timeAgo(post.createdAt) + '</time>';
    var metaHtml = timeHtml +
      (visText ? '<span class="cl-vis-chip">' + icon('lock') + visText + '</span>' : '') +
      (edited ? '<span class="cl-dot">已编辑</span>' : '');
    var newInline = opts.isNew && !cover ? '<div class="feed-card-new-row"><span class="cl-badge-new">NEW</span></div>' : '';

    return '' +
      '<article class="feed-card' + (cover ? '' : ' feed-card--text') + '" data-post-id="' + esc(post.id) + '">' +
        mediaHtml +
        '<div class="feed-card-content">' +
          newInline +
          '<h2 class="feed-card-title"><a href="' + postHref + '">' + esc(title) + '</a></h2>' +
          (excerpt ? '<p class="feed-card-excerpt">' + esc(excerpt) + '</p>' : '') +
          topicsHtml +
          '<footer class="feed-card-footer">' +
            '<div class="feed-card-author">' +
              '<a class="feed-card-avatar" href="' + authorHref + '" aria-label="查看 ' + esc(authorName) + ' 的主页">' + avatar(author, 'xs') + '</a>' +
              '<div class="feed-card-who">' +
                '<a class="feed-card-name" href="' + authorHref + '">' + esc(authorName) + '</a>' +
                '<div class="feed-card-meta">' + metaHtml + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="feed-card-actions">' +
              '<button type="button" class="feed-card-action cl-action--like' + (liked ? ' is-liked' : '') + '" data-action="like" data-id="' + esc(post.id) + '" aria-pressed="' + (liked ? 'true' : 'false') + '" aria-label="点赞" title="点赞">' + icon('heart') + '<span data-like-count>' + likes.length + '</span></button>' +
              '<a class="feed-card-action" href="' + postHref + '" aria-label="查看评论" title="查看评论">' + icon('comment') + '<span>' + comments.length + '</span></a>' +
              '<button type="button" class="feed-card-action cl-action--fav' + (favorited ? ' is-active' : '') + '" data-action="favorite" data-id="' + esc(post.id) + '" aria-pressed="' + (favorited ? 'true' : 'false') + '" aria-label="收藏" title="收藏">' + icon('bookmark') + '<span data-fav-count>' + favorites.length + '</span></button>' +
              (isOwn ? '<button type="button" class="feed-card-action cl-action--danger" data-action="delete-post" data-id="' + esc(post.id) + '" aria-label="删除动态" title="删除动态">' + icon('trash') + '</button>' : '') +
            '</div>' +
          '</footer>' +
        '</div>' +
      '</article>';
  }

  function feedSkeletonCards(n) {
    var shapes = ['', ' feed-skel-card--tall', '', ' feed-skel-card--short'];
    var out = '';
    for (var i = 0; i < (n || 6); i++) {
      out += '' +
        '<div class="cl-skel-card feed-skel-card' + shapes[i % shapes.length] + '" aria-hidden="true">' +
          '<div class="cl-skeleton feed-skel-media"></div>' +
          '<div class="feed-skel-body">' +
            '<div class="cl-skeleton feed-skel-line" style="width:88%"></div>' +
            '<div class="cl-skeleton feed-skel-line" style="width:66%"></div>' +
            '<div class="cl-skeleton feed-skel-line feed-skel-line--sm" style="width:42%"></div>' +
          '</div>' +
        '</div>';
    }
    return out;
  }

  function skeletonCards(n) {
    var one = '' +
      '<div class="cl-skel-card" aria-hidden="true">' +
        '<div class="cl-skel-row">' +
          '<div class="cl-skeleton" style="width:40px;height:40px;border-radius:50%"></div>' +
          '<div style="flex:1">' +
            '<div class="cl-skeleton" style="width:30%;height:12px"></div>' +
            '<div class="cl-skeleton" style="width:20%;height:10px;margin-top:8px"></div>' +
          '</div>' +
        '</div>' +
        '<div class="cl-skeleton cl-skel-line" style="width:92%"></div>' +
        '<div class="cl-skeleton cl-skel-line" style="width:70%"></div>' +
        '<div class="cl-skeleton cl-skel-img"></div>' +
      '</div>';
    var out = '';
    for (var i = 0; i < (n || 3); i++) out += one;
    return out;
  }

  function emptyState(opts) {
    opts = opts || {};
    return '' +
      '<div class="cl-empty">' +
        '<div class="cl-empty-art">' + (ICONS.sparkles || '') + '</div>' +
        '<div class="cl-empty-title">' + esc(opts.title || '这里空空的') + '</div>' +
        (opts.desc ? '<div class="cl-empty-desc">' + esc(opts.desc) + '</div>' : '') +
        (opts.actionHtml || '') +
      '</div>';
  }

export { imageList, postCard, feedCard, feedSkeletonCards, skeletonCards, emptyState };
