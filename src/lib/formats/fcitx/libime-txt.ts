import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const LIBIME_BASELINE_RANK = 10;
const LIBIME_MIN_WEIGHT = -6;
const LIBIME_MAX_WEIGHT = 6;
const LOG10_BASELINE = Math.log10(LIBIME_BASELINE_RANK);

/**
 * 正整数词频 → Fcitx5/LibIME 对数浮点权重（issue #436）
 * weight = clamp(log10(max(freq, 1)) - log10(10), -6, 6)
 */
export function rankToLibimeWeight(rank: number | undefined): number {
  const safe = Math.max(1, rank ?? 1);
  const w = Math.log10(safe) - LOG10_BASELINE;
  if (!Number.isFinite(w)) return 0;
  return Math.max(LIBIME_MIN_WEIGHT, Math.min(LIBIME_MAX_WEIGHT, w));
}

/** Fcitx5/LibIME 对数浮点权重 → 正整数词频 */
export function libimeWeightToRank(weight: number): number {
  if (!Number.isFinite(weight)) return 1;
  const clamped = Math.max(LIBIME_MIN_WEIGHT, Math.min(LIBIME_MAX_WEIGHT, weight));
  const rank = Math.round(10 ** (clamped + LOG10_BASELINE));
  return Math.max(1, Math.min(2_147_483_647, rank));
}

function formatLibimeWeight(weight: number): string {
  const rounded = Math.round(weight * 1_000_000) / 1_000_000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/** 对应 fcitx::stringutils::escapeForValue */
function escapeLibimeValue(str: string): string {
  const needEscape = /[\f\r\t\v "\\\n]/.test(str);
  if (!needEscape) return str;
  let out = '"';
  for (let i = 0; i < str.length; i++) {
    const c = str[i]!;
    switch (c) {
      case '\\':
        out += '\\\\';
        break;
      case '"':
        out += '\\"';
        break;
      case '\n':
        out += '\\n';
        break;
      case '\f':
        out += '\\f';
        break;
      case '\r':
        out += '\\r';
        break;
      case '\t':
        out += '\\t';
        break;
      case '\v':
        out += '\\v';
        break;
      default:
        out += c;
        break;
    }
  }
  out += '"';
  return out;
}

/** 对应 fcitx::stringutils::consumeMaybeEscapedValue 分词 */
function tokenizeLibimeLine(line: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  const n = line.length;
  const isWs = (ch: string) =>
    ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f' || ch === '\v';

  while (i < n) {
    while (i < n && isWs(line[i]!)) i++;
    if (i >= n) break;

    if (line[i] === '"') {
      i++;
      let val = '';
      while (i < n && line[i] !== '"') {
        if (line[i] === '\\' && i + 1 < n) {
          i++;
          const esc = line[i]!;
          switch (esc) {
            case 'n':
              val += '\n';
              break;
            case 't':
              val += '\t';
              break;
            case 'r':
              val += '\r';
              break;
            case 'f':
              val += '\f';
              break;
            case 'v':
              val += '\v';
              break;
            default:
              val += esc;
              break;
          }
          i++;
        } else {
          val += line[i]!;
          i++;
        }
      }
      if (i < n && line[i] === '"') i++;
      tokens.push(val);
    } else {
      let val = '';
      while (i < n && !isWs(line[i]!)) {
        val += line[i]!;
        i++;
      }
      tokens.push(val);
    }
  }
  return tokens;
}

/** Fcitx5 / LibIME 拼音文本词库：词条 pin'yin 对数权重（lue→lve, nue→nve，无 BOM UTF-8） */
export const fcitx5LibimeTxtFormat: FormatPlugin = {
  meta: {
    id: 'fcitx5_libime_txt',
    name: 'Fcitx5 / LibIME 拼音',
    ecosystem: 'fcitx',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L1',
    description:
      "Fcitx5 / LibIME 拼音纯文本词库（词条 pin'yin 对数权重，自动转换 lve/nve 与 fcitx 转义）",
    spec: {
      paradigm: 'slm_pinyin',
      codeSpec: { kind: 'syllable_pinyin', required: true, separator: "'", umlaut: 'v' },
      orderSpec: {
        mechanism: 'freq_desc',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main'], exportable: ['main'] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head, filename) {
    const sample = decodeTextAuto(head.subarray(0, 4096));
    const lines = sample
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .slice(0, 15);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      if (line.includes('\t')) continue;
      const parts = tokenizeLibimeLine(line);
      if (parts.length !== 2 && parts.length !== 3) continue;
      const word = parts[0]!;
      const py = parts[1]!;
      const weight = parts[2];
      if (!/^[a-z]+(?:'[a-z]+)*$/i.test(py)) continue;
      if (weight !== undefined && !/^-?\d+(?:\.\d+)?$/.test(weight)) continue;
      if (py.includes("'") || /[\p{Script=Han}]/u.test(word)) {
        matched++;
      }
    }
    const lower = filename.toLowerCase();
    if (matched / lines.length >= 0.7) {
      if (lower.includes('libime') || lower.includes('fcitx')) return 0.95;
      return 0.72;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const parts = tokenizeLibimeLine(line);
      if (parts.length !== 2 && parts.length !== 3) continue;
      const word = parts[0]!;
      const rawPy = parts[1]!;
      const syllables = rawPy.split("'").filter(Boolean);
      if (!word || syllables.length === 0) continue;

      let frequency: number | undefined;
      let weightHint: number | undefined;
      if (parts.length === 3) {
        const parsedWeight = Number(parts[2]);
        if (!Number.isFinite(parsedWeight)) continue;
        weightHint = parsedWeight;
        // 兼容老工具直接写大整数词频（> 6）以及原生对数浮点权重（-6..6）
        frequency =
          parsedWeight > LIBIME_MAX_WEIGHT
            ? Math.round(parsedWeight)
            : libimeWeightToRank(parsedWeight);
      }

      entries.push(
        createEntry(word, {
          pinyin: syllables,
          code: syllables.join("'"),
          frequency,
          weightHint,
          codeKind: 'pinyin',
        }),
      );
    }
    return entries;
  },
  async export(entries, options) {
    const lines: string[] = [];
    for (const e of entries) {
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      const rawCode = e.code.trim();
      let py = rawCode ? rawCode.replaceAll(/\s+/g, "'") : (e.pinyin?.join("'") ?? '');
      if (!py) continue;
      // LibIME 规范使用 lve / nve 而非 lue / nue
      py = py.replaceAll(/\blue\b/gi, 'lve').replaceAll(/\bnue\b/gi, 'nve');
      const weight =
        e.weightHint !== undefined &&
        e.weightHint >= LIBIME_MIN_WEIGHT &&
        e.weightHint <= LIBIME_MAX_WEIGHT
          ? e.weightHint
          : rankToLibimeWeight(e.frequency);
      lines.push(`${escapeLibimeValue(e.word)} ${py} ${formatLibimeWeight(weight)}`);
    }
    return encodeTextLines(lines, {
      encoding: 'utf-8',
      lineEnding: '\n',
      ...options,
    });
  },
};
