/* ============================================================
   荔园圈 · 话题与兴趣标签的纯文本拆分、归一化
   ============================================================ */

const MAX_WORD_LEN = 12;

function splitWords(input) {
  const values = Array.isArray(input) ? input : [input];
  const words = [];
  values.forEach(function (raw) {
    if (typeof raw !== 'string' && typeof raw !== 'number') return;
    String(raw).split(/[\s,，、;；]+/).forEach(function (chunk) {
      if (!chunk) return;
      const wrappedTech = chunk.match(/^[#＃]+([A-Za-z][A-Za-z0-9+.-]*)[#＃]{2,}$/);
      if (wrappedTech) {
        words.push(wrappedTech[1] + '#');
        return;
      }
      if (!/^[#＃]/.test(chunk) && /^[A-Za-z][A-Za-z0-9+.-]*#$/.test(chunk)) {
        words.push(chunk);
        return;
      }
      chunk.split(/[#＃]+/).forEach(function (part) {
        const trimmed = part.trim();
        if (trimmed) words.push(trimmed);
      });
    });
  });
  return words;
}

function normalizeWordList(input, max) {
  const out = [];
  const seen = new Set();
  splitWords(input).forEach(function (word) {
    const truncated = Array.from(word).slice(0, MAX_WORD_LEN).join('');
    if (!truncated) return;
    const key = truncated.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(truncated);
  });
  return out.slice(0, max);
}

export { MAX_WORD_LEN, splitWords, normalizeWordList };
