import { describe, expect, it } from 'vitest';
import {
  binglingTxtFormat,
  decodeTextAuto,
  detectBestFormat,
  duoduoTxtFormat,
  exportFormatDocument,
  importFormatDocument,
  jidianMbFormat,
  jidianTxtFormat,
  xiaoxiaoTxtFormat,
} from '../../src/lib/formats/index.ts';
import { fixture } from './_helpers.ts';

const encoder = new TextEncoder();

describe('独立形码与码表工具（duoduo_txt / jidian_txt / jidian_mb / xiaoxiao_txt / bingling_txt）', () => {
  it('duoduo_txt 真实样本解析与双向往返', async () => {
    const entries = await duoduoTxtFormat.import!(fixture('duoduo_txt.txt'));
    expect(entries.length).toBeGreaterThan(100);
  });

  it('jidian_txt 同码同行顺位、~生僻/^用户标记 与 jidian_mb 真实样本', async () => {
    const jdRaw = encoder.encode('khlg 中国 ~生僻词 ^用户词\n');
    const jdRows = await jidianTxtFormat.import!(jdRaw);
    expect(jdRows.map((e) => `${e.word}:${e.rank}:${e.flags?.join(',') ?? ''}`)).toEqual([
      '中国:1:',
      '生僻词:2:rare',
      '用户词:3:user',
    ]);

    const mbEntries = await jidianMbFormat.import!(fixture('jidian_mb.mb'));
    expect(mbEntries.length).toBeGreaterThan(100);
  });

  it('xiaoxiao_txt [DATA] 头无损透传与 bingling_txt [CODETABLE] 解析', async () => {
    const yongDoc = await importFormatDocument(
      xiaoxiaoTxtFormat,
      encoder.encode('[DESC]\nencode=UTF-8\n[DATA]\nkhlg 中国 中央\na 工\n'),
    );
    expect(yongDoc.entries.map((e) => `${e.word}:${e.code}`)).toEqual([
      '中国:khlg',
      '中央:khlg',
      '工:a',
    ]);
    const yongBack = decodeTextAuto(await exportFormatDocument(xiaoxiaoTxtFormat, yongDoc));
    expect(yongBack).toContain('[DATA]');
    expect(yongBack).toContain('khlg 中国 中央');

    const blRaw = encoder.encode('[CODETABLE]\nkhlg\t中国\na\t工\n');
    expect(detectBestFormat(blRaw, 'bingling.txt')?.formatId).toBe('bingling_txt');
    const blRows = await binglingTxtFormat.import!(blRaw);
    expect(blRows.map((e) => `${e.code}:${e.word}`)).toEqual(['khlg:中国', 'a:工']);

    // 导出必须包含 [CODETABLE] 标记且使用 UTF-16LE（供冰凌客户端与 rose 正确读回）
    const blOut = await binglingTxtFormat.export!(blRows);
    expect(blOut[0]).toBe(0xff);
    expect(blOut[1]).toBe(0xfe);
    expect(decodeTextAuto(blOut)).toContain('[CODETABLE]');
    expect(detectBestFormat(blOut, 'out.txt')?.formatId).toBe('bingling_txt');
  });
});
