/* ============================================================
   荔园圈 · post 模块 · 数据层（src/modules/post/data.js）
   负责人：曾子煜（C）｜ 本领域接口由模块负责人维护；公共核心 src/core 只读调用
   说明：导出本领域接口，由 src/core/index.js 统一装配到 store；对外 API 名称与行为保持不变；
        内部共享能力由 src/core/store-core.js 提供；持久化统一走 core.persist（IndexedDB 优先）。
   ============================================================ */

import { core } from '../../core/store-core.js';



  var KEYS = core.KEYS, VALID_VISIBILITY = core.VALID_VISIBILITY, MAX_CONTENT = core.MAX_CONTENT,
      MAX_IMAGES = core.MAX_IMAGES, MAX_TOPICS = core.MAX_TOPICS, MAX_COMMENT = core.MAX_COMMENT,
      MAX_LOGIN_FAIL = core.MAX_LOGIN_FAIL, LOCK_MS = core.LOCK_MS, IMAGE_SRC_RE = core.IMAGE_SRC_RE,
      DAY_MS = core.DAY_MS, now = core.now, clone = core.clone, genId = core.genId, ok = core.ok,
      fail = core.fail, emit = core.emit, hashPassword = core.hashPassword, genSalt = core.genSalt,
      loadDb = core.loadDb, persist = core.persist, resetDb = core.resetDb, findUserIn = core.findUserIn,
      findPostIn = core.findPostIn, publicUser = core.publicUser, readSession = core.readSession,
      writeSession = core.writeSession, clearSessionStorage = core.clearSessionStorage,
      sessionUserId = core.sessionUserId, currentUserRaw = core.currentUserRaw, currentUser = core.currentUser,
      validateStudentId = core.validateStudentId, validatePassword = core.validatePassword,
      validateNickname = core.validateNickname, normalizeTopics = core.normalizeTopics,
      normalizeImages = core.normalizeImages, normalizeTags = core.normalizeTags,
      protectedAccount = core.protectedAccount, isFollowRow = core.isFollowRow, isMutualIn = core.isMutualIn,
      isAdminUser = core.isAdminUser, canViewPostIn = core.canViewPostIn, hotScore = core.hotScore,
      enrichPost = core.enrichPost, enrichComment = core.enrichComment, resolveViewerId = core.resolveViewerId;

  /* ============================================================
     公开接口：动态（时间流 / 详情 / 发布 / 互动）
     ============================================================ */

  async function listPosts(opts) {
    opts = opts || {};
    var db = loadDb();
    var t = now();
    var scope = opts.scope || 'all';
    var sort = opts.sort === 'hot' ? 'hot' : 'latest';
    var page = Math.max(1, parseInt(opts.page, 10) || 1);
    var size = Math.max(1, Math.min(50, parseInt(opts.size, 10) || 6));
    var viewerId = resolveViewerId(db, opts.viewerId);
    var viewer = viewerId ? findUserIn(db, viewerId) : null;
    var admin = isAdminUser(viewer);
    var includeHidden = !!opts.includeHidden && admin;
    var keyword = String(opts.keyword || '').trim().toLowerCase();
    var topic = String(opts.topic || '').replace(/^#+/, '').trim();

    if (scope === 'following' || scope === 'favorites') {
      if (!viewerId) return { ok: true, items: [], total: 0, hasMore: false, page: page, size: size };
    }

    var followingSet = {};
    if (scope === 'following') {
      db.follows.forEach(function (f) { if (f.followerId === viewerId) followingSet[f.followeeId] = true; });
    }

    var list = db.posts.filter(function (p) {
      if (p.status === 'taken_down' && !includeHidden) return false;
      if (!includeHidden && !canViewPostIn(db, p, viewerId)) return false;
      if (includeHidden && p.status !== 'normal' && p.status !== 'taken_down') return false;
      if (scope === 'following' && !followingSet[p.authorId]) return false;
      if (scope === 'self' && p.authorId !== viewerId) return false;
      if (scope === 'user' && p.authorId !== opts.userId) return false;
      if (scope === 'favorites' && p.favorites.indexOf(viewerId) === -1) return false;
      if (topic && p.topics.indexOf(topic) === -1) return false;
      if (keyword) {
        var author = findUserIn(db, p.authorId);
        var hay = (p.content || '').toLowerCase() + ' ' + (p.topics || []).join(' ').toLowerCase() + ' ' + ((author && author.nickname) || '').toLowerCase();
        if (hay.indexOf(keyword) === -1) return false;
      }
      return true;
    });

    if (sort === 'hot') {
      list.sort(function (a, b) { return hotScore(b, t) - hotScore(a, t) || b.createdAt - a.createdAt; });
    } else {
      list.sort(function (a, b) { return b.createdAt - a.createdAt; });
    }

    var total = list.length;
    var start = (page - 1) * size;
    var slice = list.slice(start, start + size).map(function (p) {
      var item = enrichPost(db, p);
      item.hotScore = Math.round(hotScore(p, t) * 100) / 100;
      return item;
    });

    return { ok: true, items: slice, total: total, hasMore: start + slice.length < total, page: page, size: size };
  }

  async function getPost(id, viewerId) {
    var db = loadDb();
    var post = findPostIn(db, id);
    if (!post) return fail('动态不存在或已被删除');
    var uid = resolveViewerId(db, viewerId);
    var viewer = uid ? findUserIn(db, uid) : null;
    var admin = isAdminUser(viewer);
    if (post.status === 'taken_down' && !admin) return fail('该动态已被管理员下架', { forbidden: true });
    if (!canViewPostIn(db, post, uid)) return fail('无权查看该动态（仅作者或互关好友可见）', { forbidden: true });
    var author = findUserIn(db, post.authorId);
    var item = clone(post);
    item.author = publicUser(author);
    item.comments = post.comments.map(function (c) { return enrichComment(db, c); });
    item.hotScore = Math.round(hotScore(post, now()) * 100) / 100;
    return ok({
      post: item,
      author: publicUser(author),
      liked: !!(viewer && post.likes.indexOf(viewer.id) > -1),
      favorited: !!(viewer && post.favorites.indexOf(viewer.id) > -1),
      canDelete: !!(viewer && (viewer.id === post.authorId || admin)),
      canView: true
    });
  }

  async function createPost(data) {
    data = data || {};
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('请先登录后再发布动态');
    var content = String(data.content || '').trim();
    if (content.length > MAX_CONTENT) return fail('正文最多 ' + MAX_CONTENT + ' 字');
    var imgRes = normalizeImages(data.images);
    if (imgRes.error) return fail(imgRes.error);
    var images = imgRes.images;
    if (!content && images.length === 0) return fail('请写点内容或至少上传一张图片');
    var visibility = data.visibility || 'public';
    if (VALID_VISIBILITY.indexOf(visibility) === -1) return fail('可见范围不合法');
    var topics = normalizeTopics(data.topics);
    var coverIndex = parseInt(data.coverIndex, 10);
    if (!(coverIndex >= 0 && coverIndex < images.length)) coverIndex = 0;
    var t = now();
    var post = {
      id: genId('p'),
      authorId: me.id,
      content: content,
      images: images,
      coverIndex: coverIndex,
      topics: topics,
      visibility: visibility,
      createdAt: t,
      updatedAt: t,
      likes: [],
      favorites: [],
      reposts: [],
      comments: [],
      status: 'normal'
    };
    db.posts.unshift(post);
    me.lastActiveAt = t;
    if (!await persist()) {
      db.posts.shift();
      return fail('本地存储空间不足，请减少图片数量或压缩后再试');
    }
    return ok({ post: enrichPost(db, post) });
  }

  async function updatePost(id, patch) {
    patch = patch || {};
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('请先登录');
    var post = findPostIn(db, id);
    if (!post) return fail('动态不存在或已被删除');
    if (post.authorId !== me.id) return fail('只能编辑自己发布的动态');
    if (post.status === 'taken_down') return fail('该动态已被管理员下架，暂不可编辑');

    var old = clone(post);
    var content = patch.content !== undefined ? String(patch.content || '').trim() : post.content;
    if (content.length > MAX_CONTENT) return fail('正文最多 ' + MAX_CONTENT + ' 字');
    var images = post.images;
    if (patch.images !== undefined) {
      var imgRes = normalizeImages(patch.images);
      if (imgRes.error) return fail(imgRes.error);
      images = imgRes.images;
    }
    if (!content && images.length === 0) return fail('请写点内容或至少保留一张图片');
    var visibility = patch.visibility !== undefined ? patch.visibility : post.visibility;
    if (VALID_VISIBILITY.indexOf(visibility) === -1) return fail('可见范围不合法');
    var topics = patch.topics !== undefined ? normalizeTopics(patch.topics) : post.topics;
    var coverIndex = patch.coverIndex !== undefined ? parseInt(patch.coverIndex, 10) : post.coverIndex;
    if (!(coverIndex >= 0 && coverIndex < images.length)) coverIndex = 0;

    post.content = content;
    post.images = images;
    post.visibility = visibility;
    post.topics = topics;
    post.coverIndex = coverIndex;
    post.updatedAt = now();
    if (!await persist()) {
      Object.assign(post, old);
      return fail('保存失败：本地存储空间不足');
    }
    return ok({ post: enrichPost(db, post) });
  }

  async function deletePost(id) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('请先登录');
    var idx = -1;
    for (var i = 0; i < db.posts.length; i++) if (db.posts[i].id === id) { idx = i; break; }
    if (idx === -1) return fail('动态不存在或已被删除');
    var post = db.posts[idx];
    if (post.authorId !== me.id && !isAdminUser(me)) return fail('只能删除自己的动态');
    db.posts.splice(idx, 1);
    if (!await persist()) {
      db.posts.splice(idx, 0, post);
      return fail('删除失败：本地存储空间不足');
    }
    return ok({ id: id });
  }

  async function toggleLike(id) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('登录后才能点赞');
    var post = findPostIn(db, id);
    if (!post || post.status !== 'normal') return fail('动态不存在或已下架');
    if (!canViewPostIn(db, post, me.id)) return fail('无权操作该动态');
    var oldLikes = post.likes.slice();
    var i = post.likes.indexOf(me.id);
    var liked;
    if (i > -1) { post.likes.splice(i, 1); liked = false; }
    else { post.likes.push(me.id); liked = true; }
    if (!await persist()) {
      post.likes = oldLikes;
      return fail('保存失败：本地存储空间不足');
    }
    return ok({ liked: liked, likeCount: post.likes.length });
  }

  async function toggleFavorite(id) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('登录后才能收藏');
    var post = findPostIn(db, id);
    if (!post || post.status !== 'normal') return fail('动态不存在或已下架');
    if (!canViewPostIn(db, post, me.id)) return fail('无权操作该动态');
    var oldFavorites = post.favorites.slice();
    var i = post.favorites.indexOf(me.id);
    var favorited;
    if (i > -1) { post.favorites.splice(i, 1); favorited = false; }
    else { post.favorites.push(me.id); favorited = true; }
    if (!await persist()) {
      post.favorites = oldFavorites;
      return fail('保存失败：本地存储空间不足');
    }
    return ok({ favorited: favorited, favoriteCount: post.favorites.length });
  }

  async function repost(id) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('登录后才能转发');
    var post = findPostIn(db, id);
    if (!post || post.status !== 'normal') return fail('动态不存在或已下架');
    if (!canViewPostIn(db, post, me.id)) return fail('无权操作该动态');
    var oldReposts = post.reposts.slice();
    var idx = -1;
    for (var i = 0; i < post.reposts.length; i++) if (post.reposts[i].userId === me.id) { idx = i; break; }
    var reposted;
    if (idx > -1) { post.reposts.splice(idx, 1); reposted = false; }
    else { post.reposts.push({ userId: me.id, createdAt: now() }); reposted = true; }
    if (!await persist()) {
      post.reposts = oldReposts;
      return fail('保存失败：本地存储空间不足');
    }
    return ok({ reposted: reposted, repostCount: post.reposts.length });
  }

  async function addComment(id, content, image) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('登录后才能评论');
    var post = findPostIn(db, id);
    if (!post || post.status !== 'normal') return fail('动态不存在或已下架');
    if (!canViewPostIn(db, post, me.id)) return fail('无权评论该动态');
    var text = String(content || '').trim();
    var img = typeof image === 'string' ? image : '';
    if (text.length > MAX_COMMENT) return fail('评论最多 ' + MAX_COMMENT + ' 字');
    if (text.length > 150 && img) return fail('带图评论的文字请控制在 150 字以内');
    if (img) {
      if (!IMAGE_SRC_RE.test(img)) return fail('评论图片地址不合法');
      if (img.length > 1.5 * 1024 * 1024) return fail('评论图片体积过大，请更换一张');
    }
    if (!text && !img) return fail('评论内容不能为空');
    var comment = { id: genId('c'), authorId: me.id, content: text, image: img, createdAt: now() };
    post.comments.push(comment);
    if (!await persist()) {
      post.comments.pop();
      return fail('评论失败：本地存储空间不足');
    }
    return ok({ comment: enrichComment(db, comment), commentCount: post.comments.length });
  }

  async function deleteComment(postId, commentId) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('请先登录');
    var post = findPostIn(db, postId);
    if (!post) return fail('动态不存在或已被删除');
    var idx = -1;
    for (var i = 0; i < post.comments.length; i++) if (post.comments[i].id === commentId) { idx = i; break; }
    if (idx === -1) return fail('评论不存在或已被删除');
    var c = post.comments[idx];
    if (c.authorId !== me.id && post.authorId !== me.id && !isAdminUser(me)) return fail('无权删除这条评论');
    post.comments.splice(idx, 1);
    if (!await persist()) {
      post.comments.splice(idx, 0, c);
      return fail('删除失败：本地存储空间不足');
    }
    return ok({ commentCount: post.comments.length });
  }

export { listPosts, getPost, createPost, updatePost, deletePost, toggleLike, toggleFavorite, repost, addComment, deleteComment };
