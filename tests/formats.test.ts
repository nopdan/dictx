import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createEntry } from '../src/lib/core/index.ts';
import {
  baiduBakFormat,
  baiduBcdFormat,
  baiduBdictFormat,
  baiduDefFormat,
  computeSogouMd5,
  decodeTextAuto,
  detectBestFormat,
  doubaoFormat,
  exportFormatDocument,
  gboardBinFormat,
  gboardFormat,
  getFormat,
  getFormatSpec,
  googleTxtFormat,
  iflyFormat,
  importFormatDocument,
  jiajiaFormat,
  jidianFormat,
  kafanPinyinBakFormat,
  kafanWubiBakFormat,
  libimeBinFormat,
  libimeFormat,
  libimeWeightToRank,
  listFormats,
  logcgFormat,
  macPlistFormat,
  metasequoiaFormat,
  mspyUdlFormat,
  msudpFormat,
  mswbLexFormat,
  qqPhraseFormat,
  qqQpydFormat,
  rankToLibimeWeight,
  rimePinyinFormat,
  rimeTablePinyinFormat,
  rimeUserDbFormat,
  shouxinFormat,
  snappyDecompress,
  sogouBakFormat,
  sogouScelFormat,
  weTypeFormat,
  xiaoxiaoFormat,
} from '../src/lib/formats/index.ts';
import { getOpenCCConverter } from '../src/lib/opencc.ts';
import { getPinyinAnnotator } from '../src/lib/pinyin.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(join(__dirname, 'fixtures', name)));

