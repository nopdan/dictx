import { describe, expect, it } from 'vitest';
import { createEntry } from '../../src/lib/core/index.ts';
import { applePlistFormat, decodeTextAuto, detectBestFormat } from '../../src/lib/formats/index.ts';

describe('Apple 生态（apple_plist）', () => {
  it('apple_plist XML 特殊字符转义与重复 shortcut 去重保留高频', async () => {
    const plistBytes = await applePlistFormat.export!([
      createEntry('A & B <test>', { code: 'ab' }),
      createEntry('中国', { code: 'zhong guo' }),
    ]);
    expect(detectBestFormat(plistBytes, 'TextSubstitutions.plist')?.formatId).toBe('apple_plist');
    const back = await applePlistFormat.import!(plistBytes);
    expect(back.map((e) => `${e.word}|${e.code}`)).toEqual(['A & B <test>|ab', '中国|zhongguo']);

    const deduped = decodeTextAuto(
      await applePlistFormat.export!(
        [
          createEntry('低频短语', { code: 'zg', frequency: 10 }),
          createEntry('中国', { code: 'zg', frequency: 500 }),
        ],
        { duplicateMode: 'keepMaxFreq' },
      ),
    );
    expect(deduped).toContain('<string>中国</string>');
    expect(deduped).not.toContain('低频短语');
  });
});
