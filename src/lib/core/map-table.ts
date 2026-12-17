import type { MapTable } from './types.ts';

/** 现代汉语标准全拼音节总表（约 410 个有效音节，用于映射表透明预览与校验） */
export const STANDARD_SYLLABLES: readonly string[] = [
  'a',
  'ai',
  'an',
  'ang',
  'ao',
  'e',
  'ei',
  'en',
  'eng',
  'er',
  'o',
  'ou',
  'ba',
  'bai',
  'ban',
  'bang',
  'bao',
  'bei',
  'ben',
  'beng',
  'bi',
  'bian',
  'biao',
  'bie',
  'bin',
  'bing',
  'bo',
  'bu',
  'ca',
  'cai',
  'can',
  'cang',
  'cao',
  'ce',
  'cen',
  'ceng',
  'ci',
  'cong',
  'cou',
  'cu',
  'cuan',
  'cui',
  'cun',
  'cuo',
  'cha',
  'chai',
  'chan',
  'chang',
  'chao',
  'che',
  'chen',
  'cheng',
  'chi',
  'chong',
  'chou',
  'chu',
  'chua',
  'chuai',
  'chuan',
  'chuang',
  'chui',
  'chun',
  'chuo',
  'da',
  'dai',
  'dan',
  'dang',
  'dao',
  'de',
  'dei',
  'den',
  'deng',
  'di',
  'dia',
  'dian',
  'diao',
  'die',
  'ding',
  'diu',
  'dong',
  'dou',
  'du',
  'duan',
  'dui',
  'dun',
  'duo',
  'fa',
  'fan',
  'fang',
  'fei',
  'fen',
  'feng',
  'fo',
  'fou',
  'fu',
  'ga',
  'gai',
  'gan',
  'gang',
  'gao',
  'ge',
  'gei',
  'gen',
  'geng',
  'gong',
  'gou',
  'gu',
  'gua',
  'guai',
  'guan',
  'guang',
  'gui',
  'gun',
  'guo',
  'ha',
  'hai',
  'han',
  'hang',
  'hao',
  'he',
  'hei',
  'hen',
  'heng',
  'hong',
  'hou',
  'hu',
  'hua',
  'huai',
  'huan',
  'huang',
  'hui',
  'hun',
  'huo',
  'ji',
  'jia',
  'jian',
  'jiang',
  'jiao',
  'jie',
  'jin',
  'jing',
  'jiong',
  'jiu',
  'ju',
  'juan',
  'jue',
  'jun',
  'ka',
  'kai',
  'kan',
  'kang',
  'kao',
  'ke',
  'kei',
  'ken',
  'keng',
  'kong',
  'kou',
  'ku',
  'kua',
  'kuai',
  'kuan',
  'kuang',
  'kui',
  'kun',
  'kuo',
  'la',
  'lai',
  'lan',
  'lang',
  'lao',
  'le',
  'lei',
  'leng',
  'li',
  'lia',
  'lian',
  'liang',
  'liao',
  'lie',
  'lin',
  'ling',
  'liu',
  'lo',
  'long',
  'lou',
  'lu',
  'luan',
  'lue',
  'lun',
  'luo',
  'lv',
  'ma',
  'mai',
  'man',
  'mang',
  'mao',
  'me',
  'mei',
  'men',
  'meng',
  'mi',
  'mian',
  'miao',
  'mie',
  'min',
  'ming',
  'miu',
  'mo',
  'mou',
  'mu',
  'na',
  'nai',
  'nan',
  'nang',
  'nao',
  'ne',
  'nei',
  'nen',
  'neng',
  'ni',
  'nian',
  'niang',
  'niao',
  'nie',
  'nin',
  'ning',
  'niu',
  'nong',
  'nou',
  'nu',
  'nuan',
  'nue',
  'nun',
  'nuo',
  'nv',
  'pa',
  'pai',
  'pan',
  'pang',
  'pao',
  'pei',
  'pen',
  'peng',
  'pi',
  'pian',
  'piao',
  'pie',
  'pin',
  'ping',
  'po',
  'pou',
  'pu',
  'qi',
  'qia',
  'qian',
  'qiang',
  'qiao',
  'qie',
  'qin',
  'qing',
  'qiong',
  'qiu',
  'qu',
  'quan',
  'que',
  'qun',
  'ran',
  'rang',
  'rao',
  're',
  'ren',
  'reng',
  'ri',
  'rong',
  'rou',
  'ru',
  'rua',
  'ruan',
  'rui',
  'run',
  'ruo',
  'sa',
  'sai',
  'san',
  'sang',
  'sao',
  'se',
  'sen',
  'seng',
  'si',
  'song',
  'sou',
  'su',
  'suan',
  'sui',
  'sun',
  'suo',
  'sha',
  'shai',
  'shan',
  'shang',
  'shao',
  'she',
  'shei',
  'shen',
  'sheng',
  'shi',
  'shou',
  'shu',
  'shua',
  'shuai',
  'shuan',
  'shuang',
  'shui',
  'shun',
  'shuo',
  'ta',
  'tai',
  'tan',
  'tang',
  'tao',
  'te',
  'tei',
  'teng',
  'ti',
  'tian',
  'tiao',
  'tie',
  'ting',
  'tong',
  'tou',
  'tu',
  'tuan',
  'tui',
  'tun',
  'tuo',
  'wa',
  'wai',
  'wan',
  'wang',
  'wei',
  'wen',
  'weng',
  'wo',
  'wu',
  'xi',
  'xia',
  'xian',
  'xiang',
  'xiao',
  'xie',
  'xin',
  'xing',
  'xiong',
  'xiu',
  'xu',
  'xuan',
  'xue',
  'xun',
  'ya',
  'yan',
  'yang',
  'yao',
  'ye',
  'yi',
  'yin',
  'ying',
  'yo',
  'yong',
  'you',
  'yu',
  'yuan',
  'yue',
  'yun',
  'za',
  'zai',
  'zan',
  'zang',
  'zao',
  'ze',
  'zei',
  'zen',
  'zeng',
  'zi',
  'zong',
  'zou',
  'zu',
  'zuan',
  'zui',
  'zun',
  'zuo',
  'zha',
  'zhai',
  'zhan',
  'zhang',
  'zhao',
  'zhe',
  'zhei',
  'zhen',
  'zheng',
  'zhi',
  'zhong',
  'zhou',
  'zhu',
  'zhua',
  'zhuai',
  'zhuan',
  'zhuang',
  'zhui',
  'zhun',
  'zhuo',
];

