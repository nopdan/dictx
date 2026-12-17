export type PinyinAnnotatorFn = (word: string, withTone?: boolean) => string[];

let cachedAnnotator: PinyinAnnotatorFn | null = null;

/**
 * 按需懒加载 pinyin-pro，为中文词组自动标注拼音音节数组（自动多音字消歧，ü -> v）
 */
export async function getPinyinAnnotator(): Promise<PinyinAnnotatorFn> {
  if (cachedAnnotator) return cachedAnnotator;

  const { pinyin } = await import('pinyin-pro');
  cachedAnnotator = (word: string, withTone = false): string[] => {
    const raw = pinyin(word, {
      toneType: withTone ? 'num' : 'none',
      type: 'array',
      v: true,
    });
    return raw.map((s) => s.trim().toLowerCase()).filter(Boolean);
  };
  return cachedAnnotator;
}
