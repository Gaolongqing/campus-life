/* ============================================================
   荔园圈 · post 模块 · 数据层（src/modules/post/data.js）
   所有写操作通过 core.mutate 在最新草稿上原子提交。
   ============================================================ */

import { core } from '../../core/store-core.js';

const {
  VALID_VISIBILITY, MAX_CONTENT, MAX_COMMENT, KEYS,
  now, clone, genId, ok, fail, prepareRead, mutate,
  findUserIn, findPostIn, publicUser, currentUserRaw, isPlainObject,
  normalizeTopics, normalizeImages, normalizeImageSrc,
  isAdminUser, canViewPostIn, hotScore,
  enrichPost, enrichComment, resolveViewerId
} = core;

function parsePositiveInt(value) {
  const parsed = typeof value === 'number'
    ? (Number.isInteger(value) ? value : Math.floor(value))
    : (typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : NaN);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : NaN;
}

async function listPosts(opts) {
  opts = opts || {};
  const scope = opts.scope === undefined || opts.scope === '' ? 'all' : opts.scope;
  if (['all', 'following', 'self', 'user', 'favorites'].indexOf(scope) === -1) return fail('无效的动态查询范围');
  const parsedPage = parsePositiveInt(opts.page);
  const parsedSize = parsePositiveInt(opts.size);
  const page = Number.isFinite(parsedPage) ? parsedPage : 1;
  const size = Number.isFinite(parsedSize) ? Math.min(50, parsedSize) : 6;
  let targetUserId = '';
  if (scope === 'user') {
    if (typeof opts.userId !== 'string' || !opts.userId.trim()) return fail('缺少目标用户 ID');
    targetUserId = opts.userId.trim();
  }
  const missingTopic = opts.topic === undefined || opts.topic === null ||
    (typeof opts.topic === 'string' && !opts.topic.trim()) ||
    (Array.isArray(opts.topic) && opts.topic.length === 0);
  const normalizedTopic = missingTopic ? [] : normalizeTopics(opts.topic);
  if (!missingTopic && normalizedTopic.length === 0) {
    return { ok: true, items: [], total: 0, hasMore: false, page: page, size: size };
  }
  const topic = normalizedTopic.length ? normalizedTopic[0].toLowerCase() : '';
  const db = await prepareRead();
  const t = now();
  const sort = opts.sort === 'hot' ? 'hot' : 'latest';
  const viewerId = resolveViewerId(db, opts.viewerId);
  const viewer = viewerId ? findUserIn(db, viewerId) : null;
  const admin = isAdminUser(viewer);
  const includeHidden = opts.includeHidden === true && admin;
  const keyword = String(opts.keyword || '').trim().toLowerCase();

  if ((scope === 'following' || scope === 'favorites' || scope === 'self') && !viewerId) {
    return { ok: true, items: [], total: 0, hasMore: false, page: page, size: size };
  }
  const followingSet = {};
  if (scope === 'following') {
    db.follows.forEach(function (f) { if (f.followerId === viewerId) followingSet[f.followeeId] = true; });
  }
  const list = db.posts.filter(function (p) {
    if (p.status === 'taken_down' && !includeHidden) return false;
    if (!includeHidden && !canViewPostIn(db, p, viewerId)) return false;
    if (includeHidden && p.status !== 'normal' && p.status !== 'taken_down') return false;
    if (scope === 'following' && !followingSet[p.authorId]) return false;
    if (scope === 'self' && p.authorId !== viewerId) return false;
    if (scope === 'user' && p.authorId !== targetUserId) return false;
    if (scope === 'favorites' && p.favorites.indexOf(viewerId) === -1) return false;
    if (topic && !(p.topics || []).some(function (item) { return String(item).toLowerCase() === topic; })) return false;
    if (keyword) {
      const author = findUserIn(db, p.authorId);
      const hay = (p.content || '').toLowerCase() + ' ' + (p.topics || []).join(' ').toLowerCase() + ' ' + ((author && author.nickname) || '').toLowerCase();
      if (hay.indexOf(keyword) === -1) return false;
    }
    return true;
  });
  if (sort === 'hot') list.sort(function (a, b) { return hotScore(b, t) - hotScore(a, t) || b.createdAt - a.createdAt; });
  else list.sort(function (a, b) { return b.createdAt - a.createdAt; });
  const total = list.length;
  const start = (page - 1) * size;
  const items = list.slice(start, start + size).map(function (p) {
    const item = enrichPost(db, p);
    item.hotScore = Math.round(hotScore(p, t) * 100) / 100;
    return item;
  });
  return { ok: true, items: items, total: total, hasMore: start + items.length < total, page: page, size: size };
}

