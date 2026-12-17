import { describe, expect, it } from 'vitest';
import {
  applyCompose,
  applyMapCol,
  assessFormatLink,
  type ComposeConfig,
  compileMapTable,
  computeQualityMetrics,
  createDefaultConvertOptions,
  createEntry,
  createSampleEntries,
  type EntryRow,
  formatComposeTokens,
  generateZeroInitialOverrides,
  type MapTable,
  parseComposeFormula,
  parseSyllableMappingText,
  previewComposeWord,
  previewMapTableEntries,
  restoreCompactPinyin,
  runConvertPipeline,
  runExportPreflight,
  segmentCompactPinyinDP,
  toDiagnosticSummary,
} from '../src/lib/core/index.ts';
import { getLibraryMapTable } from '../src/lib/library/maps.ts';

const DANIU_MAP: MapTable = {
  id: 'map_daniu',
  name: '大牛双拼',
  mode: 'syllable',
  keyRules: {
    q: ['q', 'ua', 'ian'],
    w: ['w', 'ei', 'vn'],
    e: ['e'],
    r: ['r', 'ou'],
    t: ['t', 'iu'],
    y: ['y', 'un'],
    u: ['sh', 'u'],
    i: ['ch', 'i'],
    o: ['zh', 'o', 'uo'],
    p: ['p', 'ie'],
    a: ['zh', 'a'],
    s: ['s', 'ao'],
    d: ['d', 'an'],
    f: ['f', 'ang'],
    g: ['g', 'uai', 'ing'],
    h: ['h', 'ai', 'ue'],
    j: ['j', 'eng', 'van'],
    k: ['k', 'en', 'ia'],
    l: ['l', 'ong', 'iong'],
    z: ['z', 'uan'],
    x: ['x', 've', 'uang'],
    c: ['c', 'ian'],
    v: ['sh', 'v', 'ui'],
    b: ['b', 'in'],
    n: ['n', 'ui', 'iang'],
    m: ['m', 'iao'],
  },
  overrides: {
    a: ['ea'],
    ai: ['eh'],
    an: ['ed'],
    ang: ['ef'],
    ao: ['es'],
    e: ['ee'],
    ei: ['ew'],
    en: ['ek'],
    er: ['eu'],
    o: ['eo'],
    ou: ['er'],
    shi: ['ui', 'vi'],
  },
  updatedAt: 1,
};

const ZRM_MAP: MapTable = {
  id: 'map_zrm',
  name: '自然码双拼',
  mode: 'syllable',
  keyRules: {
    q: ['q', 'iu'],
    w: ['w', 'ia', 'ua'],
    e: ['e'],
    r: ['r', 'uan'],
    t: ['t', 'ue', 've'],
    y: ['y', 'uai', 'ing'],
    u: ['sh', 'u'],
    i: ['ch', 'i'],
    o: ['o', 'uo'],
    p: ['p', 'un'],
    a: ['a'],
    s: ['s', 'ong', 'iong'],
    d: ['d', 'uang', 'iang'],
    f: ['f', 'en'],
    g: ['g', 'eng'],
    h: ['h', 'ang'],
    j: ['j', 'an'],
    k: ['k', 'ao'],
    l: ['l', 'ai'],
    z: ['z', 'ei'],
    x: ['x', 'ie'],
    c: ['c', 'iao'],
    v: ['zh', 'v', 'ui'],
    b: ['b', 'ou'],
    n: ['n', 'in'],
    m: ['m', 'ian'],
  },
  overrides: {
    a: ['aa'],
    ai: ['ai'],
    an: ['an'],
    ang: ['ah'],
    ao: ['ao'],
    e: ['ee'],
    ei: ['ei'],
    en: ['en'],
    eng: ['eg'],
    er: ['er'],
    o: ['oo'],
    ou: ['ou'],
  },
  updatedAt: 1,
};

const ZZ_MAP: MapTable = {
  id: 'map_zz',
  name: '哲豆纯声母',
  mode: 'syllable',
  keyRules: {
    q: ['q'],
    w: ['w'],
    r: ['r'],
    t: ['t'],
    y: ['y'],
    u: ['q'],
    i: ['z', 'zh'],
    p: ['p'],
    s: ['s', 'sh'],
    d: ['d'],
    f: ['f'],
    g: ['g'],
    h: ['h'],
    j: ['j'],
    k: ['k'],
    l: ['l'],
    z: ['z', 'zh'],
    x: ['x'],
    c: ['c', 'ch'],
    b: ['b'],
    n: ['n'],
    m: ['m'],
  },
  overrides: { a: ['a'], ai: ['a'], e: ['e'], o: ['o'] },
  updatedAt: 1,
};

