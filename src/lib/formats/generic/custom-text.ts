import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeUtf8, encodeUtf16Le } from '../core/binary.ts';
import { type CustomTextOptions, DEFAULT_FORMAT_SPEC, type FormatPlugin } from '../core/types.ts';

export const DEFAULT_CUSTOM_TEXT_OPTIONS: CustomTextOptions = {
  mode: 'columns',
  fields: [{ type: 'word' }, { type: 'code' }, { type: 'frequency' }],
  delimiter: '\t',
  lineTemplate: '{word}\t{code}\t{freq}',
  commentPrefix: '#',
  skipLines: 0,
  lineEnding: '\n',
  encoding: 'auto',
};

export const CUSTOM_EXPORT_TEMPLATES: Array<{
  id: string;
  name: string;
  template: string;
  header?: string;
}> = [
  { id: 'wcf', name: '词\t码\t频', template: '{word}\t{code}\t{freq}' },
  { id: 'cw', name: '码\t词', template: '{code}\t{word}' },
  { id: 'phrase_eq', name: '码,候位=词 (搜狗/QQ短语)', template: '{code},{rank}={word}' },
  { id: 'wcfr', name: '词\t码\t频\t候位', template: '{word}\t{code}\t{freq}\t{rank}' },
  {
    id: 'rime_phrase',
    name: 'Rime 自定义短语',
    template: '{word}\t{code}\t{rank}',
    header: '# Rime custom_phrase\n# encoding: utf-8',
  },
  { id: 'gboard_tsv', name: 'Gboard 词典 TSV', template: '{code}\t{word}\tzh-CN' },
];

function decodeWithEncoding(data: Uint8Array, encoding?: CustomTextOptions['encoding']): string {
  if (!encoding || encoding === 'auto') return decodeTextAuto(data);
  if (encoding === 'utf-16le') {
    const body = data.length >= 2 && data[0] === 0xff && data[1] === 0xfe ? data.subarray(2) : data;
    return new TextDecoder('utf-16le').decode(body);
  }
  if (encoding === 'gb18030') return new TextDecoder('gb18030').decode(data);
  const body =
    data.length >= 3 && data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf
      ? data.subarray(3)
      : data;
  return new TextDecoder('utf-8').decode(body);
}

function encodeWithEncoding(text: string, encoding?: CustomTextOptions['encoding']): Uint8Array {
  if (encoding === 'gb18030') {
    throw new Error('浏览器原生暂不支持导出 GB18030 编码，请选择 UTF-8、UTF-8 BOM 或 UTF-16 LE');
  }
  if (encoding === 'utf-16le') {
    const bom = new Uint8Array([0xff, 0xfe]);
    const body = encodeUtf16Le(text);
    const out = new Uint8Array(bom.length + body.length);
    out.set(bom, 0);
    out.set(body, bom.length);
    return out;
  }
  const utf8 = encodeUtf8(text);
  if (encoding === 'utf-8-bom') {
    const out = new Uint8Array(3 + utf8.length);
    out[0] = 0xef;
    out[1] = 0xbb;
    out[2] = 0xbf;
    out.set(utf8, 3);
    return out;
  }
  return utf8;
}

/** 将 `{code},{rank}={word}` 类行模板编译为正则用于灵活导入 */
function compileTemplateRegex(template: string): { regex: RegExp; keys: string[] } | null {
  const keys: string[] = [];
  const escaped = template.replace(/\{(\w+)\}|[.*+?^${}()|[\]\\]/g, (match, key) => {
    if (key) {
      keys.push(key);
      return key === 'freq' || key === 'rank' ? '(\\d*)' : '(.*?)';
    }
    return `\\${match}`;
  });
  if (keys.length === 0) return null;
  // 让最后一个非数字捕获组贪婪匹配到行尾（兼容词条中含分隔符/等号）
  const lastGreedy = escaped.replace(/\(\.\*\?\)$/, '(.*)');
  try {
    return { regex: new RegExp(`^${lastGreedy}$`), keys };
  } catch {
    return null;
  }
}

