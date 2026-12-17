export type OpenCCMode = 's2t' | 't2s' | 's2tw' | 'tw2s' | 's2hk';

export const OPENCC_MODES: Array<{ id: OpenCCMode; label: string }> = [
  { id: 's2t', label: '简体 → 繁体' },
  { id: 't2s', label: '繁体 → 简体' },
  { id: 's2tw', label: '简体 → 台湾正体' },
  { id: 'tw2s', label: '台湾正体 → 简体' },
  { id: 's2hk', label: '简体 → 香港繁体' },
];

type ConverterFn = (text: string) => string;
const converterCache = new Map<OpenCCMode, ConverterFn>();

export async function getOpenCCConverter(mode: OpenCCMode): Promise<ConverterFn> {
  const cached = converterCache.get(mode);
  if (cached) return cached;

  const OpenCC = await import('opencc-js');
  const pair: Record<OpenCCMode, { from: 'cn' | 't' | 'tw' | 'hk'; to: 'cn' | 't' | 'tw' | 'hk' }> =
    {
      s2t: { from: 'cn', to: 't' },
      t2s: { from: 't', to: 'cn' },
      s2tw: { from: 'cn', to: 'tw' },
      tw2s: { from: 'tw', to: 'cn' },
      s2hk: { from: 'cn', to: 'hk' },
    };

  const { from, to } = pair[mode];
  const fn = OpenCC.Converter({ from, to });
  converterCache.set(mode, fn);
  return fn;
}