describe('v5 MapTable（多对多音节映射 + 通用替换映射）', () => {
  it('支持大牛双拼多键容错展开与纯声母方案', () => {
    const daniu = compileMapTable(DANIU_MAP);
    expect(daniu.mapToken('shi')).toEqual(['ui', 'vi']);
    expect(daniu.mapToken('zhong')).toEqual(['ol', 'al']);
    expect(daniu.mapToken('shui')).toEqual(['uv', 'un', 'vv', 'vn']);

    const zz = compileMapTable(ZZ_MAP);
    expect(zz.mapToken('zhong')).toEqual(['i', 'z']);
    expect(zz.mapToken('qu')).toEqual(['q', 'u']);
  });

  it('支持 replace 模式精确与正则 1->N 映射', () => {
    const toneMap: MapTable = {
      id: 'map_tone',
      name: '声调转键',
      mode: 'replace',
      replaceRules: [
        { from: '1', to: ['q'] },
        { from: '2', to: ['w', 'e'] },
        { from: '^[a-z]+([1-4])$', to: ['$1'], isRegex: true },
      ],
      updatedAt: 1,
    };
    const compiled = compileMapTable(toneMap);
    expect(compiled.mapToken('2')).toEqual(['w', 'e']);
    expect(compiled.mapToken('zhong1')).toEqual(['1']);
  });
});

describe('v5 Compose（无限多源 + 任意词长/码长 + 双向公式 + 同字一致性）', () => {
  it('支持同时绑定 2 套并联音码映射 + 3 张辅助码表拼装任意长度编码', () => {
    const words: EntryRow[] = [createEntry('知识', '', 100, { cols: { py: ['zhi shi'] } })];
    const aux1: EntryRow[] = [createEntry('知', 'tdk'), createEntry('识', 'ykw')];
    const aux2: EntryRow[] = [createEntry('知', 'sk'), createEntry('识', 'yz')];
    const aux3: EntryRow[] = [createEntry('知', '1'), createEntry('识', '2')];

    let cur = applyMapCol(
      words,
      {
        sourceCol: 'py',
        mapId: 'map_daniu',
        targetCol: 'sp_dn',
        granularity: 'split',
        inputSep: ' ',
        outputSep: ' ',
        unmappedPolicy: 'keep',
      },
      DANIU_MAP,
    );
    cur = applyMapCol(
      cur,
      {
        sourceCol: 'py',
        mapId: 'map_zrm',
        targetCol: 'sp_zrm',
        granularity: 'split',
        inputSep: ' ',
        outputSep: ' ',
        unmappedPolicy: 'keep',
      },
      ZRM_MAP,
    );
    const tables = new Map<string, EntryRow[]>([
      ['t_aux1', aux1],
      ['t_aux2', aux2],
      ['t_aux3', aux3],
    ]);
    const finalRows = applyCompose(
      cur,
      {
        sources: [
          { alias: 'D', kind: 'col', ref: 'sp_dn' },
          { alias: 'Z', kind: 'col', ref: 'sp_zrm' },
          { alias: 'F1', kind: 'table', ref: 't_aux1' },
          { alias: 'F2', kind: 'table', ref: 't_aux2' },
          { alias: 'T', kind: 'table', ref: 't_aux3' },
        ],
        branches: [
          {
            id: 'b2',
            condition: { kind: 'eq', len: 2 },
            tokens: parseComposeFormula('D[1] + Z[2] + F1[1:1] + F2[2:-1] + T[1] + T[2]'),
          },
        ],
        targetCol: 'code',
        onMissing: 'mark',
      },
      (ref) => tables.get(ref),
    );
    expect(finalRows.map((r) => r.code)).toEqual(['oiuitz12', 'aiuitz12']);
  });

  it('同字多码拆字时保证同字切片不交叉串码', () => {
    const rows = [createEntry('重力')];
    const shapeTable = [
      createEntry('重', 'tgjf'),
      createEntry('重', 'abcd'),
      createEntry('力', 'ltn'),
    ];
    const config: ComposeConfig = {
      sources: [{ alias: 'X', kind: 'table', ref: 'shape' }],
      branches: [
        {
          id: 'b2',
          condition: { kind: 'eq', len: 2 },
          tokens: parseComposeFormula('X[1:1] + X[1:2] + X[2:1] + X[2:2]'),
        },
      ],
      targetCol: 'code',
      onMissing: 'mark',
    };
    const res = applyCompose(rows, config, (ref) => (ref === 'shape' ? shapeTable : undefined));
    // 绝不产生 'tblt' 或 'aglt' 这种跨容错码串码！
    expect(res.map((r) => r.code)).toEqual(['tglt', 'ablt']);
  });

  it('支持定长与逐字循环混合，且公式双向互转无损', () => {
    const formula = 'Y[1:1] + Y[2:1] + ";" + each(3..-1, Y + F1[:1..2]?last, " ")';
    const tokens = parseComposeFormula(formula);
    expect(formatComposeTokens(tokens)).toBe(formula);

    const sample = createEntry('中华人民', '', 1, {
      cols: {
        y: ['vs hw rf mb'],
        f1: ['k w r p'],
      },
    });
    const preview = previewComposeWord(
      sample,
      {
        sources: [
          { alias: 'Y', kind: 'col', ref: 'y', color: 'indigo' },
          { alias: 'F1', kind: 'col', ref: 'f1', color: 'emerald' },
        ],
        branches: [{ id: 'b', condition: { kind: 'default' }, tokens }],
        targetCol: 'code',
        onMissing: 'keep',
      },
      () => undefined,
    );
    expect(preview.outputs).toEqual(['vh;rfr mbp']);
  });
});

