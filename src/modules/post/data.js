/* ============================================================
   荔园圈 · post 模块 · 数据层（src/modules/post/data.js）
   所有写操作通过 core.mutate 在最新草稿上原子提交。
   ============================================================ */

import { core } from '../../core/store-core.js';
import { listPostsIn, precheckListPosts } from './query.js';

const {
  VALID_VISIBILITY, MAX_CONTENT, MAX_COMMENT, KEYS,
  now, clone, genId, ok, fail, prepareRead, mutate,
  findUserIn, findPostIn, publicUser, currentUserRaw, isPlainObject,
  normalizeTopics, normalizeImages, normalizeImageSrc,
  isAdminUser, canViewPostIn, hotScore,
  enrichPost, enrichComment, resolveViewerId
} = core;

async function listPosts(opts) {
  const early = precheckListPosts(opts);
  if (early) return early;
  const db = await prepareRead();
  return listPostsIn(db, opts);
}

async function getPost(id, viewerId) {
  const db = await prepareRead();
  const post = findPostIn(db, id);
  if (!post) return fail('This post does not exist or has been deleted', { code: 'POST_NOT_FOUND' });
  const uid = resolveViewerId(db, viewerId);
  const viewer = uid ? findUserIn(db, uid) : null;
  const admin = isAdminUser(viewer);
  if (post.status === 'taken_down' && !admin) return fail('This post has been taken down by an administrator', { forbidden: true, code: 'POST_TAKEN_DOWN' });
  if (!admin && !canViewPostIn(db, post, uid)) return fail('You cannot view this post (visible only to the author and mutual followers)', { forbidden: true, code: 'POST_FORBIDDEN' });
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
    canView: true,
    canInteract: post.status === 'normal' && canViewPostIn(db, post, uid)
  });
}

async function createPost(data) {
  data = data || {};
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('Please log in before publishing a post');
      if (data.expectedAuthorId !== undefined && data.expectedAuthorId !== me.id) {
        return fail('Your account changed, please submit again');
      }
      const content = String(data.content || '').trim();
      if (content.length > MAX_CONTENT) return fail('Post text can be at most ' + MAX_CONTENT + ' characters');
      const imgRes = normalizeImages(data.images);
      if (imgRes.error) return fail(imgRes.error);
      const images = imgRes.images;
      if (!content && images.length === 0) return fail('Write something or upload at least one image');
      const visibility = data.visibility || 'public';
      if (VALID_VISIBILITY.indexOf(visibility) === -1) return fail('Invalid visibility setting');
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
    return fail('Local storage is full. Try fewer or smaller images.');
  }
}

async function updatePost(id, patch) {
  patch = patch || {};
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('Please log in first');
      const post = findPostIn(db, id);
      if (!post) return fail('This post does not exist or has been deleted');
      if (post.authorId !== me.id) return fail('You can only edit your own posts');
      if (post.status === 'taken_down') return fail('This post has been taken down by an administrator and cannot be edited');
      const content = patch.content !== undefined ? String(patch.content || '').trim() : post.content;
      if (content.length > MAX_CONTENT) return fail('Post text can be at most ' + MAX_CONTENT + ' characters');
      let images = post.images;
      if (patch.images !== undefined) {
        const imgRes = normalizeImages(patch.images);
        if (imgRes.error) return fail(imgRes.error);
        images = imgRes.images;
      }
      if (!content && images.length === 0) return fail('Write something or keep at least one image');
      const visibility = patch.visibility !== undefined ? patch.visibility : post.visibility;
      if (VALID_VISIBILITY.indexOf(visibility) === -1) return fail('Invalid visibility setting');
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
    return fail('Save failed: local storage is full');
  }
}

async function deletePost(id) {
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('Please log in first');
      const index = db.posts.findIndex(function (post) { return post.id === id; });
      if (index === -1) return fail('This post does not exist or has been deleted');
      const post = db.posts[index];
      const admin = isAdminUser(me);
      if (post.status === 'taken_down' && !admin) return fail('Only administrators can delete a taken-down post');
      if (post.authorId !== me.id && !admin) return fail('You can only delete your own posts');
      db.posts.splice(index, 1);
      return ok({ id: id });
    }, { reason: 'delete-post' });
  } catch {
    return fail('Delete failed: local storage is full');
  }
}

