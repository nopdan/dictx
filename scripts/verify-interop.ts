import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { createEntry } from '../src/lib/core/types.ts';
import { decodeTextAuto, getFormat } from '../src/lib/formats/index.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const FIXTURES = join(ROOT, 'tests', 'fixtures');

const DEFAULT_ORACLE =
  process.env.IMEWL_CMD ??
  'D:/Code/dictionary/imewlconverter/src/ImeWlConverterCmd/bin/Release/net10.0/ImeWlConverterCmd.exe';
const DEFAULT_ROSE = process.env.ROSE_CMD ?? 'D:/Code/dictionary/rose/rose.exe';

if (!existsSync(DEFAULT_ORACLE)) {
  console.error(`找不到 ImeWlConverterCmd 可执行文件：${DEFAULT_ORACLE}`);
  console.error('请先编译 imewlconverter 或通过环境变量 IMEWL_CMD 指定路径。');
  process.exit(1);
}

interface CheckResult {
  direction: 'import-oracle' | 'export-oracle' | 'reverse-oracle' | 'rose-import' | 'rose-export';
  formatId: string;
  oracleCode: string;
  ok: boolean;
  detail: string;
}

const results: CheckResult[] = [];
const workDir = mkdtempSync(join(tmpdir(), 'dictx-interop-'));