export function parseCustomTextString(
  text: string,
  rawOptions?: Partial<CustomTextOptions>,
): DictEntry[] {
  const opts: CustomTextOptions = { ...DEFAULT_CUSTOM_TEXT_OPTIONS, ...rawOptions };
  const lines = text.split(/\r?\n/);

  let startIdx = Math.max(0, opts.skipLines ?? 0);
  if (opts.startMarker) {
    const idx = lines.findIndex((l) => l.trim() === opts.startMarker);
    if (idx !== -1) startIdx = Math.max(startIdx, idx + 1);
  }

  const commentPrefixes = (opts.commentPrefix ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const compiledTpl =
    opts.mode === 'template' && opts.lineTemplate ? compileTemplateRegex(opts.lineTemplate) : null;
  const delimiter = opts.delimiter ?? '\t';
  const entries: DictEntry[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const rawLine = lines[i]!;
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (commentPrefixes.some((p) => trimmed.startsWith(p))) continue;

    let word = '';
    let code = '';
    let pinyin: string[] | undefined;
    let frequency: number | undefined;
    let rank: number | undefined;

    if (compiledTpl) {
      const m = compiledTpl.regex.exec(trimmed);
      if (!m) continue;
      for (let k = 0; k < compiledTpl.keys.length; k++) {
        const key = compiledTpl.keys[k]!;
        const val = m[k + 1]?.trim() ?? '';
        if (key === 'word') word = val;
        else if (key === 'code') code = val;
        else if (key === 'pinyin') {
          pinyin = val ? val.split(/[\s']+/).filter(Boolean) : undefined;
          if (!code && val) code = val;
        } else if (key === 'freq' || key === 'frequency') {
          const n = Number.parseInt(val, 10);
          if (Number.isFinite(n)) frequency = n;
        } else if (key === 'rank' || key === 'pos') {
          const n = Number.parseInt(val, 10);
          if (Number.isFinite(n)) rank = n;
        }
      }
    } else {
      const cols = delimiter === ' ' ? trimmed.split(/\s+/) : rawLine.split(delimiter);
      for (let c = 0; c < opts.fields.length; c++) {
        const spec = opts.fields[c]!;
        const val = cols[c]?.trim() ?? '';
        switch (spec.type) {
          case 'word':
            word = val;
            break;
          case 'code':
            code = val;
            break;
          case 'pinyin': {
            let cleaned = val;
            if (spec.pinyinPrefix && cleaned.startsWith(spec.pinyinPrefix)) {
              cleaned = cleaned.slice(spec.pinyinPrefix.length);
            }
            if (spec.pinyinSuffix && cleaned.endsWith(spec.pinyinSuffix)) {
              cleaned = cleaned.slice(0, -spec.pinyinSuffix.length);
            }
            const sep = spec.pinyinSeparator ?? ' ';
            pinyin = cleaned ? cleaned.split(sep).filter(Boolean) : undefined;
            if (!code && cleaned) code = cleaned;
            break;
          }
          case 'frequency': {
            const n = Number.parseInt(val, 10);
            if (Number.isFinite(n)) frequency = n;
            break;
          }
          case 'rank': {
            const n = Number.parseInt(val, 10);
            if (Number.isFinite(n)) rank = n;
            break;
          }
          case 'ignore':
          case 'literal':
            break;
        }
      }
    }

    if (word) {
      entries.push(createEntry(word, { code, pinyin, frequency, rank }));
    }
  }
  return entries;
}

export function formatCustomTextEntries(
  entries: DictEntry[],
  rawOptions?: Partial<CustomTextOptions>,
): string {
  const opts: CustomTextOptions = { ...DEFAULT_CUSTOM_TEXT_OPTIONS, ...rawOptions };
  const eol = opts.lineEnding ?? '\n';
  const lines: string[] = [];

  if (opts.header?.trim()) {
    lines.push(opts.header.trimEnd());
  }

  const useTemplate = opts.mode === 'template' || Boolean(opts.lineTemplate && !rawOptions?.fields);
  const template = opts.lineTemplate || '{word}\t{code}\t{freq}';
  const delimiter = opts.delimiter ?? '\t';

  for (const e of entries) {
    if (!e.word) continue;
    if (useTemplate) {
      const py = e.pinyin?.length ? e.pinyin.join(' ') : e.code.replaceAll("'", ' ');
      const rendered = template
        .replaceAll('{word}', e.word)
        .replaceAll('{code}', e.code)
        .replaceAll('{pinyin}', py)
        .replaceAll('{freq}', e.frequency !== undefined ? String(e.frequency) : '')
        .replaceAll('{frequency}', e.frequency !== undefined ? String(e.frequency) : '')
        .replaceAll('{rank}', e.rank !== undefined ? String(e.rank) : '1')
        .replaceAll('{pos}', e.rank !== undefined ? String(e.rank) : '1');
      lines.push(rendered.replace(/\t+$/, ''));
    } else {
      const cols = opts.fields
        .filter((s) => s.type !== 'ignore')
        .map((spec) => {
          switch (spec.type) {
            case 'word':
              return e.word;
            case 'code':
              return e.code;
            case 'pinyin': {
              const sep = spec.pinyinSeparator ?? ' ';
              const body = e.pinyin?.length ? e.pinyin.join(sep) : e.code.replaceAll("'", sep);
              return `${spec.pinyinPrefix ?? ''}${body}${spec.pinyinSuffix ?? ''}`;
            }
            case 'frequency':
              return e.frequency !== undefined ? String(e.frequency) : '';
            case 'rank':
              return e.rank !== undefined ? String(e.rank) : '';
            case 'literal':
              return spec.literal ?? '';
            default:
              return '';
          }
        });
      lines.push(cols.join(delimiter));
    }
  }

  if (opts.footer?.trim()) {
    lines.push(opts.footer.trimEnd());
  }

  return `${lines.join(eol)}${eol}`;
}

export const customTextFormat: FormatPlugin = {
  meta: {
    id: 'custom_text',
    name: '自定义纯文本 / 模板',
    ecosystem: 'generic',
    category: 'generic',
    extensions: ['.txt', '.tsv'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L1',
    description: '可视化自定义列序、分隔符、行模板（如 {code},{rank}={word}）、文件编码与头尾',
    spec: DEFAULT_FORMAT_SPEC,
  },
  async import(data, rawOptions) {
    const opts = rawOptions as Partial<CustomTextOptions> | undefined;
    const text = decodeWithEncoding(data, opts?.encoding);
    return parseCustomTextString(text, opts);
  },
  async export(entries, rawOptions) {
    const opts = rawOptions as Partial<CustomTextOptions> | undefined;
    const text = formatCustomTextEntries(entries, opts);
    return encodeWithEncoding(text, opts?.encoding);
  },
};
