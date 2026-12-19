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
  if (!v) return '请输入学号';
  if (!STUDENT_ID_RE.test(v)) return '学号需为 5–20 位字母或数字';
  if (checkReserved && v.toLowerCase() === 'admin') return '该学号已被占用';
  return '';
}

export function validatePassword(value) {
  const v = String(value || '');
  if (!v) return '请输入密码';
  if (v.length < 6 || v.length > 32) return '密码长度需为 6–32 位';
  if (!/[A-Za-z]/.test(v) || !/\d/.test(v)) return '密码需同时包含字母和数字';
  return '';
}

export function validateNicknameFormat(value) {
  const v = String(value || '').trim();
  if (!v) return '请输入昵称';
  if (v.length < 2 || v.length > 16) return '昵称长度需为 2–16 个字符';
  return '';
}

function parseTags(input) {
  return splitWords(input);
}

function validateTag(value) {
  const tag = String(value || '').trim();
  if (!tag) return '请输入标签内容';
  if (Array.from(tag).length > MAX_TAG_LEN) return '单个标签不超过 12 个字符';
  return '';
}

function validateTagList(tags) {
  if (!Array.isArray(tags)) return '标签格式不合法';
  if (tags.length > MAX_TAGS) return '最多选择 5 个兴趣标签';
  const seen = new Set();
  for (const tag of tags) {
    const error = validateTag(tag);
    if (error) return error;
    const key = String(tag).toLowerCase();
    if (seen.has(key)) return '该标签已添加';
    seen.add(key);
  }
  return '';
}

export { MAX_TAGS, MAX_TAG_LEN, parseTags, validateTag, validateTagList };
