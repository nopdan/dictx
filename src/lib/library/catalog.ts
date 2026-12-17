import { createEntry, type EntryRow, type MapTable } from '../core/types.ts';
import { getLibraryMapTable, LIBRARY_MAP_TABLES } from './maps.ts';

export type LibraryTableId =
  | 'lib_wubi86'
  | 'lib_wubi98'
  | 'lib_wubi06'
  | 'lib_common_chars'
  | 'lib_common_pinyin_chars'
  | 'lib_charset_8105'
  | 'lib_common_words';

export interface LibraryTableMeta {
  id: LibraryTableId;
  category: 'char-table' | 'wordlist';
  name: string;
  description: string;
  approxRows: string;
}

export const LIBRARY_TABLES: LibraryTableMeta[] = [
  {
    id: 'lib_wubi86',
    category: 'char-table',
    name: '86 五笔单字全码表',
    description: '标准王码 86 版单字四码全码表（20,992 汉字），可直接用于形码/辅助码重编码',
    approxRows: '20,992 行',
  },
  {
    id: 'lib_wubi98',
    category: 'char-table',
    name: '98 五笔单字全码表',
    description: '标准 98 版五笔单字全码表',
    approxRows: '20,992 行',
  },
  {
    id: 'lib_wubi06',
    category: 'char-table',
    name: '新世纪五笔单字全码表',
    description: '王码新世纪（06）五笔单字全码表',
    approxRows: '20,992 行',
  },
  {
    id: 'lib_common_chars',
    category: 'wordlist',
    name: '现代汉语常用单字（含字频排序）',
    description: '按字频降序排列的常用单字表，适合作为出简基座或单字词表',
    approxRows: '3,500+ 行',
  },
  {
    id: 'lib_common_pinyin_chars',
    category: 'char-table',
    name: '常用单字拼音表',
    description: '带全拼与参考词频的常用单字表',
    approxRows: '3,500+ 行',
  },
  {
    id: 'lib_charset_8105',
    category: 'wordlist',
    name: '通用规范汉字表 (8105)',
    description: '国家语委通用规范汉字全集，可直接用作字符集白名单过滤',
    approxRows: '8,105 行',
  },
  {
    id: 'lib_common_words',
    category: 'wordlist',
    name: 'BBC 汉语常用词组',
    description: '现代汉语高频词组，适合搭配单字码表快速生成词库',
    approxRows: '20,000+ 行',
  },
];

// ============================================================================
// IndexedDB 缓存与按需静态资源解析器
// ============================================================================

const DB_NAME = 'dictx-library-cache';
const STORE_NAME = 'files';
const rawTextCache = new Map<string, Promise<string>>();
const parsedRowsCache = new Map<LibraryTableId, EntryRow[]>();

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(key: string): Promise<string | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, val: string): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function fetchStaticText(cacheKey: string, url: string): Promise<string> {
  let p = rawTextCache.get(cacheKey);
  if (!p) {
    p = (async () => {
      const cached = await idbGet(cacheKey);
      if (cached) return cached;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`加载参考数据 ${url} 失败 (HTTP ${res.status})`);
      }
      const text = await res.text();
      await idbSet(cacheKey, text);
      return text;
    })();
    rawTextCache.set(cacheKey, p);
  }
  return p;
}

function resolveAssetUrl(assetPath: string): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return `${base.replace(/\/+$/, '')}/${assetPath.replace(/^\/+/, '')}`;
}

/** 按需加载并解析内置参考数据表为标准 EntryRow[] */
export async function loadLibraryTableRows(id: LibraryTableId): Promise<EntryRow[]> {
  const hit = parsedRowsCache.get(id);
  if (hit) return hit;

  const rows: EntryRow[] = [];

  if (id === 'lib_wubi86' || id === 'lib_wubi98' || id === 'lib_wubi06') {
    const tsv = await fetchStaticText('wubi-cjk:v2026.1', resolveAssetUrl('assets/wubi-cjk.tsv'));
    const colIdx = id === 'lib_wubi86' ? 1 : id === 'lib_wubi98' ? 2 : 3;
    for (const line of tsv.split(/\r?\n/)) {
      if (!line) continue;
      const parts = line.split('\t');
      const word = parts[0]?.trim();
      const code = parts[colIdx]?.trim();
      if (word && code) rows.push(createEntry(word, code));
    }
  } else if (id === 'lib_charset_8105') {
    const text = await fetchStaticText(
      'charset-8105:v2026.1',
      resolveAssetUrl('assets/charset-8105.txt'),
    );
    for (const line of text.split(/\r?\n/)) {
      const ch = line.trim();
      if (ch) rows.push(createEntry(ch, ''));
    }
  } else if (id === 'lib_common_chars') {
    const text = await fetchStaticText(
      'common-chars:v2026.1',
      resolveAssetUrl('assets/common-chars.txt'),
    );
    let rank = 1;
    for (const line of text.split(/\r?\n/)) {
      const w = line.trim();
      if (w) rows.push(createEntry(w, '', Math.max(1, 100000 - rank++ * 10)));
    }
  } else if (id === 'lib_common_words') {
    const text = await fetchStaticText(
      'common-words:v2026.1',
      resolveAssetUrl('assets/common-words.txt'),
    );
    let rank = 1;
    for (const line of text.split(/\r?\n/)) {
      const w = line.trim();
      if (w) rows.push(createEntry(w, '', Math.max(1, 100000 - rank++ * 2)));
    }
  } else if (id === 'lib_common_pinyin_chars') {
    const text = await fetchStaticText(
      'common-pinyin-chars:v2026.1',
      resolveAssetUrl('assets/common-pinyin-chars.txt'),
    );
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';')) continue;
      const parts = trimmed.split('\t');
      const word = parts[0]?.trim();
      const py = parts[1]?.trim() ?? '';
      const freq = parts[2] ? Number(parts[2]) : undefined;
      if (word) {
        rows.push(
          createEntry(word, py, Number.isFinite(freq) ? freq : undefined, {
            cols: py ? { py: [py] } : undefined,
          }),
        );
      }
    }
  }

  parsedRowsCache.set(id, rows);
  return rows;
}

export function cloneLibraryMap(
  libMapId: string,
  newId?: string,
  newName?: string,
): MapTable | null {
  const base = getLibraryMapTable(libMapId);
  if (!base) return null;
  const copy = structuredClone(base);
  copy.id = newId ?? `map_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  if (newName) copy.name = newName;
  copy.updatedAt = Date.now();
  return copy;
}

export { getLibraryMapTable, LIBRARY_MAP_TABLES };
