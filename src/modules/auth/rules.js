/* ============================================================
   荔园圈 · 用户系统 · 格式校验规则（src/modules/auth/rules.js）
   学号、密码、昵称格式规则仅供 auth/page.js 与 auth/data.js 共用。
   兴趣标签与数据层共用 core/words.js 的拆分规则。
   ============================================================ */

import { MAX_WORD_LEN, splitWords } from '../../core/words.js';

const STUDENT_ID_RE = /^[A-Za-z0-9]{5,20}$/;
const MAX_TAGS = 5;
const MAX_TAG_LEN = MAX_WORD_LEN;

export function validateStudentId(value, checkReserved) {
  const v = String(value || '').trim();
  if (!v) return 'Please enter your student ID';
  if (!STUDENT_ID_RE.test(v)) return 'Student ID must be 5–20 letters or digits';
  if (checkReserved && v.toLowerCase() === 'admin') return 'This student ID is already taken';
  return '';
}

export function validatePassword(value) {
  const v = String(value || '');
  if (!v) return 'Please enter a password';
  if (v.length < 6 || v.length > 32) return 'Password must be 6–32 characters';
  if (!/[A-Za-z]/.test(v) || !/\d/.test(v)) return 'Password must contain both letters and digits';
  return '';
}

export function validateNicknameFormat(value) {
  const v = String(value || '').trim();
  if (!v) return 'Please enter a nickname';
  if (v.length < 2 || v.length > 16) return 'Nickname must be 2–16 characters';
  return '';
}

function parseTags(input) {
  return splitWords(input);
}

function validateTag(value) {
  const tag = String(value || '').trim();
  if (!tag) return 'Please enter a tag';
  if (Array.from(tag).length > MAX_TAG_LEN) return 'Each tag must be at most 12 characters';
  return '';
}

function validateTagList(tags) {
  if (!Array.isArray(tags)) return 'Invalid tag format';
  if (tags.length > MAX_TAGS) return 'You can choose up to 5 interest tags';
  const seen = new Set();
  for (const tag of tags) {
    const error = validateTag(tag);
    if (error) return error;
    const key = String(tag).toLowerCase();
    if (seen.has(key)) return 'This tag has already been added';
    seen.add(key);
  }
  return '';
}

export { MAX_TAGS, MAX_TAG_LEN, parseTags, validateTag, validateTagList };