const INITIALS = new Set([
  'b',
  'p',
  'm',
  'f',
  'd',
  't',
  'n',
  'l',
  'g',
  'k',
  'h',
  'j',
  'q',
  'x',
  'zh',
  'ch',
  'sh',
  'r',
  'z',
  'c',
  's',
  'y',
  'w',
]);

export interface CompiledMapTable {
  id: string;
  mode: MapTable['mode'];
  /** 对单个音节/片段执行映射，返回去重后的全部候选输出；未命中返回 [] */
  mapToken(token: string): string[];
}

function dedupeStrings(arr: string[]): string[] {
  if (arr.length <= 1) return arr;
  return Array.from(new Set(arr));
}

function splitSyllable(raw: string): { sm: string; ym: string } {
  const s = raw.toLowerCase().replace(/ü/g, 'v');
  if (!s) return { sm: '', ym: '' };
  if (s[0] === 'a' || s[0] === 'o' || s[0] === 'e') {
    return { sm: s[0], ym: s };
  }
  if (s.length >= 2 && s[1] === 'h' && (s[0] === 'z' || s[0] === 'c' || s[0] === 's')) {
    return { sm: s.slice(0, 2), ym: s.slice(2) };
  }
  if (INITIALS.has(s[0]!)) {
    return { sm: s[0]!, ym: s.slice(1) };
  }
  return { sm: '', ym: s };
}

