import { describe, expect, it } from 'vitest';
import { createEntry } from '../../src/lib/core/index.ts';
import {
  decodeTextAuto,
  detectBestFormat,
  iflyTxtFormat,
  jiajiaTxtFormat,
  kafanPinyinBakFormat,
  kafanWubiBakFormat,
  logcgTxtFormat,
  metasequoiaTxtFormat,
  shouxinTxtFormat,
  ziguangUwlFormat,
} from '../../src/lib/formats/index.ts';
import { fixture } from './_helpers.ts';

describe('其余独立输入法（落格 / 水杉 / 手心 / 讯飞 / 加加 / 紫光 / 卡饭）', () => {
  it('真实样本导入：jiajia_txt / ziguang_uwl / kafan_pinyin_bak / kafan_wubi_bak', async () => {
    const jj = await jiajiaTxtFormat.import!(fixture('jiajia_txt.txt'));
    expect(jj.length).toBeGreaterThan(100);

    const uwl = await ziguangUwlFormat.import!(fixture('ziguang_uwl.uwl'));
    expect(uwl.length).toBeGreaterThan(100);

    const kfPy = await kafanPinyinBakFormat.import!(fixture('kafan_pinyin_bak.dict'));
    expect(kfPy.length).toBeGreaterThan(10);

    const kfWb = await kafanWubiBakFormat.import!(fixture('kafan_wubi_bak.dict'));
    expect(kfWb.length).toBeGreaterThan(10);
  });

  it('落格 / 水杉 / 手心 / 讯飞 双向往返与编码边界', async () => {
    // 落格：倒序权重 0 最高
    const logcgBytes = await logcgTxtFormat.export!([
      createEntry('高频词', { code: "gao'pin'ci", frequency: 10000 }),
      createEntry('低频词', { code: "di'pin'ci", frequency: 10 }),
    ]);
    const logcgLines = decodeTextAuto(logcgBytes).trim().split('\n');
    expect(Number(logcgLines[0]!.split('\t')[2])).toBeLessThan(
      Number(logcgLines[1]!.split('\t')[2]),
    );
    const logcgBack = await logcgTxtFormat.import!(logcgBytes);
    expect(logcgBack[0]!.frequency ?? 0).toBeGreaterThan(logcgBack[1]!.frequency ?? 0);

    // 水杉：UTF-8 BOM + lue→lve + 字数≠音节数过滤
    const sspyBytes = await metasequoiaTxtFormat.export!([
      createEntry('策略', { code: 'ce lue', frequency: 50 }),
      createEntry('长度不匹配', { code: 'chang du', frequency: 10 }),
    ]);
    expect([...sspyBytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const sspyBack = await metasequoiaTxtFormat.import!(sspyBytes);
    expect(sspyBack.map((e) => `${e.word}:${e.code}:${e.frequency}`)).toEqual(["策略:ce'lve:50"]);

    // 手心：UTF-16LE
    const sxBytes = await shouxinTxtFormat.export!([
      createEntry('中国', { code: 'zhong guo', frequency: 99 }),
    ]);
    expect([...sxBytes.subarray(0, 2)]).toEqual([0xff, 0xfe]);
    const sxBack = await shouxinTxtFormat.import!(sxBytes);
    expect(sxBack.map((e) => `${e.word}:${e.code}:${e.frequency}`)).toEqual(["中国:zhong'guo:99"]);

    // 讯飞：官方 # 注释头 + 2..16 字纯词组
    const iflyBytes = await iflyTxtFormat.export!([
      createEntry('单', { code: 'dan' }),
      createEntry('人工智能', { code: 'ren gong zhi neng' }),
      createEntry('深度学习', { code: 'shen du xue xi' }),
    ]);
    expect(detectBestFormat(iflyBytes, 'ifly_dict.txt')?.formatId).toBe('ifly_txt');
    const iflyBack = await iflyTxtFormat.import!(iflyBytes);
    expect(iflyBack.map((e) => e.word)).toEqual(['人工智能', '深度学习']);
  });
});
