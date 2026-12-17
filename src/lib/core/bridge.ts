import { resolveSogouPinyinIndex } from '../formats/core/codecs/scel-codec.ts';
import { toRunes } from './types.ts';

function isHanChar(ch: string): boolean {
  return /\p{Script=Han}/u.test(ch);
}

/**
 * 基于标准全拼词表对无分隔连写拼音串（如 zhongguo / yinhang / kuaiji）做动态规划切分。
 * 优先返回音节数等于 expectedCount（汉字数）的合法切分，完整保留原多音字读法。
 */
export function segmentCompactPinyinDP(compact: string, expectedCount?: number): string[] | null {
  const s = compact
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z]/g, '');
  if (!s) return null;
  const n = s.length;
  // 限制单条极端超长串避免无意义计算
  if (n > 96) return null;

  const isSyllable = (sub: string): boolean => {
    if (!sub || sub.length > 6) return false;
    return resolveSogouPinyinIndex(sub) !== undefined;
  };

  // dp[i] 保存前 i 个字符切分成 k 个音节的最优路径（按音节数映射）
  const dp: Array<Map<number, string[]>> = Array.from({ length: n + 1 }, () => new Map());
  dp[0]!.set(0, []);

  for (let i = 0; i < n; i++) {
    const states = dp[i]!;
    if (states.size === 0) continue;
    const maxLen = Math.min(6, n - i);
    for (let len = 1; len <= maxLen; len++) {
      const piece = s.slice(i, i + len);
      if (!isSyllable(piece)) continue;
      const nextMap = dp[i + len]!;
      for (const [cnt, path] of states) {
        const nextCnt = cnt + 1;
        if (expectedCount && nextCnt > expectedCount + 2) continue;
        // 若已有相同音节数路径，优先保留单段更长（避免把 zhong 拆成 zho+ng / an+g 等歧义）
        const existing = nextMap.get(nextCnt);
        if (!existing) {
          nextMap.set(nextCnt, [...path, piece]);
        } else if (piece.length > existing[existing.length - 1]!.length) {
          nextMap.set(nextCnt, [...path, piece]);
        }
      }
    }
  }

  const finals = dp[n]!;
  if (finals.size === 0) return null;

  if (expectedCount && finals.has(expectedCount)) {
    return finals.get(expectedCount)!;
  }

  // 无精确匹配时优先取最接近 expectedCount（或音节数最少）的合法切分
  let best: string[] | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const [cnt, path] of finals) {
    const score = expectedCount ? Math.abs(cnt - expectedCount) * 10 + cnt : cnt;
    if (score < bestScore) {
      bestScore = score;
      best = path;
    }
  }
  return best;
}

/**
 * 结合词条汉字与注音器，将连写拼音（如 Gboard 的 zhongguo）高精度还原为音节数组。
 * 优先保留原始连写拼音中的多音字读法（如 yinhang -> ['yin', 'hang']）。
 */
export async function restoreCompactPinyin(
  word: string,
  compactCode: string,
  annotatePinyin?: (word: string) => Promise<string[]>,
): Promise<string[] | null> {
  const clean = compactCode
    .trim()
    .toLowerCase()
    .replaceAll(/['\s]+/g, '');
  if (!clean || !/^[a-z]+$/.test(clean)) return null;

  const hanCount = toRunes(word).filter(isHanChar).length;

  // 1. 先尝试词条注音器精确验证（若拼合后与原串完全一致，直接采用最自然切分）
  if (annotatePinyin && hanCount > 0) {
    try {
      const annotated = (await annotatePinyin(word))
        .map((s) => s.toLowerCase().replaceAll(/[^a-z]/g, ''))
        .filter(Boolean);
      if (annotated.length > 0 && annotated.join('') === clean) {
        return annotated;
      }
    } catch {
      // 回落到 DP 切分
    }
  }

  // 2. 用标准全拼词表做词字对齐 DP 切分（保住原连写串中的多音字读法）
  const segmented = segmentCompactPinyinDP(clean, hanCount > 0 ? hanCount : undefined);
  if (segmented && segmented.length > 0) {
    return segmented;
  }

  return null;
}

/** 判断一条词条编码是否属于“未切分的连写拼音” */
export function isLikelyCompactPinyin(word: string, code: string, codeKind?: string): boolean {
  const trimmed = code.trim();
  if (!trimmed || /[\s']/.test(trimmed)) return false;
  if (!/^[a-z]+$/i.test(trimmed)) return false;
  const hanCount = toRunes(word).filter(isHanChar).length;
  if (hanCount < 2) return false;
  if (codeKind === 'compact_pinyin') return true;
  // 若串长 > 4 且能被 DP 精确切成 hanCount 个合法拼音音节，则极可能是连写拼音
  if (trimmed.length >= hanCount * 2) {
    const seg = segmentCompactPinyinDP(trimmed, hanCount);
    if (seg && seg.length === hanCount) return true;
  }
  return false;
}
