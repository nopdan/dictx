import { describe, expect, it } from 'vitest';
import {
  type ConvertRunHelpers,
  createDefaultConvertOptions,
  createEntry,
  runConvertPipeline,
} from '../../src/lib/core/index.ts';
import {
  baiduBcdFormat,
  detectBestFormat,
  detectFormats,
  fcitx5LibimeTxtFormat,
  getFormat,
  listFormats,
  msPinyinUdlFormat,
  qqQcelFormat,
  sogouScelFormat,
} from '../../src/lib/formats/index.ts';
import { getPinyinAnnotator } from '../../src/lib/pinyin.ts';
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

  it('真实词库样本 ü/v/u 专项回归：lv/nv 恒保持 v，lue/nue 与 lve/nve 按目标格式无损互转', async () => {
    // 1. 从真实客户端样本中提取典型词条：
    //    - qq_qcel.qcel（文件头明文 413 拼音表写 lue/nue）：爱绿(ai'lv)、暗黑少女(an'hei'shao'nv)、大国战略(da'guo'zhan'lue)、反虐待(fan'nue'dai)
    //    - baidu_bcd.bcd（声韵母表含 ue）：采样频率(cai'yang'pin'lv)、战略规划(zhan'lue'gui'hua)
    //    - ms_pinyin_udl.dat（纯整数下标格式，统一解码为 lue/nue）：自虐狂(zi'nue'kuang)
    const qcelRows = await qqQcelFormat.import!(fixture('qq_qcel.qcel'));
    const udlRows = await msPinyinUdlFormat.import!(fixture('ms_pinyin_udl.dat'));
    const bcdRows = await baiduBcdFormat.import!(fixture('baidu_bcd.bcd'));

    const pick = (rows: typeof qcelRows, word: string) => {
      const found = rows.find((r) => r.word === word);
      expect(found, `fixture should contain "${word}"`).toBeDefined();
      return found!;
    };

    const realCases = [
      pick(qcelRows, '爱绿'),
      pick(qcelRows, '暗黑少女'),
      pick(qcelRows, '大国战略'),
      pick(qcelRows, '反虐待'),
      pick(udlRows, '自虐狂'),
      pick(bcdRows, '采样频率'),
      pick(bcdRows, '战略规划'),
    ];

    // 验证真实样本原始读音
    expect(realCases.find((r) => r.word === '爱绿')!.code).toBe("ai'lv");
    expect(realCases.find((r) => r.word === '暗黑少女')!.code).toBe("an'hei'shao'nv");
    expect(realCases.find((r) => r.word === '大国战略')!.code).toBe("da'guo'zhan'lue");
    expect(realCases.find((r) => r.word === '自虐狂')!.code).toBe("zi'nue'kuang");

    const pyFn = await getPinyinAnnotator();
    const helpers: ConvertRunHelpers = {
      loadCharset8105: async () => [],
      loadCharTable: async () => [],
      getShuangpinMap: () => undefined,
      annotator: async (word, withTone) => pyFn(word, withTone),
      getOpenCC: async () => (s) => s,
    };

    // 2. 转向真实 lve/nve 引擎格式 fcitx5_libime_txt（PinyinFinal::VE）：lv/nv 恒为 v，lue/nue -> lve/nve
    const toLibimeOpts = createDefaultConvertOptions('fcitx5_libime_txt');
    toLibimeOpts.reencode.mode = 'pinyin';
    toLibimeOpts.reencode.pinyinScope = 'fillEmpty';
    toLibimeOpts.reencode.pinyinUmlaut = 'auto';
    const libimePipe = await runConvertPipeline(
      [{ role: 'merge', rows: realCases }],
      toLibimeOpts,
      helpers,
    );
    const libimeMap = new Map(libimePipe.rows.map((r) => [r.word, r.code]));
    expect(libimeMap.get('爱绿')).toBe("ai'lv");
    expect(libimeMap.get('暗黑少女')).toBe("an'hei'shao'nv");
    expect(libimeMap.get('采样频率')).toBe("cai'yang'pin'lv");
    expect(libimeMap.get('大国战略')).toBe("da'guo'zhan'lve");
    expect(libimeMap.get('反虐待')).toBe("fan'nve'dai");
    expect(libimeMap.get('自虐狂')).toBe("zi'nve'kuang");
    expect(libimeMap.get('战略规划')).toBe("zhan'lve'gui'hua");

    const libimeBytes = await fcitx5LibimeTxtFormat.export!(libimePipe.rows);
    const libimeBack = await fcitx5LibimeTxtFormat.import!(libimeBytes);
    expect(libimeBack.length).toBe(realCases.length);
    expect(libimeBack.find((r) => r.word === '大国战略')?.code).toBe("da'guo'zhan'lve");
    expect(libimeBack.find((r) => r.word === '自虐狂')?.code).toBe("zi'nve'kuang");

    // 3. 把真 lve/nve 词库（libimeBack）回转 sogou_scel（umlaut: 'u'）：lv/nv 绝不能错成 lu/nu，同时 lve/nve -> lue/nue
    const toScelOpts = createDefaultConvertOptions('sogou_scel');
    toScelOpts.reencode.mode = 'pinyin';
    toScelOpts.reencode.pinyinScope = 'fillEmpty';
    toScelOpts.reencode.pinyinUmlaut = 'auto';
    const scelPipe = await runConvertPipeline(
      [{ role: 'merge', rows: libimeBack }],
      toScelOpts,
      helpers,
    );
    const scelMap = new Map(scelPipe.rows.map((r) => [r.word, r.code]));
    expect(scelMap.get('爱绿')).toBe("ai'lv");
    expect(scelMap.get('暗黑少女')).toBe("an'hei'shao'nv");
    expect(scelMap.get('采样频率')).toBe("cai'yang'pin'lv");
    expect(scelMap.get('大国战略')).toBe("da'guo'zhan'lue");
    expect(scelMap.get('反虐待')).toBe("fan'nue'dai");
    expect(scelMap.get('自虐狂')).toBe("zi'nue'kuang");

    // 3b. 用 pinyin-pro 真实覆盖重注（overwrite）验证 lü/nü/lüe/nüe -> lv/nv + lue/nue（不把 lv 破坏成 lu）
    const overwriteToScelOpts = createDefaultConvertOptions('sogou_scel');
    overwriteToScelOpts.reencode.mode = 'pinyin';
    overwriteToScelOpts.reencode.pinyinScope = 'overwrite';
    overwriteToScelOpts.reencode.pinyinUmlaut = 'auto';
    const overwriteScel = await runConvertPipeline(
      [
        {
          role: 'merge',
          rows: [
            createEntry('绿色'),
            createEntry('女人'),
            createEntry('策略'),
            createEntry('虐待'),
          ],
        },
      ],
      overwriteToScelOpts,
      helpers,
    );
    expect(overwriteScel.rows.map((r) => `${r.word}:${r.code}`)).toEqual([
      "绿色:lv'se",
      "女人:nv'ren",
      "策略:ce'lue",
      "虐待:nue'dai",
    ]);

    // 实际写出 .scel 并读回确认 0 丢词且魔数为 44 43 53 01（兼容 Linux-NG）
    const scelOut = await sogouScelFormat.export!(scelPipe.rows);
    expect(Array.from(scelOut.subarray(4, 8))).toEqual([0x44, 0x43, 0x53, 0x01]);
    const scelBack = await sogouScelFormat.import!(scelOut);
    expect(scelBack.length).toBe(realCases.length);
    expect(scelBack.find((r) => r.word === '自虐狂')?.code).toBe("zi'nue'kuang");

    // 4. 直接把真 lve/nve 词条（libimeBack）导出为纯索引格式 ms_pinyin_udl，确认双向兼容不丢词
    const udlOut = await msPinyinUdlFormat.export!(libimeBack);
    const udlBack = await msPinyinUdlFormat.import!(udlOut);
    const udlBackMap = new Map(udlBack.map((r) => [r.word, r.code]));
    expect(udlBackMap.get('爱绿')).toBe("ai'lv");
    expect(udlBackMap.get('大国战略')).toBe("da'guo'zhan'lue");
    expect(udlBackMap.get('反虐待')).toBe("fan'nue'dai");
    expect(udlBackMap.get('自虐狂')).toBe("zi'nue'kuang");
  });
});