/** 编译任意 MapTable（支持音节拆解模式与通用键值/正则替换模式，无键数或长度上限） */
export function compileMapTable(table: MapTable): CompiledMapTable {
  if (table.mode === 'replace') {
    const exact = new Map<string, string[]>();
    const regexes: Array<{ re: RegExp; to: string[] }> = [];

    for (const rule of table.replaceRules ?? []) {
      if (!rule.from || !rule.to || rule.to.length === 0) continue;
      if (rule.isRegex) {
        try {
          regexes.push({ re: new RegExp(rule.from, 'g'), to: rule.to });
        } catch {
          // 忽略非法正则，避免崩溃
        }
      } else {
        const prev = exact.get(rule.from);
        if (prev) {
          for (const t of rule.to) {
            if (!prev.includes(t)) prev.push(t);
          }
        } else {
          exact.set(rule.from, [...rule.to]);
        }
      }
    }

    return {
      id: table.id,
      mode: 'replace',
      mapToken(token: string): string[] {
        const hit = exact.get(token);
        if (hit) return hit;

        if (regexes.length === 0) return [];
        let current = [token];
        let matched = false;

        for (const { re, to } of regexes) {
          const next: string[] = [];
          for (const val of current) {
            re.lastIndex = 0;
            if (re.test(val)) {
              matched = true;
              for (const rep of to) {
                re.lastIndex = 0;
                next.push(val.replace(re, rep));
              }
            } else {
              next.push(val);
            }
          }
          current = dedupeStrings(next);
          if (current.length > 256) current = current.slice(0, 256);
        }

        return matched ? current : [];
      },
    };
  }

  // mode === 'syllable'
  const partToKeys = new Map<string, string[]>();
  let hasAnyFinal = false;

  for (const [rawKey, parts] of Object.entries(table.keyRules ?? {})) {
    const key = rawKey.toLowerCase();
    for (const rawPart of parts) {
      const part = rawPart.trim().toLowerCase().replace(/ü/g, 'v');
      if (!part) continue;
      if (!INITIALS.has(part)) hasAnyFinal = true;
      const list = partToKeys.get(part);
      if (list) {
        if (!list.includes(key)) list.push(key);
      } else {
        partToKeys.set(part, [key]);
      }
    }
  }

  const overrides = new Map<string, string[]>();
  for (const [rawSyl, outputs] of Object.entries(table.overrides ?? {})) {
    const syl = rawSyl.trim().toLowerCase().replace(/ü/g, 'v');
    if (!syl) continue;
    const cleaned = outputs.map((o) => o.trim()).filter(Boolean);
    if (cleaned.length > 0) {
      overrides.set(syl, dedupeStrings(cleaned));
    }
  }

  function mapSingle(syl: string): string[] {
    const normalized = syl.trim().toLowerCase().replace(/ü/g, 'v');
    if (!normalized) return [];

    const tryLookup = (s: string): string[] => {
      const exact = overrides.get(s);
      if (exact) return exact;

      const { sm, ym } = splitSyllable(s);
      const smKeys = sm ? (partToKeys.get(sm) ?? []) : [];
      const ymKeys = ym ? (partToKeys.get(ym) ?? []) : [];

      // 兼容 lilac 纯声母方案（如哲豆音形：只配声母不配韵母）
      if (smKeys.length > 0 && ymKeys.length === 0) {
        if (!hasAnyFinal || !ym) return smKeys;
        return [];
      }
      if (smKeys.length === 0 && ymKeys.length > 0) {
        if (!sm) return ymKeys;
        return [];
      }
      if (smKeys.length === 0 || ymKeys.length === 0) {
        return [];
      }

      const out: string[] = [];
      for (const sk of smKeys) {
        for (const yk of ymKeys) {
          out.push(sk + yk);
        }
      }
      return dedupeStrings(out);
    };

    const direct = tryLookup(normalized);
    if (direct.length > 0) return direct;

    // 兼容 lue/nue 与 lve/nve 双向写法差异
    if (normalized === 'lue') return tryLookup('lve');
    if (normalized === 'lve') return tryLookup('lue');
    if (normalized === 'nue') return tryLookup('nve');
    if (normalized === 'nve') return tryLookup('nue');
    return [];
  }

  return {
    id: table.id,
    mode: 'syllable',
    mapToken(token: string): string[] {
      const direct = mapSingle(token);
      if (direct.length > 0) return direct;
      // 若带声调数字后缀（如 zhong1 / de0），尝试去声调匹配
      const stripped = token.replace(/[0-5]$/, '');
      if (stripped !== token) {
        return mapSingle(stripped);
      }
      return [];
    },
  };
}