describe('@dictx/formats 真实词库样本全量回归测试', () => {
  it('已注册 48 种输入法与通用格式', () => {
    expect(listFormats().length).toBeGreaterThanOrEqual(48);
  });

  it('搜狗拼音备份 sogou_bak v2 加密版与 v3 SGPU 版导入', async () => {
    const v2 = fixture('sogou_bak_v2.bin');
    expect(detectBestFormat(v2, 'sogou_bak_v2.bin')?.formatId).toBe('sogou_bak');
    const v2Entries = await sogouBakFormat.import!(v2);
    expect(v2Entries.length).toBeGreaterThan(20);

    const v3 = fixture('sogou_bak_v3.bin');
    expect(detectBestFormat(v3, 'sogou_bak_v3.bin')?.formatId).toBe('sogou_bak');
    const v3Entries = await sogouBakFormat.import!(v3);
    expect(v3Entries.length).toBeGreaterThan(20);
  });

  it('搜狗细胞词库 sogou.scel 导入、真实官方 MD5 校验和匹配与往返导出', async () => {
    const data = fixture('sogou.scel');
    expect(detectBestFormat(data, 'sogou.scel')?.formatId).toBe('scel');

    const origView = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const calcMd5 = computeSogouMd5(data.subarray(0x1540));
    for (let i = 0; i < 4; i++) {
      expect(calcMd5[i]).toBe(origView.getUint32(0x0c + i * 4, true));
    }

    const entries = await sogouScelFormat.import!(data);
    expect(entries.length).toBeGreaterThan(50);

    const exported = await sogouScelFormat.export!(entries.slice(0, 20));
    const reimported = await sogouScelFormat.import!(exported);
    expect(reimported.length).toBe(20);
    expect(reimported[0]?.word).toBe(entries[0]?.word);
  });

  it('微软自定义短语 UserDefinedPhrase.dat 导入与往返导出', async () => {
    const data = fixture('UserDefinedPhrase.dat');
    expect(detectBestFormat(data, 'UserDefinedPhrase.dat')?.formatId).toBe('msudp');

    const entries = await msudpFormat.import!(data);
    expect(entries.length).toBeGreaterThan(0);

    const exported = await msudpFormat.export!(entries);
    const reimported = await msudpFormat.import!(exported);
    expect(reimported.length).toBe(entries.length);
    expect(reimported[0]?.code).toBe(entries[0]?.code);
  });

  it('微软五笔词典 mswb_lex 与百度手机 def 往返导出', async () => {
    const sample = [
      createEntry('中国', { code: 'khlg', frequency: 50000 }),
      createEntry('工', { code: 'a', frequency: 65000 }),
      createEntry('输入法', { code: 'lwi', frequency: 40000 }),
    ];

    const lexBytes = await mswbLexFormat.export!(sample);
    expect(detectBestFormat(lexBytes, 'ChsWubi.lex')?.formatId).toBe('mswb_lex');
    const lexParsed = await mswbLexFormat.import!(lexBytes);
    expect(lexParsed.map((e) => `${e.word}:${e.code}`)).toEqual([
      '工:a',
      '中国:khlg',
      '输入法:lwi',
    ]);

    const defBytes = await baiduDefFormat.export!(sample);
    expect(detectBestFormat(defBytes, 'custom.def')?.formatId).toBe('def');
    const defParsed = await baiduDefFormat.import!(defBytes);
    expect(defParsed.length).toBe(3);
  });

  it('百度分类词库 .bdict / .bcd 与百度加密备份 .bin', async () => {
    const bdict = fixture('计算机硬件词汇.bdict');
    expect(detectBestFormat(bdict, '计算机硬件词汇.bdict')?.formatId).toBe('bdict');
    const bdictEntries = await baiduBdictFormat.import!(bdict);
    expect(bdictEntries.length).toBeGreaterThan(20);

    const bcd = fixture('baidu.bcd');
    expect(detectBestFormat(bcd, 'baidu.bcd')?.formatId).toBe('bcd');
    const bcdEntries = await baiduBcdFormat.import!(bcd);
    expect(bcdEntries.length).toBeGreaterThan(20);

    const bak = fixture('百度输入法词库导出_2023_12_28.bin');
    expect(detectBestFormat(bak, '百度输入法词库导出_2023_12_28.bin')?.formatId).toBe('baidu_bak');
    const bakEntries = await baiduBakFormat.import!(bak);
    expect(bakEntries.length).toBeGreaterThan(5);
  });

  it('QQ 分类词库 .qpyd、微软自学习 UDL .dat 与 Gboard .zip', async () => {
    const qpyd = fixture('qq.qpyd');
    expect(detectBestFormat(qpyd, 'qq.qpyd')?.formatId).toBe('qpyd');
    const qpydEntries = await qqQpydFormat.import!(qpyd);
    expect(qpydEntries.length).toBeGreaterThan(20);

    const udl = fixture('ChsPinyinUDL.dat');
    expect(detectBestFormat(udl, 'ChsPinyinUDL.dat')?.formatId).toBe('mspy_udl');
    const udlEntries = await mspyUdlFormat.import!(udl);
    expect(udlEntries.length).toBeGreaterThan(5);

    const gboard = fixture('Gboard词库.zip');
    expect(detectBestFormat(gboard, 'Gboard词库.zip')?.formatId).toBe('gboard');
    const gboardEntries = await gboardFormat.import!(gboard);
    expect(gboardEntries.length).toBeGreaterThan(10);

    const rezipped = await gboardFormat.export!(gboardEntries.slice(0, 10));
    const reunzipped = await gboardFormat.import!(rezipped);
    expect(reunzipped.length).toBe(10);
  });

  it('卡饭五笔与拼音备份 .dict 与拼音加加 jiajia.txt', async () => {
    const kfw = fixture('五笔词库备份2023-08-29.dict');
    expect(detectBestFormat(kfw, '五笔词库备份2023-08-29.dict')?.formatId).toBe('kafan_wubi_bak');
    const kfwEntries = await kafanWubiBakFormat.import!(kfw);
    expect(kfwEntries.length).toBeGreaterThan(5);

    const kfp = fixture('拼音词库备份2023-08-19.dict');
    expect(detectBestFormat(kfp, '拼音词库备份2023-08-19.dict')?.formatId).toBe('kafan_pinyin_bak');
    const kfpEntries = await kafanPinyinBakFormat.import!(kfp);
    expect(kfpEntries.length).toBeGreaterThan(5);

    const jj = fixture('jiajia.txt');
    expect(detectBestFormat(jj, 'jiajia.txt')?.formatId).toBe('jiajia');
    const jjEntries = await jiajiaFormat.import!(jj);
    expect(jjEntries.length).toBeGreaterThan(10);
  });

  it('Rime YAML、多多码表、百度拼音文本与 OpenCC 简繁转换', async () => {
    const rimeBytes = fixture('rime_sample.dict.yaml');
    expect(detectBestFormat(rimeBytes, 'rime_sample.dict.yaml')?.formatId).toMatch(/^rime_/);
    expect((await rimePinyinFormat.import!(rimeBytes)).length).toBeGreaterThan(0);

    const duoduoBytes = fixture('duoduo.txt');
    expect(detectBestFormat(duoduoBytes, 'duoduo.txt')?.formatId).toBe('duoduo');
    expect((await getFormat('duoduo')!.import!(duoduoBytes)).length).toBeGreaterThan(10);

    const baiduBytes = fixture('baidupinyin.txt');
    expect(detectBestFormat(baiduBytes, 'baidupinyin.txt')?.formatId).toBe('baidu_txt');
    expect((await getFormat('baidu_txt')!.import!(baiduBytes)).length).toBeGreaterThan(10);

    const s2t = await getOpenCCConverter('s2t');
    expect(s2t('简体中文输入法词库')).toBe('簡體中文輸入法詞庫');

    const annotate = await getPinyinAnnotator();
    expect(annotate('会计')).toEqual(['kuai', 'ji']);
    expect(annotate('中国')).toEqual(['zhong', 'guo']);
  });

  it('原生 WebAssembly 反编译 Rime table.bin', async () => {
    const wasmPath = join(__dirname, '..', 'static', 'assets', 'rime_table_decompiler.wasm');
    const samplePath = 'D:/Code/dictionary/rose/testdata/pinyin_simp.table.bin';
    if (!existsSync(wasmPath) || !existsSync(samplePath)) return;

    const wasmBytes = new Uint8Array(readFileSync(wasmPath));
    const tableBytes = new Uint8Array(readFileSync(samplePath));
    expect(detectBestFormat(tableBytes, 'pinyin_simp.table.bin')?.formatId).toBe(
      'rime_table_pinyin',
    );

    const entries = await rimeTablePinyinFormat.import!(tableBytes, { wasmBytes });
    expect(entries.length).toBeGreaterThan(1000);
  });

  it('回归测试：重编码后导出不残留旧 pinyin、三列 Tab 自动识别、CSV 逗号转义、Rime dictName 与 GB18030 报错', async () => {
    const decoder = new TextDecoder('utf-8');
    const encoder = new TextEncoder();

    // 1. 模拟从 .scel 导入带旧 pinyin 的词条，改码为双拼后导出 Rime/Gboard/搜狗文本/拼音加加
    const reencoded = [
      createEntry('中国', {
        code: 'vs go',
        pinyin: undefined,
        frequency: 100,
        codeKind: 'shuangpin',
      }),
    ];
    const rimeOut = decoder.decode(
      await rimePinyinFormat.export!(reencoded, { dictName: 'my_sp.dict.yaml' }),
    );
    expect(rimeOut).toContain('name: my_sp');
    expect(rimeOut).toContain('中国\tvs go\t100');

    const gboardOut = await gboardFormat.import!(await gboardFormat.export!(reencoded));
    expect(gboardOut[0]?.code).toBe('vsgo');

    const jiajiaOut = decoder.decode(
      await jiajiaFormat.export!([createEntry('中国', 'zhong guo')]),
    );
    expect(jiajiaOut.trim()).toBe('中zhong国guo');

    // 2. 微软短语导出自动去除编码里的空格与撇号
    const msudpBytes = await msudpFormat.export!([
      createEntry('中国', { code: "zhong'guo", rank: 2 }),
    ]);
    const msudpBack = await msudpFormat.import!(msudpBytes);
    expect(msudpBack[0]?.code).toBe('zhongguo');
    expect(msudpBack[0]?.rank).toBe(2);

    // 3. 三列带空格拼音 Tab 文本应识别为 duoduo（不误判为 words），并保留词频
    const threeColBytes = encoder.encode('中国\tzhong guo\t9800\n人民\tren min\t7600\n');
    expect(detectBestFormat(threeColBytes, 'sample.txt')?.formatId).toBe('duoduo');
    const threeColRows = await getFormat('duoduo')!.import!(threeColBytes);
    expect(threeColRows[0]?.word).toBe('中国');
    expect(threeColRows[0]?.code).toBe('zhong guo');
    expect(threeColRows[0]?.frequency).toBe(9800);

    // 4. CSV 含逗号词条往返无损
    const csvPlugin = getFormat('csv')!;
    const csvRows = await csvPlugin.import!(
      await csvPlugin.export!([createEntry('hello, world', { code: 'hw', frequency: 5, rank: 1 })]),
    );
    expect(csvRows[0]?.word).toBe('hello, world');
    expect(csvRows[0]?.code).toBe('hw');
    expect(csvRows[0]?.frequency).toBe(5);

    // 5. 自定义纯文本导出 GB18030 明确报错而不是静默输出 UTF-8
    const customPlugin = getFormat('custom_text')!;
    await expect(
      customPlugin.export!([createEntry('中国', 'zg')], { encoding: 'gb18030' }),
    ).rejects.toThrow('GB18030');
  });

  it('阶段B：搜狗 .scel 官方 MD5 校验和、同音合并与各格式规范修复', async () => {
    const encoder = new TextEncoder();

    // 1. 导出 .scel 写入完整搜狗定制 MD5 校验和（0x0C..0x1B 与 0x1540 之后数据一致）且支持同音合并
    const homophones = [
      createEntry('知识', { code: 'zhi shi', frequency: 500 }),
      createEntry('指示', { code: 'zhi shi', frequency: 300 }),
      createEntry('中国', { code: 'zhong guo', frequency: 900 }),
    ];
    const scelExported = await sogouScelFormat.export!(homophones, {
      dictName: '我的词库',
      mergeHomophones: true,
    });
    const view = new DataView(
      scelExported.buffer,
      scelExported.byteOffset,
      scelExported.byteLength,
    );
    const expectedMd5 = computeSogouMd5(scelExported.subarray(0x1540));
    for (let i = 0; i < 4; i++) {
      expect(view.getUint32(0x0c + i * 4, true)).toBe(expectedMd5[i]);
    }
    // 同音合并后 codeCount 应为 2 而 wordCount 为 3
    expect(view.getUint32(0x120, true)).toBe(2);
    expect(view.getUint32(0x124, true)).toBe(3);
    const scelBack = await sogouScelFormat.import!(scelExported);
    expect(scelBack.map((e) => e.word)).toEqual(['知识', '指示', '中国']);

    // 2. 百度手机码表 Tab 分隔按码排序、冰凌跳过 [CODETABLE]、多多跳过 $ddcmd
    const baiduShoujiBytes = await getFormat('baidu_shouji')!.export!([
      createEntry('中国', 'khlg'),
      createEntry('工', 'a'),
    ]);
    expect(decodeTextAuto(baiduShoujiBytes).trim()).toBe('a\t工\nkhlg\t中国');

    const binglingRaw = encoder.encode('[INFO]\nName=测试\n[CODETABLE]\nkhlg\t中国\na\t工\n');
    expect(detectBestFormat(binglingRaw, 'wb.txt')?.formatId).toBe('bingling');
    const binglingRows = await getFormat('bingling')!.import!(binglingRaw);
    expect(binglingRows.map((e) => `${e.word}:${e.code}`)).toEqual(['中国:khlg', '工:a']);

    const duoduoRaw = encoder.encode('$ddcmd(config)\n中国\tkhlg\n');
    const duoduoRows = await getFormat('duoduo')!.import!(duoduoRaw);
    expect(duoduoRows.length).toBe(1);

    // 3. 百度拼音文本尾撇号 + UTF-16 LE 导出；用户自定义短语 3 种变体解析
    const baiduTxtBytes = await getFormat('baidu_txt')!.export!(
      [createEntry('中国', { code: 'zhong guo', frequency: 88 })],
      { trailingApostrophe: true, encoding: 'utf-16le', lineEnding: '\r\n' },
    );
    expect(baiduTxtBytes[0]).toBe(0xff);
    expect(baiduTxtBytes[1]).toBe(0xfe);
    expect(decodeTextAuto(baiduTxtBytes)).toBe("中国\tzhong'guo'\t88\r\n");

    const phraseRaw = encoder.encode('zg,2=中国\nsrf=输入法\n测试,cs,3\n');
    const phraseRows = await getFormat('user_phrase')!.import!(phraseRaw);
    expect(phraseRows.map((e) => `${e.word}:${e.code}:${e.rank}`)).toEqual([
      '中国:zg:2',
      '输入法:srf:1',
      '测试:cs:3',
    ]);

    // 4. 微软短语同码自动顺延候位防止覆盖
    const msudpAuto = await msudpFormat.export!(
      [createEntry('知识', 'zs'), createEntry('指示', 'zs'), createEntry('只是', 'zs')],
      { autoRank: true },
    );
    const msudpBack = await msudpFormat.import!(msudpAuto);
    expect(msudpBack.map((e) => `${e.word}:${e.rank}`)).toEqual(['知识:1', '指示:2', '只是:3']);

    // 5. Rime YAML 排序头与省略词频；Gboard 指定 zh-TW 语言标签
    const rimeOrig = decodeTextAuto(
      await rimePinyinFormat.export!([createEntry('中国', { code: 'zhong guo', frequency: 50 })], {
        dictName: 'test',
        sortMode: 'original',
        includeFreq: false,
      }),
    );
    expect(rimeOrig).toContain('sort: original');
    expect(rimeOrig).toContain('中国\tzhong guo\n');
    expect(rimeOrig).not.toContain('\t50');

    const gboardTw = await gboardFormat.export!([createEntry('中國', 'zhongguo')], {
      locale: 'zh-TW',
    });
    const gboardTwRows = await gboardFormat.import!(gboardTw);
    expect(gboardTwRows[0]?.codeKind).toBe('compact_pinyin');
    expect(gboardTwRows[0]?.locale).toBe('zh-TW');
  });

  it('阶段B：新增高频格式（macOS .plist / Fcitx5 LibIME / Rime UserDb / 小小 / 谷歌拼音）', async () => {
    const encoder = new TextEncoder();

    // 1. macOS / iOS .plist（含 XML 特殊字符转义）
    const plistBytes = await macPlistFormat.export!([
      createEntry('A & B <test>', { code: 'ab' }),
      createEntry('中国', { code: 'zhong guo' }),
    ]);
    expect(detectBestFormat(plistBytes, 'TextSubstitutions.plist')?.formatId).toBe('mac_plist');
    const plistRows = await macPlistFormat.import!(plistBytes);
    expect(plistRows.map((e) => `${e.word}|${e.code}`)).toEqual([
      'A & B <test>|ab',
      '中国|zhongguo',
    ]);

    // 2. Fcitx5 / LibIME（自动 lue→lve, nue→nve，#436 log10 对数权重 + 转义 + 无 BOM）
    expect(rankToLibimeWeight(98000)).toBeCloseTo(3.991226, 5);
    expect(libimeWeightToRank(3.991226)).toBe(98000);
    expect(libimeWeightToRank(-0.5)).toBe(3);

    const libimeBytes = await libimeFormat.export!([
      createEntry('策略', { code: 'ce lue', frequency: 120 }),
      createEntry('虐待', { code: 'nue dai', frequency: 80 }),
      createEntry('hello world', { code: 'he lo', frequency: 10 }),
    ]);
    // 不得包含 UTF-8 BOM (EF BB BF)
    expect(libimeBytes[0]).not.toBe(0xef);
    expect(decodeTextAuto(libimeBytes).trim().split('\n')).toEqual([
      "策略 ce'lve 1.079181",
      "虐待 nve'dai 0.90309",
      '"hello world" he\'lo 0',
    ]);
    expect(detectBestFormat(libimeBytes, 'libime_dict.txt')?.formatId).toBe('libime');
    const libimeRows = await libimeFormat.import!(libimeBytes);
    expect(libimeRows.map((e) => `${e.word}:${e.code}:${e.frequency}`)).toEqual([
      "策略:ce'lve:120",
      "虐待:nve'dai:80",
      "hello world:he'lo:10",
    ]);

    // 3. Rime UserDb（解析 c= 词频并过滤 c<=0 的已删词条）
    const userdbRaw = encoder.encode(
      '# Rime user dictionary\n#@/db_type\tuserdb\nzhong guo\t中国\tc=18 d=0.5 t=100\nshan chu\t已删词\tc=-1 d=0.1 t=90\n',
    );
    expect(detectBestFormat(userdbRaw, 'luna_pinyin.userdb.txt')?.formatId).toBe('rime_userdb');
    const userdbRows = await rimeUserDbFormat.import!(userdbRaw);
    expect(userdbRows.map((e) => `${e.word}:${e.code}:${e.frequency}`)).toEqual([
      '中国:zhong guo:18',
    ]);

    // 4. 小小输入法（含 [DATA] 头）
    const yongRaw = encoder.encode('[DESC]\nencode=UTF-8\n[DATA]\nkhlg 中国 中央\na 工\n');
    expect(detectBestFormat(yongRaw, 'yong.txt')?.formatId).toBe('xiaoxiao');
    const yongRows = await xiaoxiaoFormat.import!(yongRaw);
    expect(yongRows.map((e) => `${e.word}:${e.code}`)).toEqual(['中国:khlg', '中央:khlg', '工:a']);
    const yongBack = decodeTextAuto(await xiaoxiaoFormat.export!(yongRows));
    expect(yongBack.trim()).toBe('khlg 中国 中央\na 工');

    // 5. 谷歌拼音文本（词\t词频\tpin yin）
    const googleBytes = await googleTxtFormat.export!([
      createEntry('中国', { code: "zhong'guo", frequency: 999 }),
    ]);
    expect(decodeTextAuto(googleBytes).trim()).toBe('中国\t999\tzhong guo');
    expect(detectBestFormat(googleBytes, 'google_dict.txt')?.formatId).toBe('google_txt');
    const googleRows = await googleTxtFormat.import!(googleBytes);
    expect(googleRows[0]?.word).toBe('中国');
    expect(googleRows[0]?.frequency).toBe(999);
    expect(googleRows[0]?.code).toBe('zhong guo');
  });

  it('引擎真相回归：微软五笔 .lex 26 字母字节偏移索引与倒序 priority、搜狗三分区、Rime columns/UserDb 双向、极点顺位、plist 去重', async () => {
    const encoder = new TextEncoder();

    // 1. 微软五笔 .lex：校验 0x40..0xA7 是相对 0xA8 的字节偏移量，且高频词 priority 严格小于低频词
    const lexBytes = await mswbLexFormat.export!([
      createEntry('低频词', { code: 'khlg', frequency: 10 }),
      createEntry('中国', { code: 'khlg', frequency: 90000 }),
      createEntry('工', { code: 'a', frequency: 50000 }),
    ]);
    const lexView = new DataView(lexBytes.buffer, lexBytes.byteOffset, lexBytes.byteLength);
    expect(lexView.getUint32(0x40 + 0 * 4, true)).toBe(0); // 'a'
    expect(lexView.getUint32(0x40 + 1 * 4, true)).toBe(18); // 'b'
    expect(lexView.getUint32(0x40 + 10 * 4, true)).toBe(18); // 'k'
    expect(lexView.getUint32(0x40 + 11 * 4, true)).toBe(60); // 'l'
    expect(lexView.getUint32(0x40 + 25 * 4, true)).toBe(60); // 'z'

    const lexRoundTrip = await mswbLexFormat.import!(lexBytes);
    expect(lexRoundTrip.map((e) => `${e.word}:${e.code}`)).toEqual([
      '工:a',
      '中国:khlg',
      '低频词:khlg',
    ]);
    expect(lexRoundTrip[1]!.weightHint!).toBeLessThan(lexRoundTrip[2]!.weightHint!);
    expect(lexRoundTrip[1]!.frequency!).toBeGreaterThan(lexRoundTrip[2]!.frequency!);

    // 2. 搜狗 .scel：三分区完整双向往返（标准拼音区 + 原生短语区 + 黑名单区）+ 元数据保留
    const scelBytes = await exportFormatDocument(
      sogouScelFormat,
      {
        entries: [
          createEntry('中国', { code: "zhong'guo", frequency: 120 }),
          createEntry('策略', { code: 'ce lve', frequency: 80 }),
          createEntry('测试短语', { code: 'khlg', frequency: 50 }),
          createEntry('屏蔽词条', { code: '', section: 'blacklist' }),
        ],
        docMeta: { title: '我的专业词库', category: '技术', description: '元数据往返测试' },
        sectionStats: { main: 3, blacklist: 1 },
        notices: [],
      },
      { unknownSyllable: 'phrase' },
    );
    const scelDoc = await importFormatDocument(sogouScelFormat, scelBytes);
    expect(scelDoc.docMeta.title).toBe('我的专业词库');
    expect(scelDoc.docMeta.category).toBe('技术');
    const mainWords = scelDoc.entries.filter((e) => e.section === 'main');
    const phraseWords = scelDoc.entries.filter((e) => e.section === 'phrase');
    const blacklistWords = scelDoc.entries.filter((e) => e.section === 'blacklist');
    expect(mainWords.map((e) => `${e.word}:${e.code}`)).toEqual(["中国:zhong'guo", "策略:ce'lue"]);
    expect(phraseWords.map((e) => `${e.word}:${e.code}`)).toEqual(['测试短语:khlg']);
    expect(blacklistWords.map((e) => e.word)).toEqual(['屏蔽词条']);

    // 3. Rime YAML：支持任意 columns 列序（code/text/weight）、百分比权重与词频缩放
    const rimeCustomCols = encoder.encode(
      '---\nname: my_custom\nversion: "2.3"\nsort: original\ncolumns:\n  - code\n  - text\n  - weight\n...\nzhong guo\t中国\t5%\nren min\t人民\t200\n',
    );
    const rimeDoc = await importFormatDocument(rimePinyinFormat, rimeCustomCols);
    expect(rimeDoc.docMeta.title).toBe('my_custom');
    expect(rimeDoc.docMeta.version).toBe('2.3');
    expect(rimeDoc.docMeta.rimeColumns).toEqual(['code', 'text', 'weight']);
    expect(rimeDoc.entries.map((e) => `${e.word}:${e.code}`)).toEqual([
      '中国:zhong guo',
      '人民:ren min',
    ]);
    expect(rimeDoc.entries[0]?.flags).toContain('percentWeight');
    const rimeScaled = decodeTextAuto(
      await exportFormatDocument(rimePinyinFormat, rimeDoc, { freqScale: 'scale_100k' }),
    );
    expect(rimeScaled).toContain('name: my_custom');
    expect(rimeScaled).toContain('version: "2.3"');
    expect(rimeScaled).toContain('中国\tzhong guo\t100000');

    // 4. Rime UserDb：双向导出 + 墓碑词保留
    const userdbRaw = encoder.encode(
      '# Rime user dictionary\n#@/db_name\tluna_pinyin\n#@/db_type\tuserdb\nzhong guo\t中国\tc=18 d=12.5 t=1700000000\nshan chu\t已删词\tc=-2 d=0.1 t=1600000000\n',
    );
    const userdbDoc = await importFormatDocument(rimeUserDbFormat, userdbRaw);
    expect(userdbDoc.docMeta.title).toBe('luna_pinyin');
    expect(userdbDoc.sectionStats.main).toBe(1);
    expect(userdbDoc.sectionStats.deleted).toBe(1);
    expect(userdbDoc.entries[0]?.lastUsed).toBe(1700000000);
    expect(rimeUserDbFormat.meta.canExport).toBe(true);
    const userdbOut = decodeTextAuto(await exportFormatDocument(rimeUserDbFormat, userdbDoc));
    expect(userdbOut).toContain('#@/db_name\tluna_pinyin');
    expect(userdbOut).toContain('zhong guo \t中国\tc=18 d=12.5 t=1700000000');

    // 5. 极点码表顺位与标记 + 小小 [DATA] 头往返
    const jdRaw = encoder.encode('khlg 中国 ~生僻词 ^用户词\n');
    const jdRows = await jidianFormat.import!(jdRaw);
    expect(jdRows.map((e) => `${e.word}:${e.rank}:${e.flags?.join(',') ?? ''}`)).toEqual([
      '中国:1:',
      '生僻词:2:rare',
      '用户词:3:user',
    ]);
    const jdReexport = decodeTextAuto(
      await jidianFormat.export!([jdRows[2]!, jdRows[0]!, jdRows[1]!]),
    );
    expect(jdReexport.trim()).toBe('khlg 中国 生僻词 用户词');

    const yongDoc = await importFormatDocument(
      xiaoxiaoFormat,
      encoder.encode('[DESC]\nname=五笔\n[DATA]\nkhlg 中国 中央\n'),
    );
    const yongBack = decodeTextAuto(await exportFormatDocument(xiaoxiaoFormat, yongDoc));
    expect(yongBack).toContain('[DATA]');
    expect(yongBack).toContain('khlg 中国 中央');

    // 6. Apple plist 重复 shortcut 去重保留高频
    const plistDeduped = decodeTextAuto(
      await macPlistFormat.export!(
        [
          createEntry('低频短语', { code: 'zg', frequency: 10 }),
          createEntry('中国', { code: 'zg', frequency: 500 }),
        ],
        { duplicateMode: 'keepMaxFreq' },
      ),
    );
    expect(plistDeduped).toContain('<string>中国</string>');
    expect(plistDeduped).not.toContain('低频短语');

    // 7. 全部 48 种格式均装配了 FormatSpec
    for (const fmt of listFormats()) {
      const spec = getFormatSpec(fmt.id);
      expect(spec.paradigm).toBeTruthy();
      expect(spec.ioDefaults.encoding).toBeTruthy();
    }
  });

  it('豆包 usr.dat / 微软自学习 ChsPinyinUDL.dat / 百度手机 .bcd 双向二进制往返', async () => {
    const sample = [
      createEntry('人工智能', { code: "ren'gong'zhi'neng", frequency: 520 }),
      createEntry('策略', { code: "ce'lve", frequency: 88 }),
      createEntry('虐待', { code: "nve'dai", frequency: 42 }),
    ];

    // 1. 豆包输入法用户词库 usr.dat
    const doubaoBytes = await doubaoFormat.export!(sample);
    const dv = new DataView(doubaoBytes.buffer, doubaoBytes.byteOffset, doubaoBytes.byteLength);
    expect(dv.getUint32(0, true)).toBe(12001);
    expect(detectBestFormat(doubaoBytes, 'usr.dat')?.formatId).toBe('doubao');
    const doubaoBack = await doubaoFormat.import!(doubaoBytes);
    expect(doubaoBack.map((e) => `${e.word}:${e.code}:${e.frequency}`).sort()).toEqual([
      "人工智能:ren'gong'zhi'neng:520",
      "策略:ce'lue:88",
      "虐待:nue'dai:42",
    ]);

    // 2. 微软拼音自学习词库 ChsPinyinUDL.dat（过滤单字和 >12 字词，1KB 对齐）
    const udlBytes = await mspyUdlFormat.export!([
      ...sample,
      createEntry('字', { code: 'zi', frequency: 9 }),
      createEntry('超过十二个字的词条应该被自动忽略掉', {
        code: "chao'guo'shi'er'ge'zi'de'ci'tiao'ying'gai'bei'zi'dong'hu'lve'diao",
        frequency: 1,
      }),
    ]);
    expect(udlBytes.length % 1024).toBe(0);
    expect(detectBestFormat(udlBytes, 'ChsPinyinUDL.dat')?.formatId).toBe('mspy_udl');
    const udlBack = await mspyUdlFormat.import!(udlBytes);
    expect(udlBack.map((e) => `${e.word}:${e.code}`)).toEqual([
      "人工智能:ren'gong'zhi'neng",
      "策略:ce'lve",
      "虐待:nve'dai",
    ]);

    // 3. 百度手机分类词库 .bcd（含中英混排 ASCII 0xFF 标记 + 文档元数据）
    const bcdBytes = await baiduBcdFormat.exportDocument!({
      entries: [...sample, createEntry('C语言', { code: "c'yu'yan", frequency: 120 })],
      docMeta: {
        sourceFormatId: 'bcd',
        title: '测试词库',
        author: 'dictx',
        description: '双向往返测试',
      },
      sectionStats: { main: 4 },
      notices: [],
    });
    expect(detectBestFormat(bcdBytes, 'test.bcd')?.formatId).toBe('bcd');
    const bcdBack = await baiduBcdFormat.import!(bcdBytes);
    expect(bcdBack.map((e) => `${e.word}:${e.code}`)).toEqual([
      "人工智能:ren'gong'zhi'neng",
      "策略:ce'lue",
      "虐待:nue'dai",
      "C语言:C'yu'yan",
    ]);
  });

  it('QQ短语 / 落格 / 水杉 / 手心 / 讯飞 5 种新文本格式往返与边界规则', async () => {
    // 1. QQ 自定义短语 (.ini, UTF-16LE, 跳过 $[...] 动态宏)
    const qqBytes = await qqPhraseFormat.export!([
      createEntry('Hello, World!', { code: 'hw', rank: 2 }),
      createEntry('中国', { code: 'zg', rank: 1 }),
    ]);
    expect(qqBytes[0]).toBe(0xff);
    expect(qqBytes[1]).toBe(0xfe);
    expect(detectBestFormat(qqBytes, 'qq_phrase.ini')?.formatId).toBe('qqdy');
    const qqBack = await qqPhraseFormat.import!(qqBytes);
    expect(qqBack.map((e) => `${e.code}=${e.rank},${e.word}`)).toEqual([
      'hw=2,Hello, World!',
      'zg=1,中国',
    ]);

    // 2. 落格输入法扩展词库（倒序权重 0 最高，往返保持排序）
    const logcgBytes = await logcgFormat.export!([
      createEntry('高频词', { code: "gao'pin'ci", frequency: 10000 }),
      createEntry('低频词', { code: "di'pin'ci", frequency: 10 }),
    ]);
    const logcgText = decodeTextAuto(logcgBytes).trim().split('\n');
    expect(logcgText.length).toBe(2);
    const highWeight = Number(logcgText[0]!.split('\t')[2]);
    const lowWeight = Number(logcgText[1]!.split('\t')[2]);
    expect(highWeight).toBeLessThan(lowWeight);
    const logcgBack = await logcgFormat.import!(logcgBytes);
    expect(logcgBack[0]!.frequency ?? 0).toBeGreaterThan(logcgBack[1]!.frequency ?? 0);

    // 3. 水杉输入法（UTF-8 BOM，lue→lve，过滤字数与音节数不等词条）
    const sspyBytes = await metasequoiaFormat.export!([
      createEntry('策略', { code: 'ce lue', frequency: 50 }),
      createEntry('长度不匹配', { code: 'chang du', frequency: 10 }),
    ]);
    expect(sspyBytes[0]).toBe(0xef);
    expect(sspyBytes[1]).toBe(0xbb);
    expect(sspyBytes[2]).toBe(0xbf);
    const sspyBack = await metasequoiaFormat.import!(sspyBytes);
    expect(sspyBack.map((e) => `${e.word}:${e.code}:${e.frequency}`)).toEqual(["策略:ce'lve:50"]);

    // 4. 手心输入法（UTF-16LE, word\tpinyin\tfreq）
    const sxBytes = await shouxinFormat.export!([
      createEntry('中国', { code: 'zhong guo', frequency: 99 }),
    ]);
    expect(sxBytes[0]).toBe(0xff);
    expect(sxBytes[1]).toBe(0xfe);
    const sxBack = await shouxinFormat.import!(sxBytes);
    expect(sxBack.map((e) => `${e.word}:${e.code}:${e.frequency}`)).toEqual(["中国:zhong'guo:99"]);

    // 5. 讯飞输入法（# 注释头 + 2..16 字纯词组）
    const iflyBytes = await iflyFormat.export!([
      createEntry('单', { code: 'dan' }),
      createEntry('人工智能', { code: 'ren gong zhi neng' }),
      createEntry('深度学习', { code: 'shen du xue xi' }),
    ]);
    expect(detectBestFormat(iflyBytes, 'ifly_dict.txt')?.formatId).toBe('ifly');
    const iflyBack = await iflyFormat.import!(iflyBytes);
    expect(iflyBack.map((e) => e.word)).toEqual(['人工智能', '深度学习']);
  });

  it('微信输入法 LevelDB (Windows/macOS 双变体 ZIP 往返与 Gboard ZIP 零误判) + Snappy 解压', async () => {
    // 1. Snappy literal + copy 解压验证（"abcabcabc" = len 9, literal "abc", copy len 6 offset 3）
    const snappyBuf = new Uint8Array([9, (2 << 2) | 0, 0x61, 0x62, 0x63, ((6 - 4) << 2) | 1, 3]);
    expect(new TextDecoder().decode(snappyDecompress(snappyBuf))).toBe('abcabcabc');

    const sample = [
      createEntry('微信输入法', { code: "wei'xin'shu'ru'fa", frequency: 200 }),
      createEntry('人工智能', { code: "ren'gong'zhi'neng", frequency: 12000 }),
      createEntry('TypeScript', { code: '', frequency: 350 }),
    ];

    // 2. Windows 变体（DictDir2/v5，freq=1 时尾部含 0x01，验证先剥 7B 再切 \x01）
    const winZip = await weTypeFormat.export!(
      [...sample, createEntry('边缘测试', { code: "bian'yuan'ce'shi", frequency: 1 })],
      { wetypeVariant: 'windows' },
    );
    expect(detectBestFormat(winZip, 'backup.zip')?.formatId).toBe('wetype');
    expect(gboardFormat.sniff!(winZip.subarray(0, 8192), 'backup.zip')).toBe(0);

    const winBack = await weTypeFormat.import!(winZip);
    const winMap = new Map(winBack.map((e) => [e.word, e]));
    expect(winMap.get('微信输入法')?.code).toBe("wei'xin'shu'ru'fa");
    expect(winMap.get('微信输入法')?.frequency).toBe(200);
    expect(winMap.get('边缘测试')?.code).toBe("bian'yuan'ce'shi");
    expect(winMap.get('边缘测试')?.frequency).toBe(1);
    expect(winMap.get('TypeScript')?.section).toBe('english');
    expect(winMap.get('TypeScript')?.frequency).toBe(350);

    // 3. macOS 变体（userDict/v5，!v2u! 保留 u32 词频 12000）
    const macZip = await weTypeFormat.export!(sample, { wetypeVariant: 'macos' });
    expect(detectBestFormat(macZip, 'wetype_mac.zip')?.formatId).toBe('wetype');
    const macBack = await weTypeFormat.import!(macZip);
    const macMap = new Map(macBack.map((e) => [e.word, e]));
    expect(macMap.get('人工智能')?.frequency).toBe(12000);
    expect(macMap.get('人工智能')?.code).toBe("ren'gong'zhi'neng");
    expect(macMap.get('TypeScript')?.frequency).toBe(350);

    // 4. 反向验证：Gboard .zip 不会被 wetype 误判
    const gboardZip = await gboardFormat.export!([createEntry('中国', { code: 'zhongguo' })]);
    expect(detectBestFormat(gboardZip, 'dictionary.zip')?.formatId).toBe('gboard');
    expect(weTypeFormat.sniff!(gboardZip.subarray(0, 8192), 'dictionary.zip')).toBe(0);
  });

  it('Gboard 二进制用户词典 user_dict_3_3 (DA-TRIE + FPT2 解析与 ve→ue 还原)', async () => {
    // 构造最小合法 user_dict_3_3：含一条变体记录（排在前面）+ 一条 KEY 记录（策略 -> ce'lve -> ce'lue，freq=42）
    const enc = new TextEncoder();
    const wordBytes = [...enc.encode('策略'), 0x00];
    // c1 完整 PUA：ce = (0xEE, 0x83, 0x9C), lve = (0xEE, 0x8B, 0xA3)
    const keyBytes = [0xee, 0x83, 0x9c, 0xee, 0x8b, 0xa3, 0x00];
    // c0 缩写 PUA 变体：(0xEE, 0x83, 0x80), (0xEE, 0x8B, 0x80)
    const varBytes = [0xee, 0x83, 0x80, 0xee, 0x8b, 0x80, 0x00];

    // 构造 DA-TRIE：根(1) 设 base[1]=0，不同首字节路径互不覆盖，后续节点线性分配
    const bases: number[] = [];
    const checks: number[] = [];
    const nodeCount = 512;
    for (let i = 0; i < nodeCount; i++) {
      bases.push(0);
      checks.push(-1);
    }
    checks[1] = 0;
    let cursor = 260;
    const allocChain = (bytes: number[], sharedFirstNode?: number): number => {
      let cur = 1;
      for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i]!;
        if (i === 0) {
          const next = sharedFirstNode ?? b;
          bases[1] = 0;
          checks[next] = 1;
          cur = next;
        } else {
          const next = cursor++;
          bases[cur] = next - b;
          checks[next] = cur;
          cur = next;
        }
      }
      return cur;
    };
    // val 路径以 UTF-8 首字节 0xE7 开头，key 路径以 0xEE 开头，互不冲突；var 路径用 0x61('a') 区分
    const valNode = allocChain(wordBytes);
    const keyNode = allocChain(keyBytes);
    const varNode = allocChain([0x61, ...varBytes]);

    const parts: number[] = [];
    const pushBytes = (arr: Uint8Array | number[]) => {
      for (const b of arr) parts.push(b);
    };
    const pushU32 = (v: number) => {
      parts.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
    };

    // 16B header
    pushBytes([0x96, 0xa4, 0xcb, 0xa7]);
    pushU32(0);
    pushU32(3);
    pushU32(1);

    // DA-TRIE block: "DA-TRIE\0" + 8B crc64 + 536B struct (nodeCount at +28 from marker = +12 in struct) + 8*N nodes
    pushBytes(enc.encode('DA-TRIE\0'));
    pushU32(0);
    pushU32(0); // crc64 placeholder
    const struct = new Uint8Array(536);
    new DataView(struct.buffer).setUint32(12, nodeCount, true);
    pushBytes(struct);
    for (let i = 0; i < nodeCount; i++) {
      pushU32(bases[i]! >>> 0);
      pushU32(checks[i]! >>> 0);
    }

    // FPT1 minimal block
    pushBytes(enc.encode('FixedPhraseTable'));
    pushU32(0);
    pushU32(0); // f1Count = 0
    pushU32(0);

    // P-TABLE minimal block
    pushBytes(enc.encode('P-TABLE\0'));
    pushU32(0);
    pushU32(0);
    pushU32(0);
    pushU32(0); // slotCount = 0

    // FPT2 block: 2 entries (1 variant before 1 KEY)
    pushBytes(enc.encode('FixedPhraseTable'));
    pushU32(0);
    pushU32(2); // f2Count = 2
    pushU32(0);
    // Entry 0: variant (flags = 0xA0, no 0x40 bit)
    pushU32(varNode);
    pushU32(valNode);
    pushU32((0xa0 << 24) | 0);
    parts.push(0, 0);
    // Entry 1: KEY (flags = 0xC0, freq = 42)
    pushU32(keyNode);
    pushU32(valNode);
    pushU32((0xc0 << 24) | 42);
    parts.push(0, 0);

    const bin = new Uint8Array(parts);
    expect(detectBestFormat(bin, 'user_dict_3_3')?.formatId).toBe('gboardbin');
    const rows = await gboardBinFormat.import!(bin);
    expect(rows.map((e) => `${e.word}:${e.code}:${e.frequency}`)).toEqual(["策略:ce'lue:42"]);
  });

  it('Fcitx5 / LibIME 二进制词典 .dict (CedarFloatTrie + Zstd v2/v1 双向往返与多键冲突分裂)', async () => {
    const sample = [
      createEntry('中国', { code: "zhong'guo", frequency: 98000 }),
      createEntry('中华', { code: "zhong'hua", frequency: 54000 }),
      createEntry('中华人民共和国', { code: "zhong'hua'ren'min'gong'he'guo", frequency: 12000 }),
      createEntry('策略', { code: "ce'lue", frequency: 120 }),
      createEntry('虐待', { code: "nue'dai", frequency: 80 }),
      createEntry('人工智能', { code: "ren'gong'zhi'neng", frequency: 3200 }),
      createEntry('人工', { code: "ren'gong", frequency: 500 }),
      createEntry('阿', { code: 'a', frequency: 10 }),
    ];

    const dictBytes = await libimeBinFormat.export!(sample);
    // 验证大端 magic 0x000fc613 + version 2 + Zstd magic 28 B5 2F FD
    const dv = new DataView(dictBytes.buffer, dictBytes.byteOffset, dictBytes.byteLength);
    expect(dv.getUint32(0, false)).toBe(0x000fc613);
    expect(dv.getUint32(4, false)).toBe(2);
    expect([...dictBytes.subarray(8, 12)]).toEqual([0x28, 0xb5, 0x2f, 0xfd]);

    expect(detectBestFormat(dictBytes, 'sc.dict')?.formatId).toBe('libimebin');
    const decoded = await libimeBinFormat.import!(dictBytes);
    const byWord = new Map(decoded.map((e) => [e.word, e]));
    expect(decoded.length).toBe(sample.length);
    expect(byWord.get('中国')?.code).toBe("zhong'guo");
    expect(byWord.get('中国')?.frequency).toBe(98000);
    expect(byWord.get('策略')?.code).toBe("ce'lve");
    expect(byWord.get('虐待')?.code).toBe("nve'dai");
    expect(byWord.get('中华人民共和国')?.frequency).toBe(12000);
    expect(byWord.get('人工')?.frequency).toBe(500);
    expect(byWord.get('人工智能')?.frequency).toBe(3200);
  });
});