describe('极简词库转换管线 runConvertPipeline', () => {
  it('支持多源合并/排除、去空格生成候位、双拼换码与单字表换码', async () => {
    const sample = createSampleEntries();
    const exclude = [createEntry('开源软件', '')];

    const opts = createDefaultConvertOptions();
    opts.reencode.codeSep = '';
    opts.rankMode = 'autoByCode';
    opts.maxWordLen = 2;
    opts.sortBy = 'code';

    const { rows, stats } = await runConvertPipeline(
      [
        { role: 'merge', rows: sample },
        { role: 'subtract', rows: exclude },
      ],
      opts,
      {
        loadCharset8105: async () => [],
        loadCharTable: async () => [],
        getShuangpinMap: () => ZRM_MAP,
        annotator: async () => [],
        getOpenCC: async () => (s) => s,
      },
    );

    expect(stats.outputCount).toBe(4);
    expect(stats.duplicateCount).toBe(3);
    const zhishi = rows.filter((r) => r.code === 'zhishi');
    expect(zhishi.map((r) => `${r.word}:${r.rank}`)).toEqual(['知识:1', '指示:2', '只是:3']);
  });

  it('回归测试：撇号分隔符清洗、形码转双拼单字不误判、单字表缺字不残留旧码与分字长自定义公式', async () => {
    // 1. 搜狗/百度类撇号分隔符词条 + codeSep:'' 应彻底清除撇号与空格
    const apostropheSrc = [
      createEntry('中国', { code: "zhong'guo", pinyin: ['zhong', 'guo'], codeKind: 'pinyin' }),
    ];
    const stripOpts = createDefaultConvertOptions();
    stripOpts.reencode.codeSep = '';
    const stripped = await runConvertPipeline([{ role: 'merge', rows: apostropheSrc }], stripOpts, {
      loadCharset8105: async () => [],
      loadCharTable: async () => [],
      getShuangpinMap: () => ZRM_MAP,
      annotator: async () => [],
      getOpenCC: async () => (s) => s,
    });
    expect(stripped.rows[0]?.code).toBe('zhongguo');
    expect(stripped.rows[0]?.pinyin).toBeUndefined();

    // 2. 五笔单字转双拼：绝不把形码 khk 误判成拼音，应走自动注音得到 vs
    const wubiSingle = [createEntry('中', { code: 'khk', codeKind: 'shape' })];
    const spOpts = createDefaultConvertOptions();
    spOpts.reencode.mode = 'shuangpin';
    spOpts.reencode.shuangpinStyle = 'sentence';
    const spRes = await runConvertPipeline([{ role: 'merge', rows: wubiSingle }], spOpts, {
      loadCharset8105: async () => [],
      loadCharTable: async () => [],
      getShuangpinMap: () => ZRM_MAP,
      annotator: async (word) => (word === '中' ? ['zhong'] : []),
      getOpenCC: async () => (s) => s,
    });
    expect(spRes.rows[0]?.code).toBe('vs');
    expect(spRes.rows[0]?.pinyin).toBeUndefined();

    // 3. 单字表重编码：缺字不残留旧拼音，且分字长自定义公式按字长生效
    const mixed = [
      createEntry('中', { code: 'zhong', pinyin: ['zhong'], codeKind: 'pinyin' }),
      createEntry('中国', { code: 'zhong guo', pinyin: ['zhong', 'guo'], codeKind: 'pinyin' }),
      createEntry('WiFi', { code: 'wifi', codeKind: 'pinyin' }),
    ];
    const charTable = [createEntry('中', 'khk'), createEntry('国', 'lgyi')];
    const wbOpts = createDefaultConvertOptions();
    wbOpts.reencode.mode = 'char-table';
    wbOpts.reencode.charRuleStyle = 'shape4';
    const wbRes = await runConvertPipeline([{ role: 'merge', rows: mixed }], wbOpts, {
      loadCharset8105: async () => [],
      loadCharTable: async () => charTable,
      getShuangpinMap: () => ZRM_MAP,
      annotator: async () => [],
      getOpenCC: async () => (s) => s,
    });
    expect(wbRes.rows.map((r) => `${r.word}:${r.code}:${Boolean(r.missing)}`)).toEqual([
      '中:khk:false',
      '中国:khlg:false',
      'WiFi::true',
    ]);
    expect(wbRes.stats.missingCount).toBe(1);
    expect(wbRes.stats.emptyCodeCount).toBe(1);
  });

  it('阶段A：内置主流双拼方案精确校验、零声母生成、文本导入与自定义双拼管线', async () => {
    // 校验新增的 5 套主流内置双拼（与 imewlconverter Shuangpin.txt 对齐）
    const abc = compileMapTable(getLibraryMapTable('lib_map_abc')!);
    expect(abc.mapToken('zhong')).toEqual(['as']);
    expect(abc.mapToken('chuan')).toEqual(['ep']);
    expect(abc.mapToken('shi')).toEqual(['vi']);
    expect(abc.mapToken('ang')).toEqual(['oh']);
    expect(abc.mapToken('lue')).toEqual(['lm']);

    const zg = compileMapTable(getLibraryMapTable('lib_map_ziguang')!);
    expect(zg.mapToken('zhong')).toEqual(['uh']);
    expect(zg.mapToken('cha')).toEqual(['aa']);
    expect(zg.mapToken('shi')).toEqual(['ii']);
    expect(zg.mapToken('bing')).toEqual(['bc']);
    expect(zg.mapToken('er')).toEqual(['oj']);

    const jj = compileMapTable(getLibraryMapTable('lib_map_jiajia')!);
    expect(jj.mapToken('zhong')).toEqual(['vy']);
    expect(jj.mapToken('cha')).toEqual(['ua']);
    expect(jj.mapToken('shi')).toEqual(['ii']);
    expect(jj.mapToken('ai')).toEqual(['as']);
    expect(jj.mapToken('er')).toEqual(['eq']);

    const sg = compileMapTable(getLibraryMapTable('lib_map_sogou')!);
    expect(sg.mapToken('bing')).toEqual(['b;']);
    expect(sg.mapToken('lv')).toEqual(['ly']);
    expect(sg.mapToken('ang')).toEqual(['oh']);

    const xl = compileMapTable(getLibraryMapTable('lib_map_xiaolang')!);
    expect(xl.mapToken('zhong')).toEqual(['el']);
    expect(xl.mapToken('shi')).toEqual(['vi']);
    expect(xl.mapToken('e')).toEqual(['uu']);

    // 410 标准音节在主要方案上零漏配
    for (const id of [
      'lib_map_xiaohe',
      'lib_map_zrm',
      'lib_map_ms',
      'lib_map_sogou',
      'lib_map_abc',
      'lib_map_ziguang',
      'lib_map_jiajia',
      'lib_map_xiaolang',
    ]) {
      const rows = previewMapTableEntries(getLibraryMapTable(id)!);
      const missing = rows.filter((r) => r.outputs.length === 0);
      expect(missing, `${id} 不应有漏配音节`).toEqual([]);
    }

    // 零声母一键模板 + 批量粘贴解析 + 管线使用自定义双拼
    const zrm = getLibraryMapTable('lib_map_zrm')!;
    const oZero = generateZeroInitialOverrides(zrm.keyRules!, 'prefix-o');
    expect(oZero.ang).toEqual(['oh']);
    expect(oZero.ai).toEqual(['ol']);

    const pasted = parseSyllableMappingText('zhong\tzz\nguo = gg\n# comment\nshui uv,un');
    expect(pasted).toEqual({ zhong: ['zz'], guo: ['gg'], shui: ['uv', 'un'] });

    const customMap: MapTable = {
      id: 'custom_sp_test',
      name: '我的测试双拼',
      mode: 'syllable',
      keyRules: {},
      overrides: pasted,
      updatedAt: 1,
    };
    const opts = createDefaultConvertOptions();
    opts.reencode.mode = 'shuangpin';
    opts.reencode.shuangpinId = customMap.id;
    opts.reencode.customShuangpinMap = customMap;
    opts.reencode.shuangpinStyle = 'sentence';
    const res = await runConvertPipeline(
      [{ role: 'merge', rows: [createEntry('中国', { code: 'zhong guo', codeKind: 'pinyin' })] }],
      opts,
      {
        loadCharset8105: async () => [],
        loadCharTable: async () => [],
        getShuangpinMap: (id) => getLibraryMapTable(id),
        annotator: async () => [],
        getOpenCC: async () => (s) => s,
      },
    );
    expect(res.rows[0]?.code).toBe('zz gg');
  });

  it('阶段A：高级过滤（英文/数字/标点/纯汉字/词频/Top%/码长/自定义字集/正则替换）与归一化/去重策略', async () => {
    const src = [
      createEntry('  中国  ', { code: 'ZHONG GUO', frequency: 1000 }),
      createEntry('中国', { code: 'zhong guo', frequency: 500 }),
      createEntry('AI助手', { code: 'ai zhu shou', frequency: 900 }),
      createEntry('2026年', { code: '2026 nian', frequency: 800 }),
      createEntry('你好！', { code: 'ni hao', frequency: 700 }),
      createEntry('输入法', { code: 'shu ru fa', frequency: 300 }),
      createEntry('测试词', { code: 'ce shi ci', frequency: 50 }),
    ];

    const opts = createDefaultConvertOptions();
    opts.dedupe = 'word+code';
    opts.dedupeKeep = 'sumFreq';
    opts.normalize.trimWord = true;
    opts.normalize.lowercaseCode = true;
    opts.filters.dropEnglish = true;
    opts.filters.dropNumbers = true;
    opts.filters.dropPunctuation = true;
    opts.filters.minFreq = 100;
    opts.filters.regexRules = [
      {
        id: 'r1',
        enabled: true,
        target: 'code',
        action: 'replace',
        pattern: ' ',
        replacement: "'",
      },
    ];

    const res = await runConvertPipeline([{ role: 'merge', rows: src }], opts, {
      loadCharset8105: async () => [],
      loadCharTable: async () => [],
      getShuangpinMap: () => undefined,
      annotator: async () => [],
      getOpenCC: async () => (s) => s,
    });
    expect(res.rows.map((r) => `${r.word}|${r.code}|${r.frequency}`)).toEqual([
      "中国|zhong'guo|1500",
      "输入法|shu'ru'fa|300",
    ]);

    // Top 50% 按词频截断 + 自定义字集白名单
    const topOpts = createDefaultConvertOptions();
    topOpts.filters.onlyHan = true;
    topOpts.filters.topPercent = 50;
    const topRes = await runConvertPipeline(
      [
        {
          role: 'merge',
          rows: [
            createEntry('甲', { code: 'jia', frequency: 10 }),
            createEntry('乙', { code: 'yi', frequency: 90 }),
            createEntry('丙', { code: 'bing', frequency: 50 }),
            createEntry('丁', { code: 'ding', frequency: 80 }),
          ],
        },
      ],
      topOpts,
      {
        loadCharset8105: async () => [],
        loadCharTable: async () => [],
        getShuangpinMap: () => undefined,
        annotator: async () => [],
        getOpenCC: async () => (s) => s,
      },
    );
    expect(topRes.rows.map((r) => r.word)).toEqual(['乙', '丁']);

    // 自定义字集过滤
    const csOpts = createDefaultConvertOptions();
    csOpts.filters.useCustomCharset = true;
    const csRes = await runConvertPipeline(
      [{ role: 'merge', rows: [createEntry('中国', 'zg'), createEntry('北京', 'bj')] }],
      csOpts,
      {
        loadCharset8105: async () => [],
        loadCustomCharset: async () => [createEntry('中'), createEntry('国')],
        loadCharTable: async () => [],
        getShuangpinMap: () => undefined,
        annotator: async () => [],
        getOpenCC: async () => (s) => s,
      },
    );
    expect(csRes.rows.map((r) => r.word)).toEqual(['中国']);
  });

  it('阶段C：拼音保原音/声调/简拼/混合词处理、AABC、音形联合与深蓝语法兼容', async () => {
    const fakeAnnotator = async (word: string, withTone: boolean) => {
      const map: Record<string, [string, string]> = {
        重庆: ['chong qing', 'chong2 qing4'],
        绿色: ['lv se', 'lv4 se4'],
        中国: ['zhong guo', 'zhong1 guo2'],
        年: ['nian', 'nian2'],
      };
      const pair = map[word];
      if (!pair) return [];
      return (withTone ? pair[1] : pair[0]).split(' ');
    };

    // 1. 拼音 fillEmpty 保留已有准确多音字 + 混合词数字转拼音
    const pyOpts = createDefaultConvertOptions();
    pyOpts.reencode.mode = 'pinyin';
    pyOpts.reencode.pinyinScope = 'fillEmpty';
    pyOpts.reencode.mixedKeepEnglish = true;
    pyOpts.reencode.mixedNumberMode = 'toChinese';
    pyOpts.reencode.mixedKeepPunctuation = false;

    const pyRes = await runConvertPipeline(
      [
        {
          role: 'merge',
          rows: [
            createEntry('银行', { code: 'yin hang', pinyin: ['yin', 'hang'], codeKind: 'pinyin' }),
            createEntry('A2年!', { code: '', codeKind: 'none' }),
          ],
        },
      ],
      pyOpts,
      {
        loadCharset8105: async () => [],
        loadCharTable: async () => [],
        getShuangpinMap: () => undefined,
        annotator: fakeAnnotator,
        getOpenCC: async () => (s) => s,
      },
    );
    expect(pyRes.rows[0]?.code).toBe('yin hang');
    expect(pyRes.rows[1]?.code).toBe('a er nian');

    // 2. 简拼 + ü->u
    const initOpts = createDefaultConvertOptions();
    initOpts.reencode.mode = 'pinyin';
    initOpts.reencode.pinyinScope = 'overwrite';
    initOpts.reencode.pinyinStyle = 'initials';
    initOpts.reencode.pinyinUmlaut = 'u';
    initOpts.reencode.codeSep = '';
    const initRes = await runConvertPipeline(
      [{ role: 'merge', rows: [createEntry('绿色', '')] }],
      initOpts,
      {
        loadCharset8105: async () => [],
        loadCharTable: async () => [],
        getShuangpinMap: () => undefined,
        annotator: fakeAnnotator,
        getOpenCC: async () => (s) => s,
      },
    );
    expect(initRes.rows[0]?.code).toBe('ls');

    // 3. 形码 AABC vs ABCC + 深蓝语法 p11+p12+p21+p22 + 缺字回退 keepOriginal
    const wbTable = [
      createEntry('输', 'lwgj'),
      createEntry('入', 'tyi'),
      createEntry('法', 'ifcy'),
      createEntry('中', 'khk'),
      createEntry('国', 'lgyi'),
    ];
    const aabcOpts = createDefaultConvertOptions();
    aabcOpts.reencode.mode = 'char-table';
    aabcOpts.reencode.charRuleStyle = 'shape4_aabc';
    aabcOpts.reencode.onMissing = 'keepOriginal';
    const aabcRes = await runConvertPipeline(
      [
        {
          role: 'merge',
          rows: [createEntry('输入法', ''), createEntry('未知词', 'origcode')],
        },
      ],
      aabcOpts,
      {
        loadCharset8105: async () => [],
        loadCharTable: async () => wbTable,
        getShuangpinMap: () => undefined,
        annotator: fakeAnnotator,
        getOpenCC: async () => (s) => s,
      },
    );
    expect(aabcRes.rows[0]?.code).toBe('lwti');
    expect(aabcRes.rows[1]?.code).toBe('origcode');

    // 深蓝语法直接解析
    const imewlTokens = parseComposeFormula('code_e2=p11+p12+p21+n1e');
    expect(imewlTokens.length).toBe(4);

    // 4. 双拼 4 码定长 + 格式联动分隔符（跟随目标格式自动输出空格 / 撇号 / 无分隔）
    const sp4Opts = createDefaultConvertOptions('ms_wubi_lex');
    sp4Opts.reencode.mode = 'shuangpin';
    sp4Opts.reencode.shuangpinId = 'lib_map_xiaohe';
    sp4Opts.reencode.shuangpinStyle = 'fixed4';
    const sp4Res = await runConvertPipeline(
      [
        {
          role: 'merge',
          rows: [
            createEntry('中国', { code: 'zhong guo', codeKind: 'pinyin' }),
            createEntry('输入法', { code: 'shu ru fa', codeKind: 'pinyin' }),
          ],
        },
      ],
      sp4Opts,
      {
        loadCharset8105: async () => [],
        loadCharTable: async () => wbTable,
        getShuangpinMap: (id) => getLibraryMapTable(id),
        annotator: fakeAnnotator,
        getOpenCC: async () => (s) => s,
      },
    );
    // 小鹤 4 码定长：中国 -> vsgo，输入法 -> u(首声)+r(二声)+fa(末双) -> urfa
    expect(sp4Res.rows.map((r) => r.code)).toEqual(['vsgo', 'urfa']);

    // 目标格式联动分隔符：baidu_txt 自动撇号，gboard 自动无分隔，rime_pinyin 自动空格
    for (const [fmtId, expectedCode] of [
      ['baidu_txt', "zhong'guo"],
      ['gboard_zip', 'zhongguo'],
      ['rime_pinyin', 'zhong guo'],
    ] as const) {
      const autoSepOpts = createDefaultConvertOptions(fmtId);
      autoSepOpts.reencode.mode = 'pinyin';
      autoSepOpts.reencode.pinyinScope = 'overwrite';
      autoSepOpts.reencode.codeSep = 'auto';
      const autoRes = await runConvertPipeline(
        [{ role: 'merge', rows: [createEntry('中国', '')] }],
        autoSepOpts,
        {
          loadCharset8105: async () => [],
          loadCharTable: async () => [],
          getShuangpinMap: () => undefined,
          annotator: async () => ['zhong', 'guo'],
          getOpenCC: async () => (s) => s,
        },
      );
      expect(autoRes.rows[0]?.code).toBe(expectedCode);
    }

    // assessFormatLink：源格式 → 目标格式自动感知与推荐
    const scelMeta = {
      id: 's1',
      name: 'sogou.scel',
      formatId: 'sogou_scel',
      formatName: '搜狗细胞词库',
      isBinary: true,
      rowCount: 100,
      codedCount: 100,
      role: 'merge' as const,
      canReparse: false,
    };
    const gboardMeta = {
      ...scelMeta,
      formatId: 'gboard_zip',
      formatName: 'Gboard 个人字典',
    };
    const wubiMeta = {
      ...scelMeta,
      formatId: 'ms_wubi_lex',
      formatName: '微软五笔词库',
    };
    const baseOpts = createDefaultConvertOptions();

    const pyToWubi = assessFormatLink([scelMeta], 'ms_wubi_lex', baseOpts);
    expect(pyToWubi.status).toBe('needs_recode');
    expect(pyToWubi.primaryAction?.patch.mode).toBe('char-table');
    expect(pyToWubi.secondaryAction?.patch.mode).toBe('shuangpin');
    expect(pyToWubi.recommendedShuangpinStyle).toBe('fixed4');

    const compactToRime = assessFormatLink([gboardMeta], 'rime_pinyin', baseOpts);
    expect(compactToRime.status).toBe('needs_recode');
    expect(compactToRime.primaryAction?.patch.pinyinScope).toBe('segmentCompact');

    const wubiToScel = assessFormatLink([wubiMeta], 'sogou_scel', baseOpts);
    expect(wubiToScel.status).toBe('needs_recode');
    expect(wubiToScel.primaryAction?.patch.mode).toBe('pinyin');
    expect(wubiToScel.primaryAction?.patch.pinyinScope).toBe('overwrite');

    const anyToWords = assessFormatLink([scelMeta], 'words', baseOpts);
    expect(anyToWords.status).toBe('no_code_needed');
    expect(anyToWords.targetAllowsRecode).toBe(false);

    const pyToRime = assessFormatLink([scelMeta], 'rime_pinyin', baseOpts);
    expect(pyToRime.status).toBe('compatible');
  });

  it('智能桥接、Preflight 体检与多源角色（freq_ref / pinyin_ref）', async () => {
    expect(segmentCompactPinyinDP('zhongguo', 2)).toEqual(['zhong', 'guo']);
    expect(segmentCompactPinyinDP('yinhang', 2)).toEqual(['yin', 'hang']);
    expect(await restoreCompactPinyin('银行', 'yinhang')).toEqual(['yin', 'hang']);
    expect(await restoreCompactPinyin('会计', 'kuaiji')).toEqual(['kuai', 'ji']);

    const segOpts = createDefaultConvertOptions();
    segOpts.reencode.mode = 'pinyin';
    segOpts.reencode.pinyinScope = 'segmentCompact';
    segOpts.reencode.codeSep = ' ';
    const segRes = await runConvertPipeline(
      [
        {
          role: 'merge',
          rows: [
            createEntry('银行', { code: 'yinhang', codeKind: 'compact_pinyin' }),
            createEntry('中国', { code: 'zhong guo', codeKind: 'pinyin' }),
          ],
        },
      ],
      segOpts,
      {
        loadCharset8105: async () => [],
        loadCharTable: async () => [],
        getShuangpinMap: () => undefined,
        annotator: async () => ['yin', 'xing'],
        getOpenCC: async () => (s) => s,
      },
    );
    expect(segRes.rows.map((r) => `${r.word}:${r.code}`)).toEqual([
      '银行:yin hang',
      '中国:zhong guo',
    ]);

    const refOpts = createDefaultConvertOptions();
    const refRes = await runConvertPipeline(
      [
        { role: 'merge', rows: [createEntry('银行', { code: 'yin xing', codeKind: 'pinyin' })] },
        { role: 'freq_ref', rows: [createEntry('银行', '', 88888)] },
        {
          role: 'pinyin_ref',
          rows: [createEntry('银行', { code: 'yin hang', pinyin: ['yin', 'hang'] })],
        },
      ],
      refOpts,
      {
        loadCharset8105: async () => [],
        loadCharTable: async () => [],
        getShuangpinMap: () => undefined,
        annotator: async () => [],
        getOpenCC: async () => (s) => s,
      },
    );
    expect(refRes.rows[0]?.frequency).toBe(88888);
    expect(refRes.rows[0]?.code).toBe('yin hang');
    expect(refRes.rows[0]?.cols?.py).toEqual(['yin hang']);

    const lexReport = runExportPreflight(
      [createEntry('中国', { code: 'zhong guo', codeKind: 'pinyin' })],
      'ms_wubi_lex',
    );
    expect(lexReport.diagnostics.some((d) => d.id === 'cross_pinyin_to_shape')).toBe(true);

    const gboardToRime = runExportPreflight(
      [createEntry('中国', { code: 'zhongguo', codeKind: 'compact_pinyin' })],
      'rime_pinyin',
    );
    expect(gboardToRime.diagnostics.some((d) => d.id === 'compact_pinyin_unsegmented')).toBe(true);

    const scelReport = runExportPreflight(
      [createEntry('中国', { code: "zhong'guo" }), createEntry('自定义', { code: 'khlg' })],
      'sogou_scel',
      { unknownSyllable: 'phrase' },
    );
    expect(scelReport.routedToPhraseCount).toBe(1);
    expect(scelReport.diagnostics.some((d) => d.id === 'unknown_sogou_syllable')).toBe(true);

    const jdReport = runExportPreflight([createEntry('hello world', 'hw')], 'jidian_txt');
    expect(jdReport.diagnostics.some((d) => d.id === 'word_whitespace')).toBe(true);

    const msudpMany = Array.from({ length: 11 }, (_, i) => createEntry(`词${i}`, 'aa'));
    const msudpReport = runExportPreflight(msudpMany, 'ms_udp');
    expect(msudpReport.diagnostics.some((d) => d.id === 'rank_overflow' && d.count === 2)).toBe(
      true,
    );

    // 7. 轻量诊断摘要不泄漏 rowIndices 数组；多行短语与动态宏体检
    const summary = toDiagnosticSummary(msudpReport.diagnostics[0]!);
    expect(summary.hasRows).toBe(true);
    expect('rowIndices' in summary).toBe(false);

    const multiMacroRows = [
      createEntry('第一行\n第二行', 'addr'),
      createEntry('今天是 $year 年', 'rq'),
      createEntry('工', 'a'),
      createEntry('式', 'a'),
      createEntry('中国', 'khlg'),
    ];
    const rimeMultiReport = runExportPreflight(multiMacroRows, 'rime_pinyin');
    expect(rimeMultiReport.diagnostics.some((d) => d.id === 'multiline_word')).toBe(true);
    expect(rimeMultiReport.diagnostics.some((d) => d.id === 'dynamic_macro')).toBe(true);

    // 8. 码表质量分析指标
    const quality = computeQualityMetrics(multiMacroRows);
    expect(quality.singleCharCount).toBe(2);
    expect(quality.multiCharCount).toBe(3);
    expect(quality.collisionCodeCount).toBe(1);
    expect(quality.collisionRowCount).toBe(2);
    expect(quality.collisionRate).toBeCloseTo(2 / 5, 5);
    expect(quality.multilineCount).toBe(1);
    expect(quality.macroCount).toBe(1);

    // 9. 统一多源角色 charset 白名单过滤自动生效
    const charsetRes = await runConvertPipeline(
      [
        { role: 'merge', rows: [createEntry('中国', 'khlg'), createEntry('生僻𪨶', 'xxxx')] },
        { role: 'charset', rows: [createEntry('中国', '')] },
      ],
      createDefaultConvertOptions(),
      {
        loadCharset8105: async () => [],
        loadCharTable: async () => [],
        getShuangpinMap: () => undefined,
        annotator: async () => [],
        getOpenCC: async () => (s) => s,
      },
    );
    expect(charsetRes.rows.map((r) => r.word)).toEqual(['中国']);
  });
});
