import { applePlistFormat } from './apple/plist.ts';
import { baiduBakFormat } from './baidu/bak.ts';
import { baiduBcdFormat } from './baidu/bcd.ts';
import { baiduBdictFormat } from './baidu/bdict.ts';
import { baiduDefFormat } from './baidu/def.ts';
import { baiduTableFormat } from './baidu/table.ts';
import { baiduTxtFormat } from './baidu/txt.ts';
import { isLikelyBinary } from './core/binary.ts';
import {
  computeSectionStats,
  DEFAULT_FORMAT_SPEC,
  type DictDocument,
  type FormatMeta,
  type FormatPlugin,
  type FormatSpec,
  type SniffResult,
} from './core/types.ts';
import { doubaoUsrFormat } from './doubao/usr.ts';
import { fcitx4MbFormat } from './fcitx/fcitx4-mb.ts';
import { fcitx5LibimeDictFormat } from './fcitx/libime-dict.ts';
import { fcitx5LibimeTxtFormat } from './fcitx/libime-txt.ts';
import { csvFormat } from './generic/csv.ts';
import { customTextFormat } from './generic/custom-text.ts';
import { jsonFormat } from './generic/json.ts';
import { wordsOnlyFormat } from './generic/words.ts';
import { gboardBinFormat } from './google/gboard-bin.ts';
import { gboardZipFormat } from './google/gboard-zip.ts';
import { googlePinyinTxtFormat } from './google/google-pinyin-txt.ts';
import { msPinyinUdlFormat } from './microsoft/pinyin-udl.ts';
import { msUdpFormat } from './microsoft/udp.ts';
import { msWubiLexFormat } from './microsoft/wubi-lex.ts';
import { iflyTxtFormat } from './other/ifly.ts';
import { jiajiaTxtFormat } from './other/jiajia.ts';
import { kafanPinyinBakFormat, kafanWubiBakFormat } from './other/kafan.ts';
import { logcgTxtFormat } from './other/logcg.ts';
import { metasequoiaTxtFormat } from './other/metasequoia.ts';
import { shouxinTxtFormat } from './other/shouxin.ts';
import { ziguangUwlFormat } from './other/ziguang-uwl.ts';
import { qqPhraseFormat } from './qq/phrase.ts';
import { qqQcelFormat } from './qq/qcel.ts';
import { qqQpydFormat } from './qq/qpyd.ts';
import { qqTxtFormat } from './qq/txt.ts';
import { rimeTablePinyinFormat, rimeTableWubiFormat } from './rime/table-bin.ts';
import { rimeUserDbFormat } from './rime/userdb.ts';
import { rimePinyinFormat, rimeWubiFormat } from './rime/yaml.ts';
import { binglingTxtFormat } from './shape/bingling.ts';
import { duoduoTxtFormat } from './shape/duoduo.ts';
import { jidianMbFormat } from './shape/jidian-mb.ts';
import { jidianTxtFormat } from './shape/jidian-txt.ts';
import { xiaoxiaoTxtFormat } from './shape/xiaoxiao.ts';
import { sogouBakFormat } from './sogou/bak.ts';
import { sogouPhraseFormat } from './sogou/phrase.ts';
import { sogouScelFormat } from './sogou/scel.ts';
import { sogouTxtFormat } from './sogou/txt.ts';
import { wetypeLeveldbFormat } from './wetype/leveldb.ts';

const ALL_FORMATS: FormatPlugin[] = [
  // 二进制拼音
  sogouScelFormat,
  qqQcelFormat,
  sogouBakFormat,
  baiduBdictFormat,
  baiduBcdFormat,
  baiduBakFormat,
  qqQpydFormat,
  msPinyinUdlFormat,
  doubaoUsrFormat,
  wetypeLeveldbFormat,
  ziguangUwlFormat,
  kafanPinyinBakFormat,
  gboardZipFormat,
  gboardBinFormat,
  fcitx5LibimeDictFormat,
  rimeTablePinyinFormat,
  // 纯文本拼音
  rimePinyinFormat,
  rimeUserDbFormat,
  fcitx5LibimeTxtFormat,
  googlePinyinTxtFormat,
  jiajiaTxtFormat,
  sogouTxtFormat,
  baiduTxtFormat,
  qqTxtFormat,
  logcgTxtFormat,
  metasequoiaTxtFormat,
  shouxinTxtFormat,
  // 二进制五笔/形码
  msWubiLexFormat,
  baiduDefFormat,
  jidianMbFormat,
  fcitx4MbFormat,
  kafanWubiBakFormat,
  rimeTableWubiFormat,
  // 纯文本五笔/形码
  rimeWubiFormat,
  duoduoTxtFormat,
  jidianTxtFormat,
  xiaoxiaoTxtFormat,
  baiduTableFormat,
  binglingTxtFormat,
  // 自定义短语
  msUdpFormat,
  applePlistFormat,
  qqPhraseFormat,
  sogouPhraseFormat,
  // 纯词组与通用
  iflyTxtFormat,
  wordsOnlyFormat,
  csvFormat,
  jsonFormat,
  customTextFormat,
];

const FORMAT_MAP = new Map<string, FormatPlugin>(ALL_FORMATS.map((f) => [f.meta.id, f]));

export function listFormats(): FormatMeta[] {
  return ALL_FORMATS.map((f) => f.meta);
}

export function getFormat(id: string): FormatPlugin | undefined {
  return FORMAT_MAP.get(id);
}

export function getFormatSpec(formatId: string): FormatSpec {
  return FORMAT_MAP.get(formatId)?.meta.spec ?? DEFAULT_FORMAT_SPEC;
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
  const spec = plugin.meta.spec;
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

/** 自动嗅探上传文件的词库格式，按置信度降序返回候选列表 */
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