async function toggleLike(id) {
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('Log in to like posts');
      const post = findPostIn(db, id);
      if (!post || post.status !== 'normal') return fail('This post does not exist or has been taken down');
      if (!canViewPostIn(db, post, me.id)) return fail('You cannot perform this action on the post');
      const index = post.likes.indexOf(me.id);
      let liked;
      if (index > -1) { post.likes.splice(index, 1); liked = false; }
      else { post.likes.push(me.id); liked = true; }
      return ok({ liked: liked, likeCount: post.likes.length });
    }, { reason: 'like' });
  } catch {
    return fail('Save failed: local storage is full');
  }
}

async function toggleFavorite(id) {
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('Log in to favorite posts');
      const post = findPostIn(db, id);
      if (!post || post.status !== 'normal') return fail('This post does not exist or has been taken down');
      if (!canViewPostIn(db, post, me.id)) return fail('You cannot perform this action on the post');
      const index = post.favorites.indexOf(me.id);
      let favorited;
      if (index > -1) { post.favorites.splice(index, 1); favorited = false; }
      else { post.favorites.push(me.id); favorited = true; }
      return ok({ favorited: favorited, favoriteCount: post.favorites.length });
    }, { reason: 'favorite' });
  } catch {
    return fail('Save failed: local storage is full');
  }
}

async function repost(id) {
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('Log in to repost posts');
      const post = findPostIn(db, id);
      if (!post || post.status !== 'normal') return fail('This post does not exist or has been taken down');
      if (!canViewPostIn(db, post, me.id)) return fail('You cannot perform this action on the post');
      const index = post.reposts.findIndex(function (item) { return item.userId === me.id; });
      let reposted;
      if (index > -1) { post.reposts.splice(index, 1); reposted = false; }
      else { post.reposts.push({ userId: me.id, createdAt: now() }); reposted = true; }
      return ok({ reposted: reposted, repostCount: post.reposts.length });
    }, { reason: 'repost' });
  } catch {
    return fail('Save failed: local storage is full');
  }
}

async function addComment(id, content, image, expectedAuthorId) {
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('Log in to comment');
      if (expectedAuthorId !== undefined && expectedAuthorId !== me.id) {
        return fail('Your account changed, please submit again');
      }
      const post = findPostIn(db, id);
      if (!post || post.status !== 'normal') return fail('This post does not exist or has been taken down');
      if (!canViewPostIn(db, post, me.id)) return fail('You cannot comment on this post');
      const text = String(content || '').trim();
      if (image !== undefined && image !== null && image !== '' && typeof image !== 'string') return fail('Invalid comment image URL');
      const rawImage = typeof image === 'string' ? image : '';
      if (text.length > MAX_COMMENT) return fail('Comments can be at most ' + MAX_COMMENT + ' characters');
      if (text.length > 150 && rawImage) return fail('Text in a comment with an image must be within 150 characters');
      let img = '';
      if (rawImage) {
        if (rawImage.length > 1.5 * 1024 * 1024) return fail('Comment image is too large; please choose another one');
        try { img = normalizeImageSrc(rawImage); } catch { return fail('Invalid comment image URL'); }
      }
      if (!text && !img) return fail('Comment cannot be empty');
      const comment = { id: genId('c'), authorId: me.id, content: text, image: img, createdAt: now() };
      post.comments.push(comment);
      return ok({ comment: enrichComment(db, comment), commentCount: post.comments.length });
    }, { reason: 'comment' });
  } catch {
    return fail('Comment failed: local storage is full');
  }
}

async function deleteComment(postId, commentId) {
  try {
    return await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('Please log in first');
      const post = findPostIn(db, postId);
      if (!post) return fail('This post does not exist or has been deleted');
      const index = post.comments.findIndex(function (comment) { return comment.id === commentId; });
      if (index === -1) return fail('This comment does not exist or has been deleted');
      const comment = post.comments[index];
      const admin = isAdminUser(me);
      if (post.status === 'taken_down' && !admin) return fail('Only administrators can delete comments on a taken-down post');
      if (comment.authorId !== me.id && post.authorId !== me.id && !admin) return fail('You cannot delete this comment');
      post.comments.splice(index, 1);
      return ok({ commentCount: post.comments.length });
    }, { reason: 'delete-comment' });
  } catch {
    return fail('Delete failed: local storage is full');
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
