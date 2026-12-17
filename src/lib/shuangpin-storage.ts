import type { MapTable } from './core/types.ts';

const STORAGE_KEY = 'dictx-custom-shuangpin-v1';

export function loadCustomShuangpinMaps(): MapTable[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is MapTable =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        item.mode === 'syllable',
    );
  } catch {
    return [];
  }
}

export function saveCustomShuangpinMaps(maps: MapTable[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(maps));
  } catch {
    // 忽略隐私模式或配额异常
  }
}

export function cloneMapAsCustom(source: MapTable, customName?: string): MapTable {
  const id = `custom_sp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const keyRules: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(source.keyRules ?? {})) {
    keyRules[k] = [...v];
  }
  const overrides: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(source.overrides ?? {})) {
    overrides[k] = [...v];
  }
  return {
    id,
    name: customName ?? `${source.name}（自定义）`,
    description: source.description ?? '用户自定义双拼方案',
    mode: 'syllable',
    keyRules,
    overrides,
    updatedAt: Date.now(),
  };
}

export function createBlankShuangpinMap(name = '我的双拼方案'): MapTable {
  const id = `custom_sp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const keyRules: Record<string, string[]> = {};
  for (const ch of 'abcdefghijklmnopqrstuvwxyz') {
    if (ch !== 'a' && ch !== 'e' && ch !== 'o' && ch !== 'u' && ch !== 'i' && ch !== 'v') {
      keyRules[ch] = [ch];
    } else {
      keyRules[ch] = ch === 'v' ? ['v'] : [ch];
    }
  }
  return {
    id,
    name,
    description: '从零创建的自定义双拼方案',
    mode: 'syllable',
    keyRules,
    overrides: {},
    updatedAt: Date.now(),
  };
}
