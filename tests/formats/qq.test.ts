import { describe, expect, it } from 'vitest';
import { createEntry } from '../../src/lib/core/index.ts';
import {
  decodeTextAuto,
  detectBestFormat,
  qqPhraseFormat,
  qqQcelFormat,
  qqQpydFormat,
  qqTxtFormat,
} from '../../src/lib/formats/index.ts';
import { fixture } from './_helpers.ts';

describe('QQ 生态（qq_qcel / qq_qpyd / qq_txt / qq_phrase）', () => {
  it('qq_qcel 真实样本解析与双向导出往返', async () => {
    const entries = await qqQcelFormat.import!(fixture('qq_qcel.qcel'));
    expect(entries.length).toBeGreaterThan(20);
    expect(entries.some((e) => e.pinyin && e.pinyin.length > 0)).toBe(true);

    const out = await qqQcelFormat.export!(entries.slice(0, 10));
    // 校验标准 413 拼音表严格止于 zuo 且词条区起始于 0x2628（防止写入多余字母/数字破坏 QCEL/SCEL 兼容）
    const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
    expect(view.getUint32(0x1540, true)).toBe(413);
    expect(view.getUint16(0x2628, true)).toBeGreaterThanOrEqual(1);
    expect(detectBestFormat(out, 'out.qcel')?.formatId).toBe('qq_qcel');
    const back = await qqQcelFormat.import!(out);
    expect(back.length).toBe(10);
  });

  it('qq_qpyd 真实 zlib 压缩样本导入', async () => {
    const entries = await qqQpydFormat.import!(fixture('qq_qpyd.qpyd'));
    expect(entries.length).toBeGreaterThan(20);
    expect(entries[0]!.word.length).toBeGreaterThan(0);
    expect(entries[0]!.code.length).toBeGreaterThan(0);
  });

  it('qq_txt 与 qq_phrase（UTF-16LE + 跳过 $[...] + 逗号短语）双向往返', async () => {
    const txtBytes = await qqTxtFormat.export!([
      createEntry('中国', { code: 'zhong guo', frequency: 980 }),
    ]);
    expect(decodeTextAuto(txtBytes).trim()).toBe("zhong'guo 中国 980");
    expect(detectBestFormat(txtBytes, 'qq_dict.txt')?.formatId).toBe('qq_txt');
    const txtBack = await qqTxtFormat.import!(txtBytes);
    expect(txtBack[0]!.frequency).toBe(980);

    const phraseBytes = await qqPhraseFormat.export!([
      createEntry('Hello, World!', { code: 'hw', rank: 2 }),
      createEntry('中国', { code: 'zg', rank: 1 }),
    ]);
    expect(phraseBytes[0]).toBe(0xff);
    expect(phraseBytes[1]).toBe(0xfe);
    expect(detectBestFormat(phraseBytes, 'qq_phrase.ini')?.formatId).toBe('qq_phrase');
    const phraseBack = await qqPhraseFormat.import!(phraseBytes);
    expect(phraseBack.map((e) => `${e.code}=${e.rank},${e.word}`)).toEqual([
      'hw=2,Hello, World!',
      'zg=1,中国',
    ]);
  });
});