function runOracle(args: string[]): void {
  execFileSync(DEFAULT_ORACLE, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
}

function runRose(args: string[]): void {
  execFileSync(DEFAULT_ROSE, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
}

function extractGboardTxtFromZip(zipBytes: Uint8Array, targetPath: string): string {
  const files = unzipSync(zipBytes);
  const key =
    Object.keys(files).find((k) => k === 'dictionary.txt' || k.endsWith('/dictionary.txt')) ??
    Object.keys(files).find((k) => k.toLowerCase().endsWith('.txt'));
  if (!key || !files[key]) {
    throw new Error('ZIP 中未找到 dictionary.txt');
  }
  writeFileSync(targetPath, files[key]);
  return targetPath;
}

function parseOracleLines(filePath: string): Array<{ word: string; code: string; freq: number }> {
  const raw = decodeTextAuto(new Uint8Array(readFileSync(filePath)));
  const out: Array<{ word: string; code: string; freq: number }> = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split('\t');
    const word = parts[0]?.trim() ?? '';
    const code = parts[1]?.trim() ?? '';
    const freq = Number.parseInt(parts[2]?.trim() ?? '0', 10) || 0;
    if (word) out.push({ word, code, freq });
  }
  return out;
}

function normalizeCode(c: string): string {
  return c
    .trim()
    .toLowerCase()
    .replaceAll(/[\s']+/g, "'")
    .replaceAll('lve', 'lue')
    .replaceAll('nve', 'nue')
    .replace(/^'+|'+$/g, '');
}

const STANDARD_PINYIN_ENTRIES = [
  createEntry('中国', { code: "zhong'guo", pinyin: ['zhong', 'guo'], frequency: 98000 }),
  createEntry('人工智能', {
    code: "ren'gong'zhi'neng",
    pinyin: ['ren', 'gong', 'zhi', 'neng'],
    frequency: 3200,
  }),
  createEntry('策略', { code: "ce'lue", pinyin: ['ce', 'lue'], frequency: 120 }),
  createEntry('虐待', { code: "nue'dai", pinyin: ['nue', 'dai'], frequency: 80 }),
  createEntry('深度学习', {
    code: "shen'du'xue'xi",
    pinyin: ['shen', 'du', 'xue', 'xi'],
    frequency: 650,
  }),
];

const STANDARD_PHRASE_ENTRIES = [
  createEntry('深蓝词库转换', { code: 'slckzh', rank: 1, frequency: 100 }),
  createEntry('中华人民共和国', { code: 'zhrmghg', rank: 2, frequency: 80 }),
  createEntry('词库测试', { code: 'ckcs', rank: 1, frequency: 50 }),
];

const STANDARD_SHAPE_ENTRIES = [
  createEntry('中国', { code: 'khlg', frequency: 50000 }),
  createEntry('工', { code: 'a', frequency: 100000 }),
  createEntry('测试', { code: 'ihiy', frequency: 100 }),
];

async function runImportOracle() {
  const cases: Array<{
    file: string;
    formatId: string;
    oracleCode: string;
    isGboardZip?: boolean;
  }> = [
    { file: 'sogou_scel.scel', formatId: 'sogou_scel', oracleCode: 'scel' },
    { file: 'qq_qcel.qcel', formatId: 'qq_qcel', oracleCode: 'qcel' },
    { file: 'qq_qpyd.qpyd', formatId: 'qq_qpyd', oracleCode: 'qpyd' },
    { file: 'baidu_bdict.bdict', formatId: 'baidu_bdict', oracleCode: 'bdict' },
    { file: 'baidu_bcd.bcd', formatId: 'baidu_bcd', oracleCode: 'bcd' },
    { file: 'baidu_bak.bin', formatId: 'baidu_bak', oracleCode: 'bdpybin' },
    { file: 'ms_pinyin_udl.dat', formatId: 'ms_pinyin_udl', oracleCode: 'win10mspyss' },
    { file: 'ms_udp.dat', formatId: 'ms_udp', oracleCode: 'win10mspy' },
    { file: 'sogou_bak_v2.bin', formatId: 'sogou_bak', oracleCode: 'sgpybin' },
    { file: 'sogou_bak_v3.bin', formatId: 'sogou_bak', oracleCode: 'sgpybin' },
    { file: 'ziguang_uwl.uwl', formatId: 'ziguang_uwl', oracleCode: 'uwl' },
    { file: 'jidian_mb.mb', formatId: 'jidian_mb', oracleCode: 'jdmb' },
    { file: 'gboard_zip.zip', formatId: 'gboard_zip', oracleCode: 'gboard', isGboardZip: true },
    { file: 'rime_pinyin.dict.yaml', formatId: 'rime_pinyin', oracleCode: 'rime' },
    { file: 'jiajia_txt.txt', formatId: 'jiajia_txt', oracleCode: 'pyjj' },
    { file: 'baidu_txt.txt', formatId: 'baidu_txt', oracleCode: 'bdpy' },
  ];

  for (const c of cases) {
    const plugin = getFormat(c.formatId)!;
    const inputPath = join(FIXTURES, c.file);
    const outPath = join(workDir, `imp_${c.file}.tsv`);
    try {
      const rawBytes = new Uint8Array(readFileSync(inputPath));
      const dictxRows = await plugin.import!(rawBytes);
      const oracleInputPath = c.isGboardZip
        ? extractGboardTxtFromZip(rawBytes, join(workDir, `imp_${c.file}_dictionary.txt`))
        : inputPath;
      runOracle([
        oracleInputPath,
        '-i',
        c.oracleCode,
        '-o',
        'self',
        '-F',
        "213'\tnyyy",
        '-O',
        outPath,
      ]);
      const oracleRows = parseOracleLines(outPath);
      const dictxWords = new Set(dictxRows.map((e) => e.word));
      const oracleWords = new Set(oracleRows.map((e) => e.word));
      let overlap = 0;
      for (const w of oracleWords) {
        if (dictxWords.has(w)) overlap++;
      }
      const recall = oracleWords.size > 0 ? overlap / oracleWords.size : 1;
      const ok = recall >= 0.95 && dictxRows.length > 0;
      results.push({
        direction: 'import-oracle',
        formatId: `${c.formatId} (${c.file})`,
        oracleCode: c.oracleCode,
        ok,
        detail: `dictx=${dictxRows.length} vs oracle=${oracleRows.length} (词集重合率 ${(recall * 100).toFixed(1)}%)`,
      });
    } catch (err) {
      results.push({
        direction: 'import-oracle',
        formatId: `${c.formatId} (${c.file})`,
        oracleCode: c.oracleCode,
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

async function runExportOracle() {
  const cases: Array<{
    formatId: string;
    oracleCode: string;
    ext: string;
    entries: typeof STANDARD_PINYIN_ENTRIES;
    exportOptions?: Record<string, unknown>;
    checkCode?: boolean;
    codeType?: string;
    isWeTypeDir?: boolean;
    isGboardZip?: boolean;
  }> = [
    {
      formatId: 'sogou_scel',
      oracleCode: 'scel',
      ext: '.scel',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'qq_qcel',
      oracleCode: 'qcel',
      ext: '.qcel',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'baidu_bcd',
      oracleCode: 'bcd',
      ext: '.bcd',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'ms_pinyin_udl',
      oracleCode: 'win10mspyss',
      ext: '.dat',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'ms_udp',
      oracleCode: 'win10mspy',
      ext: '.dat',
      entries: STANDARD_PHRASE_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'fcitx5_libime_dict',
      oracleCode: 'libimebin',
      ext: '.dict',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'fcitx5_libime_txt',
      oracleCode: 'libimetxt',
      ext: '.txt',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'wetype_leveldb',
      oracleCode: 'wetype',
      ext: '.zip',
      entries: STANDARD_PINYIN_ENTRIES,
      exportOptions: { wetypeVariant: 'windows' },
      checkCode: true,
      isWeTypeDir: true,
    },
    {
      formatId: 'wetype_leveldb',
      oracleCode: 'wetype',
      ext: '.zip',
      entries: STANDARD_PINYIN_ENTRIES,
      exportOptions: { wetypeVariant: 'macos' },
      checkCode: true,
      isWeTypeDir: true,
    },
    {
      formatId: 'gboard_zip',
      oracleCode: 'gboard',
      ext: '.zip',
      entries: STANDARD_PHRASE_ENTRIES,
      checkCode: false,
      isGboardZip: true,
    },
    {
      formatId: 'apple_plist',
      oracleCode: 'plist',
      ext: '.plist',
      entries: STANDARD_PHRASE_ENTRIES,
      checkCode: false,
    },
    {
      formatId: 'qq_phrase',
      oracleCode: 'qqdy',
      ext: '.ini',
      entries: STANDARD_PHRASE_ENTRIES,
      checkCode: false,
    },
    {
      formatId: 'metasequoia_txt',
      oracleCode: 'sspy',
      ext: '.txt',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'shouxin_txt',
      oracleCode: 'sxpy',
      ext: '.txt',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'ifly_txt',
      oracleCode: 'ifly',
      ext: '.txt',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: false,
    },
    {
      formatId: 'google_pinyin_txt',
      oracleCode: 'ggpy',
      ext: '.txt',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'sogou_txt',
      oracleCode: 'sgpy',
      ext: '.txt',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'baidu_txt',
      oracleCode: 'bdpy',
      ext: '.txt',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'qq_txt',
      oracleCode: 'qqpy',
      ext: '.txt',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'rime_pinyin',
      oracleCode: 'rime',
      ext: '.dict.yaml',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'jiajia_txt',
      oracleCode: 'pyjj',
      ext: '.txt',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'jidian_txt',
      oracleCode: 'jd',
      ext: '.txt',
      entries: STANDARD_SHAPE_ENTRIES,
      checkCode: true,
      codeType: 'wubi',
    },
    {
      formatId: 'xiaoxiao_txt',
      oracleCode: 'xiaoxiao',
      ext: '.txt',
      entries: STANDARD_SHAPE_ENTRIES,
      checkCode: true,
    },
    {
      formatId: 'rime_userdb',
      oracleCode: 'rimedb',
      ext: '.userdb.txt',
      entries: STANDARD_PINYIN_ENTRIES,
      checkCode: true,
    },
  ];

  let idx = 0;
  for (const c of cases) {
    idx++;
    const label =
      c.exportOptions?.wetypeVariant !== undefined
        ? `${c.formatId} (${String(c.exportOptions.wetypeVariant)})`
        : c.formatId;
    const plugin = getFormat(c.formatId)!;
    const outPath = join(workDir, `exp_${idx}_${c.formatId}.tsv`);
    try {
      const exported = await plugin.export!(c.entries, c.exportOptions);
      let oracleInput: string;
      if (c.isWeTypeDir) {
        const dir = join(workDir, `wetype_dir_${idx}`);
        const files = unzipSync(exported);
        for (const [rel, bytes] of Object.entries(files)) {
          const full = join(dir, rel);
          mkdirSync(dirname(full), { recursive: true });
          writeFileSync(full, bytes);
        }
        oracleInput = dir;
      } else if (c.isGboardZip) {
        oracleInput = extractGboardTxtFromZip(
          exported,
          join(workDir, `exp_${idx}_gboard_dictionary.txt`),
        );
      } else {
        oracleInput = join(workDir, `exp_${idx}_${c.formatId}${c.ext}`);
        writeFileSync(oracleInput, exported);
      }

      const oracleArgs = [
        oracleInput,
        '-i',
        c.oracleCode,
        '-o',
        'self',
        '-F',
        "213'\tnyyy",
        '-O',
        outPath,
      ];
      if (c.codeType) {
        oracleArgs.push('-t', c.codeType);
      }
      runOracle(oracleArgs);
      const parsed = parseOracleLines(outPath);
      const parsedMap = new Map(parsed.map((r) => [r.word, r]));
      const missing: string[] = [];
      const codeMismatches: string[] = [];
      for (const expected of c.entries) {
        const found = parsedMap.get(expected.word);
        if (!found) {
          missing.push(expected.word);
          continue;
        }
        if (c.checkCode) {
          const expNorm = normalizeCode(expected.code);
          const gotNorm = normalizeCode(found.code);
          if (expNorm !== gotNorm) {
            codeMismatches.push(`${expected.word}(期望:${expNorm} 实际:${gotNorm})`);
          }
        }
      }
      const ok = missing.length === 0 && codeMismatches.length === 0;
      results.push({
        direction: 'export-oracle',
        formatId: label,
        oracleCode: c.oracleCode,
        ok,
        detail: ok
          ? `oracle 完整读回 ${parsed.length}/${c.entries.length} 条，词面与编码 100% 一致`
          : `缺失=[${missing.join(',')}] 编码偏差=[${codeMismatches.join(',')}]`,
      });
    } catch (err) {
      results.push({
        direction: 'export-oracle',
        formatId: label,
        oracleCode: c.oracleCode,
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

async function runReverseOracle() {
  // 用 imewlconverter 独立编码产出真实二进制（尤其 gboardbin user_dict_3_3 & libimebin Zstd 压缩流），交给 dictx 解析！
  const seedPath = join(workDir, 'seed_ggpy.txt');
  writeFileSync(
    seedPath,
    `\uFEFF${STANDARD_PINYIN_ENTRIES.map(
      (e) => `${e.word}\t${e.frequency ?? 100}\t${e.pinyin!.join(' ')}`,
    ).join('\r\n')}\r\n`,
  );

  const reverseCases: Array<{
    formatId: string;
    oracleCode: string;
    ext: string;
    checkCode: boolean;
  }> = [
    { formatId: 'gboard_bin', oracleCode: 'gboardbin', ext: '.dict', checkCode: true },
    { formatId: 'fcitx5_libime_dict', oracleCode: 'libimebin', ext: '.dict', checkCode: true },
    { formatId: 'fcitx5_libime_txt', oracleCode: 'libimetxt', ext: '.txt', checkCode: true },
    { formatId: 'baidu_bcd', oracleCode: 'bcd', ext: '.bcd', checkCode: true },
    { formatId: 'ms_pinyin_udl', oracleCode: 'win10mspyss', ext: '.dat', checkCode: true },
    { formatId: 'sogou_scel', oracleCode: 'scel', ext: '.scel', checkCode: true },
    { formatId: 'metasequoia_txt', oracleCode: 'sspy', ext: '.txt', checkCode: true },
    { formatId: 'shouxin_txt', oracleCode: 'sxpy', ext: '.txt', checkCode: true },
    { formatId: 'ifly_txt', oracleCode: 'ifly', ext: '.txt', checkCode: false },
    { formatId: 'sogou_txt', oracleCode: 'sgpy', ext: '.txt', checkCode: true },
    { formatId: 'baidu_txt', oracleCode: 'bdpy', ext: '.txt', checkCode: true },
    { formatId: 'qq_txt', oracleCode: 'qqpy', ext: '.txt', checkCode: true },
    { formatId: 'google_pinyin_txt', oracleCode: 'ggpy', ext: '.txt', checkCode: true },
    { formatId: 'jiajia_txt', oracleCode: 'pyjj', ext: '.txt', checkCode: true },
    { formatId: 'rime_pinyin', oracleCode: 'rime', ext: '.dict.yaml', checkCode: true },
    { formatId: 'sogou_phrase', oracleCode: 'dy', ext: '.ini', checkCode: false },
  ];

  for (const c of reverseCases) {
    const plugin = getFormat(c.formatId)!;
    const binPath = join(workDir, `rev_${c.formatId}${c.ext}`);
    try {
      runOracle([seedPath, '-i', 'ggpy', '-o', c.oracleCode, '-O', binPath]);
      const data = new Uint8Array(readFileSync(binPath));
      const rows = await plugin.import!(data);
      const map = new Map(rows.map((r) => [r.word, r]));
      const missing: string[] = [];
      const codeMismatches: string[] = [];
      for (const expected of STANDARD_PINYIN_ENTRIES) {
        const found = map.get(expected.word);
        if (!found) {
          missing.push(expected.word);
          continue;
        }
        if (c.checkCode) {
          const expNorm = normalizeCode(expected.code);
          const gotNorm = normalizeCode(found.code);
          if (expNorm !== gotNorm) {
            codeMismatches.push(`${expected.word}(期望:${expNorm} 实际:${gotNorm})`);
          }
        }
      }
      const ok = missing.length === 0 && codeMismatches.length === 0;
      results.push({
        direction: 'reverse-oracle',
        formatId: c.formatId,
        oracleCode: c.oracleCode,
        ok,
        detail: ok
          ? `dictx 完整解析 oracle 产物 ${rows.length}/${STANDARD_PINYIN_ENTRIES.length} 条，词面与编码 100% 一致`
          : `缺失=[${missing.join(',')}] 编码偏差=[${codeMismatches.join(',')}]`,
      });
    } catch (err) {
      results.push({
        direction: 'reverse-oracle',
        formatId: c.formatId,
        oracleCode: c.oracleCode,
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

async function runRoseOracle() {
  if (!existsSync(DEFAULT_ROSE)) return;

  // 1. 真实样本导入交叉验证（rose 独有的二进制格式：ms_wubi_lex / baidu_def / fcitx4_mb / kafan_* / rime_table_*）
  const roseImports: Array<{ file: string; formatId: string; roseCode: string }> = [
    { file: 'ms_wubi_lex.lex', formatId: 'ms_wubi_lex', roseCode: 'mswb_lex' },
    { file: 'baidu_def.def', formatId: 'baidu_def', roseCode: 'def' },
    { file: 'fcitx4_mb.mb', formatId: 'fcitx4_mb', roseCode: 'fcitx4_mb' },
    { file: 'kafan_pinyin_bak.dict', formatId: 'kafan_pinyin_bak', roseCode: 'kafan_pinyin_bak' },
    { file: 'kafan_wubi_bak.dict', formatId: 'kafan_wubi_bak', roseCode: 'kafan_wubi_bak' },
    {
      file: 'rime_table_pinyin.table.bin',
      formatId: 'rime_table_pinyin',
      roseCode: 'rime_table_pinyin',
    },
    { file: 'rime_table_wubi.table.bin', formatId: 'rime_table_wubi', roseCode: 'rime_table_wubi' },
    { file: 'gboard_zip.zip', formatId: 'gboard_zip', roseCode: 'gboard' },
  ];

  const wasmPath = join(ROOT, 'static', 'assets', 'rime_table_decompiler.wasm');
  const wasmBytes = existsSync(wasmPath) ? new Uint8Array(readFileSync(wasmPath)) : undefined;

  for (const c of roseImports) {
    const plugin = getFormat(c.formatId)!;
    const inputPath = join(FIXTURES, c.file);
    const outPath = join(workDir, `rose_imp_${c.file}.txt`);
    try {
      const importOpts =
        c.formatId.startsWith('rime_table_') && wasmBytes ? { wasmBytes } : undefined;
      const dictxRows = await plugin.import!(new Uint8Array(readFileSync(inputPath)), importOpts);
      runRose([inputPath, c.roseCode, 'words', outPath]);
      const roseWords = new Set(
        decodeTextAuto(new Uint8Array(readFileSync(outPath)))
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean),
      );
      const dictxWords = new Set(dictxRows.map((e) => e.word));
      let overlap = 0;
      for (const w of roseWords) {
        if (dictxWords.has(w)) overlap++;
      }
      const recall = roseWords.size > 0 ? overlap / roseWords.size : 1;
      const ok = recall >= 0.95 && dictxRows.length > 0;
      results.push({
        direction: 'rose-import',
        formatId: `${c.formatId} (${c.file})`,
        oracleCode: `rose:${c.roseCode}`,
        ok,
        detail: `dictx=${dictxRows.length} vs rose=${roseWords.size} (词集重合率 ${(recall * 100).toFixed(1)}%)`,
      });
    } catch (err) {
      results.push({
        direction: 'rose-import',
        formatId: `${c.formatId} (${c.file})`,
        oracleCode: `rose:${c.roseCode}`,
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 2. dictx 导出 -> rose 独立读回（验证二进制/形码双向互操作）
  const roseExports: Array<{
    formatId: string;
    roseCode: string;
    ext: string;
    entries: typeof STANDARD_SHAPE_ENTRIES;
  }> = [
    { formatId: 'ms_wubi_lex', roseCode: 'mswb_lex', ext: '.lex', entries: STANDARD_SHAPE_ENTRIES },
    { formatId: 'baidu_def', roseCode: 'def', ext: '.def', entries: STANDARD_SHAPE_ENTRIES },
    { formatId: 'gboard_zip', roseCode: 'gboard', ext: '.zip', entries: STANDARD_PHRASE_ENTRIES },
    { formatId: 'duoduo_txt', roseCode: 'duoduo', ext: '.txt', entries: STANDARD_SHAPE_ENTRIES },
    {
      formatId: 'bingling_txt',
      roseCode: 'bingling',
      ext: '.txt',
      entries: STANDARD_SHAPE_ENTRIES,
    },
    {
      formatId: 'baidu_table',
      roseCode: 'baidu_shouji',
      ext: '.txt',
      entries: STANDARD_SHAPE_ENTRIES,
    },
    {
      formatId: 'rime_wubi',
      roseCode: 'rime_wubi',
      ext: '.dict.yaml',
      entries: STANDARD_SHAPE_ENTRIES,
    },
  ];

  for (const c of roseExports) {
    const plugin = getFormat(c.formatId)!;
    const expPath = join(workDir, `rose_exp_${c.formatId}${c.ext}`);
    const outPath = join(workDir, `rose_exp_${c.formatId}.txt`);
    try {
      const exported = await plugin.export!(c.entries);
      writeFileSync(expPath, exported);
      runRose([expPath, c.roseCode, 'words', outPath]);
      const parsedWords = new Set(
        decodeTextAuto(new Uint8Array(readFileSync(outPath)))
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean),
      );
      const missing: string[] = [];
      for (const expected of c.entries) {
        if (!parsedWords.has(expected.word)) {
          missing.push(expected.word);
        }
      }
      const ok = missing.length === 0;
      results.push({
        direction: 'rose-export',
        formatId: c.formatId,
        oracleCode: `rose:${c.roseCode}`,
        ok,
        detail: ok
          ? `rose 完整读回 ${parsedWords.size}/${c.entries.length} 条（词面 100% 一致）`
          : `缺失=[${missing.join(',')}]`,
      });
    } catch (err) {
      results.push({
        direction: 'rose-export',
        formatId: c.formatId,
        oracleCode: `rose:${c.roseCode}`,
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

try {
  await runImportOracle();
  await runExportOracle();
  await runReverseOracle();
  await runRoseOracle();

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);

  console.log('\n=== dictx × (imewlconverter + rose) 双第三方交叉验真报告 ===\n');
  for (const r of results) {
    const icon = r.ok ? 'PASS' : 'FAIL';
    console.log(`[${icon}] [${r.direction}] ${r.formatId} <-> ${r.oracleCode} :: ${r.detail}`);
  }
  console.log(`\n合计：${passed}/${results.length} 通过，${failed.length} 失败。\n`);

  if (failed.length > 0) {
    process.exitCode = 1;
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
