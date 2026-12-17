import { baiduBakFormat } from './baidu-bak.ts';
import { baiduBcdFormat, baiduBdictFormat } from './baidu-bdict.ts';
import { baiduDefFormat } from './baidu-def.ts';
import { isLikelyBinary } from './binary.ts';
import { customTextFormat } from './custom-text.ts';
import { doubaoFormat } from './doubao.ts';
import {
  iflyFormat,
  logcgFormat,
  metasequoiaFormat,
  qqPhraseFormat,
  shouxinFormat,
} from './extra-text.ts';
import { gboardFormat } from './gboard.ts';
import { gboardBinFormat } from './gboard-bin.ts';
import { jiajiaFormat } from './jiajia.ts';
import { kafanPinyinBakFormat, kafanWubiBakFormat } from './kafan.ts';
import { libimeFormat } from './libime.ts';
import { libimeBinFormat } from './libime-bin.ts';
import { macPlistFormat } from './mac-plist.ts';
import { fcitx4MbFormat, jidianMbFormat } from './mb.ts';
import { mspyUdlFormat } from './mspy-udl.ts';
import { msudpFormat } from './msudp.ts';
import { mswbLexFormat } from './mswb-lex.ts';
import {
  baiduShoujiFormat,
  baiduTxtFormat,
  binglingFormat,
  csvFormat,
  duoduoFormat,
  googleTxtFormat,
  jidianFormat,
  jsonFormat,
  qqTxtFormat,
  sogouTxtFormat,
  userPhraseFormat,
  wordsOnlyFormat,
  xiaoxiaoFormat,
} from './presets.ts';
import { qqQpydFormat } from './qq-qpyd.ts';
import { rimePinyinFormat, rimeWubiFormat } from './rime.ts';
import { rimeTablePinyinFormat, rimeTableWubiFormat } from './rime-table.ts';
import { rimeUserDbFormat } from './rime-userdb.ts';
import { qqQcelFormat, sogouScelFormat } from './scel.ts';
import { sogouBakFormat } from './sogou-bak.ts';
import { getFormatSpec } from './specs.ts';
import {
  computeSectionStats,
  type DictDocument,
  type FormatMeta,
  type FormatPlugin,
  type SniffResult,
} from './types.ts';
import { weTypeFormat } from './wetype.ts';
import { ziguangUwlFormat } from './ziguang-uwl.ts';

const ALL_FORMATS: FormatPlugin[] = [
  // 二进制拼音
  sogouScelFormat,
  qqQcelFormat,
  sogouBakFormat,
  baiduBdictFormat,
  baiduBcdFormat,
  baiduBakFormat,
  qqQpydFormat,
  mspyUdlFormat,
  doubaoFormat,
  weTypeFormat,
  ziguangUwlFormat,
  kafanPinyinBakFormat,
  gboardFormat,
  gboardBinFormat,
  libimeBinFormat,
  rimeTablePinyinFormat,
  // 纯文本拼音
  rimePinyinFormat,
  rimeUserDbFormat,
  libimeFormat,
  googleTxtFormat,
  jiajiaFormat,
  sogouTxtFormat,
  baiduTxtFormat,
  qqTxtFormat,
  logcgFormat,
  metasequoiaFormat,
  shouxinFormat,
  // 二进制五笔/形码
  mswbLexFormat,
  baiduDefFormat,
  jidianMbFormat,
  fcitx4MbFormat,
  kafanWubiBakFormat,
  rimeTableWubiFormat,
  // 纯文本五笔/形码
  rimeWubiFormat,
  duoduoFormat,
  jidianFormat,
  xiaoxiaoFormat,
  baiduShoujiFormat,
  binglingFormat,
  // 自定义短语
  msudpFormat,
  macPlistFormat,
  qqPhraseFormat,
  userPhraseFormat,
  // 纯词组与通用
  iflyFormat,
  wordsOnlyFormat,
  csvFormat,
  jsonFormat,
  customTextFormat,
];

for (const plugin of ALL_FORMATS) {
  plugin.meta.spec = getFormatSpec(plugin.meta.id);
}

const FORMAT_MAP = new Map<string, FormatPlugin>(ALL_FORMATS.map((f) => [f.meta.id, f]));

export function listFormats(): FormatMeta[] {
  return ALL_FORMATS.map((f) => f.meta);
}

export function getFormat(id: string): FormatPlugin | undefined {
  return FORMAT_MAP.get(id);
}

/** 统一结构化导入：保留元数据、逻辑分区与解析提示 */
export async function importFormatDocument(
  plugin: FormatPlugin,
  data: Uint8Array,
  options?: Record<string, unknown>,
): Promise<DictDocument> {
  if (plugin.importDocument) {
    return plugin.importDocument(data, options);
  }
  if (!plugin.import) {
    throw new Error(`格式 "${plugin.meta.id}" 不支持导入`);
  }
  const entries = await plugin.import(data, options);
  return {
    entries,
    docMeta: { sourceFormatId: plugin.meta.id },
    sectionStats: computeSectionStats(entries),
    notices: [],
  };
}

/** 统一结构化导出：自动按 FormatSpec.ioDefaults 补全原生编码与换行，并透传文档元数据 */
export async function exportFormatDocument(
  plugin: FormatPlugin,
  doc: DictDocument,
  options?: Record<string, unknown>,
): Promise<Uint8Array> {
  const spec = getFormatSpec(plugin.meta.id);
  const resolvedOptions: Record<string, unknown> = { ...(options ?? {}) };
  if (!resolvedOptions.encoding || resolvedOptions.encoding === 'formatDefault') {
    resolvedOptions.encoding = spec.ioDefaults.encoding;
  }
  if (!resolvedOptions.lineEnding || resolvedOptions.lineEnding === 'formatDefault') {
    resolvedOptions.lineEnding = spec.ioDefaults.lineEnding;
  }

  if (plugin.exportDocument) {
    return plugin.exportDocument(doc, resolvedOptions);
  }
  if (!plugin.export) {
    throw new Error(`格式 "${plugin.meta.id}" 不支持导出`);
  }
  return plugin.export(doc.entries, resolvedOptions);
}

/**
 * 自动嗅探上传文件的词库格式，按置信度降序返回候选列表
 */
export function detectFormats(data: Uint8Array, filename: string): SniffResult[] {
  const head = data.subarray(0, Math.min(data.byteLength, 8192));
  const binary = isLikelyBinary(head);
  const results: SniffResult[] = [];

  for (const plugin of ALL_FORMATS) {
    if (!plugin.meta.canImport || !plugin.sniff) continue;
    if (binary && !plugin.meta.isBinary) continue;
    const confidence = plugin.sniff(head, filename);
    if (confidence > 0) {
      results.push({
        formatId: plugin.meta.id,
        confidence,
        meta: plugin.meta,
      });
    }
  }

  return results.sort((a, b) => b.confidence - a.confidence);
}

export function detectBestFormat(data: Uint8Array, filename: string): SniffResult | undefined {
  return detectFormats(data, filename)[0];
}