async function getPost(id, viewerId) {
  const db = await prepareRead();
  const post = findPostIn(db, id);
  if (!post) return fail('动态不存在或已被删除');
  const uid = resolveViewerId(db, viewerId);
  const viewer = uid ? findUserIn(db, uid) : null;
  const admin = isAdminUser(viewer);
  if (post.status === 'taken_down' && !admin) return fail('该动态已被管理员下架', { forbidden: true });
  if (!admin && !canViewPostIn(db, post, uid)) return fail('无权查看该动态（仅作者或互关好友可见）', { forbidden: true });
  const author = findUserIn(db, post.authorId);
  const item = clone(post);
  item.author = publicUser(author);
  item.comments = post.comments.map(function (c) { return enrichComment(db, c); });
  item.hotScore = Math.round(hotScore(post, now()) * 100) / 100;
  return ok({
    post: item, author: publicUser(author),
    liked: !!(viewer && post.likes.indexOf(viewer.id) > -1),
    favorited: !!(viewer && post.favorites.indexOf(viewer.id) > -1),
    reposted: !!(viewer && (post.reposts || []).some(function (r) { return r.userId === viewer.id; })),
    canEdit: !!(viewer && viewer.id === post.authorId && post.status === 'normal'),
    canDelete: !!(viewer && (post.status === 'normal' ? (viewer.id === post.authorId || admin) : admin)),
    canView: true
  });
}

async function createPost(data) {
  data = data || {};
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('请先登录后再发布动态');
      const content = String(data.content || '').trim();
      if (content.length > MAX_CONTENT) return fail('正文最多 ' + MAX_CONTENT + ' 字');
      const imgRes = normalizeImages(data.images);
      if (imgRes.error) return fail(imgRes.error);
      const images = imgRes.images;
      if (!content && images.length === 0) return fail('请写点内容或至少上传一张图片');
      const visibility = data.visibility || 'public';
      if (VALID_VISIBILITY.indexOf(visibility) === -1) return fail('可见范围不合法');
      let coverIndex = parseInt(data.coverIndex, 10);
      if (!(coverIndex >= 0 && coverIndex < images.length)) coverIndex = 0;
      const t = now();
      const post = {
        id: genId('p'), authorId: me.id, content: content, images: images, coverIndex: coverIndex,
        topics: normalizeTopics(data.topics), visibility: visibility, createdAt: t, updatedAt: t,
        likes: [], favorites: [], reposts: [], comments: [], status: 'normal'
      };
      db.posts.unshift(post);
      me.lastActiveAt = t;
      return ok({ post: enrichPost(db, post) });
    }, { reason: 'create-post' });
  } catch {
    return fail('本地存储空间不足，请减少图片数量或压缩后再试');
  }
}

async function updatePost(id, patch) {
  patch = patch || {};
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('请先登录');
      const post = findPostIn(db, id);
      if (!post) return fail('动态不存在或已被删除');
      if (post.authorId !== me.id) return fail('只能编辑自己发布的动态');
      if (post.status === 'taken_down') return fail('该动态已被管理员下架，暂不可编辑');
      const content = patch.content !== undefined ? String(patch.content || '').trim() : post.content;
      if (content.length > MAX_CONTENT) return fail('正文最多 ' + MAX_CONTENT + ' 字');
      let images = post.images;
      if (patch.images !== undefined) {
        const imgRes = normalizeImages(patch.images);
        if (imgRes.error) return fail(imgRes.error);
        images = imgRes.images;
      }
      if (!content && images.length === 0) return fail('请写点内容或至少保留一张图片');
      const visibility = patch.visibility !== undefined ? patch.visibility : post.visibility;
      if (VALID_VISIBILITY.indexOf(visibility) === -1) return fail('可见范围不合法');
      let coverIndex = patch.coverIndex !== undefined ? parseInt(patch.coverIndex, 10) : post.coverIndex;
      if (!(coverIndex >= 0 && coverIndex < images.length)) coverIndex = 0;
      post.content = content;
      post.images = images;
      post.visibility = visibility;
      post.topics = patch.topics !== undefined ? normalizeTopics(patch.topics) : post.topics;
      post.coverIndex = coverIndex;
      post.updatedAt = now();
      return ok({ post: enrichPost(db, post) });
    }, { reason: 'update-post' });
  } catch {
    return fail('保存失败：本地存储空间不足');
  }
}

async function deletePost(id) {
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('请先登录');
      const index = db.posts.findIndex(function (post) { return post.id === id; });
      if (index === -1) return fail('动态不存在或已被删除');
      const post = db.posts[index];
      const admin = isAdminUser(me);
      if (post.status === 'taken_down' && !admin) return fail('已下架动态仅管理员可删除');
      if (post.authorId !== me.id && !admin) return fail('只能删除自己的动态');
      db.posts.splice(index, 1);
      return ok({ id: id });
    }, { reason: 'delete-post' });
  } catch {
    return fail('删除失败：本地存储空间不足');
  }
}