/** 展开映射表的完整预览行（用于透明浏览） */
export function previewMapTableEntries(
  table: MapTable,
): Array<{ input: string; outputs: string[]; isOverride?: boolean }> {
  const compiled = compileMapTable(table);
  if (table.mode === 'replace') {
    return (table.replaceRules ?? []).map((r) => ({
      input: r.isRegex ? `/${r.from}/` : r.from,
      outputs: r.to,
    }));
  }

  const seen = new Set<string>();
  const rows: Array<{ input: string; outputs: string[]; isOverride?: boolean }> = [];
  const overrides = table.overrides ?? {};

  for (const syl of STANDARD_SYLLABLES) {
    seen.add(syl);
    const outputs = compiled.mapToken(syl);
    rows.push({
      input: syl,
      outputs,
      isOverride: Object.hasOwn(overrides, syl),
    });
  }

  for (const [syl, outputs] of Object.entries(overrides)) {
    const key = syl.toLowerCase();
    if (!seen.has(key)) {
      rows.push({ input: key, outputs, isOverride: true });
    }
  }

  return rows;
}

/** 零声母标准音节清单 */
export const ZERO_INITIAL_SYLLABLES = [
  'a',
  'ai',
  'an',
  'ang',
  'ao',
  'e',
  'ei',
  'en',
  'eng',
  'er',
  'o',
  'ou',
] as const;

export type ZeroInitialStyle = 'double' | 'prefix-o' | 'prefix-a' | 'first-letter-plus-key';

/**
 * 按当前 keyRules 一键生成零声母覆写表：
 * - double: 小鹤/自然码风格（单字母双写 aa/ee/oo，双字母保持原样，三字母取首字母+韵母键如 ang->ah）
 * - prefix-o: 微软/智能ABC/紫光/搜狗风格（o + 韵母键，如 an->oj）
 * - prefix-a: 特定方案风格（a + 韵母键）
 * - first-letter-plus-key: 拼音加加风格（首字母 + 韵母键，如 ai->as, er->eq）
 */
export function generateZeroInitialOverrides(
  keyRules: Record<string, string[]>,
  style: ZeroInitialStyle,
): Record<string, string[]> {
  const finalToKeys = new Map<string, string[]>();
  for (const [key, parts] of Object.entries(keyRules)) {
    const k = key.toLowerCase();
    for (const raw of parts) {
      const p = raw.trim().toLowerCase().replace(/ü/g, 'v');
      if (!p) continue;
      const list = finalToKeys.get(p) ?? [];
      if (!list.includes(k)) list.push(k);
      finalToKeys.set(p, list);
    }
  }

  const out: Record<string, string[]> = {};
  for (const syl of ZERO_INITIAL_SYLLABLES) {
    const keys = finalToKeys.get(syl) ?? [];
    if (style === 'double') {
      if (syl.length === 1) {
        out[syl] = [`${syl}${syl}`];
      } else if (syl.length === 2) {
        out[syl] = [syl];
      } else if (keys.length > 0) {
        out[syl] = keys.map((k) => `${syl[0]}${k}`);
      } else {
        out[syl] = [syl];
      }
    } else if (style === 'prefix-o' || style === 'prefix-a') {
      const lead = style === 'prefix-o' ? 'o' : 'a';
      if (keys.length > 0) {
        out[syl] = keys.map((k) => `${lead}${k}`);
      } else if (syl.length === 1) {
        out[syl] = [`${lead}${syl}`];
      }
    } else {
      // first-letter-plus-key
      if (syl.length === 1) {
        out[syl] = [`${syl}${syl}`];
      } else if (keys.length > 0) {
        out[syl] = keys.map((k) => `${syl[0]}${k}`);
      } else {
        out[syl] = [syl];
      }
    }
  }
  return out;
}

/**
 * 解析批量粘贴的「全拼 -> 双拼」文本（兼容 Tab / 空格 / `=` 分隔，支持逗号或斜杠写多键容错），
 * 返回可直接写入 MapTable.overrides 的字典。
 */
export function parseSyllableMappingText(text: string): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    const match = /^([a-züv]+)[\t\s=:]+(.+)$/i.exec(line);
    if (!match) continue;
    const syl = match[1]!.trim().toLowerCase().replace(/ü/g, 'v');
    const codes = match[2]!
      .split(/[,/|;\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (!syl || codes.length === 0) continue;
    const existing = result[syl] ?? [];
    for (const c of codes) {
      if (!existing.includes(c)) existing.push(c);
    }
    result[syl] = existing;
  }
  return result;
}
