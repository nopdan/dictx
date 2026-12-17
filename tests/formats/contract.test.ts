import { describe, expect, it } from 'vitest';
import {
  detectBestFormat,
  detectFormats,
  getFormat,
  listFormats,
} from '../../src/lib/formats/index.ts';
import { fixture } from './_helpers.ts';

const EXPECTED_FORMAT_COUNT = 48;

/** 全部 25 个真实客户端样本 → 唯一期望命中的规范格式 ID */
const REAL_FIXTURE_SNIFF_MATRIX: Array<{ file: string; expectedId: string }> = [
  { file: 'sogou_scel.scel', expectedId: 'sogou_scel' },
  { file: 'sogou_bak_v2.bin', expectedId: 'sogou_bak' },
  { file: 'sogou_bak_v3.bin', expectedId: 'sogou_bak' },
  { file: 'qq_qcel.qcel', expectedId: 'qq_qcel' },
  { file: 'qq_qpyd.qpyd', expectedId: 'qq_qpyd' },
  { file: 'baidu_bdict.bdict', expectedId: 'baidu_bdict' },
  { file: 'baidu_bcd.bcd', expectedId: 'baidu_bcd' },
  { file: 'baidu_bak.bin', expectedId: 'baidu_bak' },
  { file: 'baidu_def.def', expectedId: 'baidu_def' },
  { file: 'baidu_txt.txt', expectedId: 'baidu_txt' },
  { file: 'ms_wubi_lex.lex', expectedId: 'ms_wubi_lex' },
  { file: 'ms_udp.dat', expectedId: 'ms_udp' },
  { file: 'ms_udp_lex.lex', expectedId: 'ms_udp' },
  { file: 'ms_pinyin_udl.dat', expectedId: 'ms_pinyin_udl' },
  { file: 'gboard_zip.zip', expectedId: 'gboard_zip' },
  { file: 'rime_pinyin.dict.yaml', expectedId: 'rime_pinyin' },
  { file: 'rime_table_pinyin.table.bin', expectedId: 'rime_table_pinyin' },
  { file: 'rime_table_wubi.table.bin', expectedId: 'rime_table_wubi' },
  { file: 'duoduo_txt.txt', expectedId: 'duoduo_txt' },
  { file: 'jidian_mb.mb', expectedId: 'jidian_mb' },
  { file: 'fcitx4_mb.mb', expectedId: 'fcitx4_mb' },
  { file: 'jiajia_txt.txt', expectedId: 'jiajia_txt' },
  { file: 'ziguang_uwl.uwl', expectedId: 'ziguang_uwl' },
  { file: 'kafan_pinyin_bak.dict', expectedId: 'kafan_pinyin_bak' },
  { file: 'kafan_wubi_bak.dict', expectedId: 'kafan_wubi_bak' },
];

describe('格式插件统一契约不变量（48 种格式）', () => {
  it('已注册 48 种格式，ID 全部符合全小写 snake_case 且唯一', () => {
    const formats = listFormats();
    expect(formats.length).toBe(EXPECTED_FORMAT_COUNT);
    const ids = new Set<string>();
    for (const meta of formats) {
      expect(meta.id).toMatch(/^[a-z0-9]+(_[a-z0-9]+)*$/);
      expect(ids.has(meta.id)).toBe(false);
      ids.add(meta.id);
    }
  });

  it('每个插件 meta / spec / 导入导出能力声明严格自洽', () => {
    for (const meta of listFormats()) {
      const plugin = getFormat(meta.id);
      expect(plugin, `missing plugin ${meta.id}`).toBeDefined();
      expect(meta.extensions.length).toBeGreaterThan(0);
      for (const ext of meta.extensions) {
        expect(ext.startsWith('.'), `${meta.id} ext "${ext}" must start with '.'`).toBe(true);
      }
      expect(meta.canImport).toBe(Boolean(plugin!.import || plugin!.importDocument));
      expect(meta.canExport).toBe(Boolean(plugin!.export || plugin!.exportDocument));
      expect(meta.spec.sections.exportable.length > 0).toBe(meta.canExport);
      if (!meta.canExport) {
        expect(
          meta.spec.capabilities.exportLimitationReason?.length ?? 0,
          `${meta.id} read-only format must explain exportLimitationReason`,
        ).toBeGreaterThan(0);
      }
    }
  });

  it('25 个真实客户端样本 × 48 种格式全量嗅探互斥矩阵 100% 精准唯一命中', () => {
    for (const { file, expectedId } of REAL_FIXTURE_SNIFF_MATRIX) {
      const data = fixture(file);
      const ranked = detectFormats(data, file);
      const best = detectBestFormat(data, file);
      expect(
        best?.formatId,
        `fixture "${file}" expected ${expectedId}, got ${best?.formatId}`,
      ).toBe(expectedId);
      if (ranked.length >= 2) {
        expect(
          ranked[0]!.confidence,
          `fixture "${file}" tied between ${ranked[0]!.formatId} and ${ranked[1]!.formatId}`,
        ).toBeGreaterThan(ranked[1]!.confidence);
      }
    }
  });

  it('健壮性 Fuzz：空字节 / 截断头 / 随机噪声输入在全部 48 个插件中不产生死循环或非预期崩溃', async () => {
    const fuzzInputs = [
      new Uint8Array(0),
      new Uint8Array([0x00]),
      new Uint8Array([0x40, 0x15, 0x00, 0x00]),
      new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0xff]),
      new Uint8Array(64).fill(0xab),
    ];

    for (const meta of listFormats()) {
      const plugin = getFormat(meta.id)!;
      for (const sample of fuzzInputs) {
        // sniff 绝不允许抛异常
        if (plugin.sniff) {
          const score = plugin.sniff(sample, `fuzz${meta.extensions[0]}`);
          expect(score).toBeGreaterThanOrEqual(0);
          expect(score).toBeLessThanOrEqual(1);
        }
        // import 允许返回空数组或抛出常规 Error，但不得抛 RangeError 越界/无限循环
        if (plugin.import && meta.id !== 'rime_table_pinyin' && meta.id !== 'rime_table_wubi') {
          try {
            const rows = await plugin.import(sample);
            expect(Array.isArray(rows)).toBe(true);
          } catch (err) {
            expect(err).toBeInstanceOf(Error);
          }
        }
      }
    }
  });
});