async function toggleLike(id) {
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('登录后才能点赞');
      const post = findPostIn(db, id);
      if (!post || post.status !== 'normal') return fail('动态不存在或已下架');
      if (!canViewPostIn(db, post, me.id)) return fail('无权操作该动态');
      const index = post.likes.indexOf(me.id);
      let liked;
      if (index > -1) { post.likes.splice(index, 1); liked = false; }
      else { post.likes.push(me.id); liked = true; }
      return ok({ liked: liked, likeCount: post.likes.length });
    }, { reason: 'like' });
  } catch {
    return fail('保存失败：本地存储空间不足');
  }
}

async function toggleFavorite(id) {
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('登录后才能收藏');
      const post = findPostIn(db, id);
      if (!post || post.status !== 'normal') return fail('动态不存在或已下架');
      if (!canViewPostIn(db, post, me.id)) return fail('无权操作该动态');
      const index = post.favorites.indexOf(me.id);
      let favorited;
      if (index > -1) { post.favorites.splice(index, 1); favorited = false; }
      else { post.favorites.push(me.id); favorited = true; }
      return ok({ favorited: favorited, favoriteCount: post.favorites.length });
    }, { reason: 'favorite' });
  } catch {
    return fail('保存失败：本地存储空间不足');
  }
}

async function repost(id) {
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('登录后才能转发');
      const post = findPostIn(db, id);
      if (!post || post.status !== 'normal') return fail('动态不存在或已下架');
      if (!canViewPostIn(db, post, me.id)) return fail('无权操作该动态');
      const index = post.reposts.findIndex(function (item) { return item.userId === me.id; });
      let reposted;
      if (index > -1) { post.reposts.splice(index, 1); reposted = false; }
      else { post.reposts.push({ userId: me.id, createdAt: now() }); reposted = true; }
      return ok({ reposted: reposted, repostCount: post.reposts.length });
    }, { reason: 'repost' });
  } catch {
    return fail('保存失败：本地存储空间不足');
  }
}

async function addComment(id, content, image) {
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('登录后才能评论');
      const post = findPostIn(db, id);
      if (!post || post.status !== 'normal') return fail('动态不存在或已下架');
      if (!canViewPostIn(db, post, me.id)) return fail('无权评论该动态');
      const text = String(content || '').trim();
      if (image !== undefined && image !== null && image !== '' && typeof image !== 'string') return fail('评论图片地址不合法');
      const rawImage = typeof image === 'string' ? image : '';
      if (text.length > MAX_COMMENT) return fail('评论最多 ' + MAX_COMMENT + ' 字');
      if (text.length > 150 && rawImage) return fail('带图评论的文字请控制在 150 字以内');
      let img = '';
      if (rawImage) {
        if (rawImage.length > 1.5 * 1024 * 1024) return fail('评论图片体积过大，请更换一张');
        try { img = normalizeImageSrc(rawImage); } catch { return fail('评论图片地址不合法'); }
      }
      if (!text && !img) return fail('评论内容不能为空');
      const comment = { id: genId('c'), authorId: me.id, content: text, image: img, createdAt: now() };
      post.comments.push(comment);
      return ok({ comment: enrichComment(db, comment), commentCount: post.comments.length });
    }, { reason: 'comment' });
  } catch {
    return fail('评论失败：本地存储空间不足');
  }
}

async function deleteComment(postId, commentId) {
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('请先登录');
      const post = findPostIn(db, postId);
      if (!post) return fail('动态不存在或已被删除');
      const index = post.comments.findIndex(function (comment) { return comment.id === commentId; });
      if (index === -1) return fail('评论不存在或已被删除');
      const comment = post.comments[index];
      const admin = isAdminUser(me);
      if (post.status === 'taken_down' && !admin) return fail('已下架动态的评论仅管理员可删除');
      if (comment.authorId !== me.id && post.authorId !== me.id && !admin) return fail('无权删除这条评论');
      post.comments.splice(index, 1);
      return ok({ commentCount: post.comments.length });
    }, { reason: 'delete-comment' });
  } catch {
    return fail('删除失败：本地存储空间不足');
  }
}

function saveDraft(uid, draft) {
  if (typeof uid !== 'string' || !uid.trim()) return false;
  if (draft !== undefined && draft !== null && !isPlainObject(draft)) return false;
  try {
    return core.localSet(KEYS.DRAFT_PREFIX + uid.trim(), JSON.stringify(draft || {}));
  } catch {
    return false;
  }
}

function getDraft(uid) {
  if (typeof uid !== 'string' || !uid.trim()) return null;
  const key = KEYS.DRAFT_PREFIX + uid.trim();
  const raw = core.localGet(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      core.localRemove(key);
      return null;
    }
    return parsed;
  } catch {
    core.localRemove(key);
    return null;
  }
}

function clearDraft(uid) {
  if (typeof uid !== 'string' || !uid.trim()) return false;
  core.localRemove(KEYS.DRAFT_PREFIX + uid.trim());
  return true;
}

export {
  listPosts, getPost, createPost, updatePost, deletePost, toggleLike,
  toggleFavorite, repost, addComment, deleteComment, saveDraft, getDraft, clearDraft
};
