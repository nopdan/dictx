import type { DictEntry } from '../../core/types.ts';
import { startsWithAscii } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';
import { rimePinyinFormat, rimeWubiFormat } from './yaml.ts';

interface RimeWasmExports {
  memory: WebAssembly.Memory;
  __wasm_call_ctors?: () => void;
  malloc: (size: number) => number;
  free: (ptr: number) => void;
  decompile: (inPtr: number, inLen: number, outSizePtr: number) => number;
  decompile_free: (outPtr: number) => void;
}

let cachedWasmModule: Promise<WebAssembly.Module> | null = null;

function resolveAssetUrl(assetPath: string): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return `${base.replace(/\/+$/, '')}/${assetPath.replace(/^\/+/, '')}`;
}

async function loadWasmModule(overrideBytes?: Uint8Array): Promise<WebAssembly.Module> {
  if (overrideBytes) {
    return WebAssembly.compile(new Uint8Array(overrideBytes));
  }
  if (!cachedWasmModule) {
    cachedWasmModule = (async () => {
      const res = await fetch(resolveAssetUrl('assets/rime_table_decompiler.wasm'));
      if (!res.ok) {
        throw new Error(`加载 Rime 反编译模块失败 (HTTP ${res.status})`);
      }
      const buf = await res.arrayBuffer();
      return WebAssembly.compile(buf);
    })();
  }
  return cachedWasmModule;
}

export async function decompileRimeTable(
  inputData: Uint8Array,
  wasmBytes?: Uint8Array,
): Promise<Uint8Array> {
  const mod = await loadWasmModule(wasmBytes);

  const imports: WebAssembly.Imports = {
    env: {
      emscripten_notify_memory_growth: () => {},
    },
    wasi_snapshot_preview1: {
      fd_close: () => 0,
      fd_write: () => 0,
      fd_read: () => 0,
      fd_seek: () => 0,
      environ_sizes_get: () => 0,
      environ_get: () => 0,
      proc_exit: () => {},
    },
  };

  const instance = await WebAssembly.instantiate(mod, imports);
  const exp = instance.exports as unknown as RimeWasmExports;

  exp.__wasm_call_ctors?.();

  const inPtr = exp.malloc(inputData.byteLength);
  const outSizePtr = exp.malloc(4);

  try {
    new Uint8Array(exp.memory.buffer, inPtr, inputData.byteLength).set(inputData);
    new DataView(exp.memory.buffer).setUint32(outSizePtr, 0, true);

    const outPtr = exp.decompile(inPtr, inputData.byteLength, outSizePtr);
    if (outPtr === 0) {
      throw new Error('Rime table.bin 反编译失败（文件可能损坏或版本不兼容）');
    }

    try {
      const outSize = new DataView(exp.memory.buffer).getUint32(outSizePtr, true);
      return new Uint8Array(exp.memory.buffer.slice(outPtr, outPtr + outSize));
    } finally {
      exp.decompile_free(outPtr);
    }
  } finally {
    exp.free(inPtr);
    exp.free(outSizePtr);
  }
}

async function importRimeTable(
  data: Uint8Array,
  isPinyin: boolean,
  options?: Record<string, unknown>,
): Promise<DictEntry[]> {
  const wasmBytes = options?.wasmBytes instanceof Uint8Array ? options.wasmBytes : undefined;
  const yamlBytes = await decompileRimeTable(data, wasmBytes);
  return isPinyin ? rimePinyinFormat.import!(yamlBytes) : rimeWubiFormat.import!(yamlBytes);
}

function sniffRimeTable(head: Uint8Array, filename: string): number {
  const lower = filename.toLowerCase();
  if (startsWithAscii(head, 'Rime::Table/')) {
    return 0.99;
  }
  return lower.endsWith('.table.bin') ? 0.92 : 0;
}

export const rimeTablePinyinFormat: FormatPlugin = {
  meta: {
    id: 'rime_table_pinyin',
    name: 'Rime 二进制表（拼音）',
    ecosystem: 'rime',
    category: 'pinyin',
    extensions: ['.table.bin'],
    isBinary: true,
    canImport: true,
    canExport: false,
    verificationTier: 'L3',
    description: 'Rime 编译后的拼音二进制词表 (.table.bin，浏览器原生 WASM 反编译)',
    spec: {
      paradigm: 'slm_pinyin',
      codeSpec: { kind: 'syllable_pinyin', required: true, separator: ' ', umlaut: 'u' },
      orderSpec: {
        mechanism: 'freq_desc',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main'], exportable: [] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
        exportLimitationReason:
          'Rime 编译态 Double-Array Trie 二进制产物，请导出 .dict.yaml 交由 Rime 重新部署',
      },
    },
  },
  sniff(head, filename) {
    const base = sniffRimeTable(head, filename);
    if (base === 0) return 0;
    const lower = filename.toLowerCase();
    return lower.includes('wubi') || lower.includes('wb') ? base * 0.7 : base;
  },
  import(data, options) {
    return importRimeTable(data, true, options);
  },
};

export const rimeTableWubiFormat: FormatPlugin = {
  meta: {
    id: 'rime_table_wubi',
    name: 'Rime 二进制表（五笔/形码）',
    ecosystem: 'rime',
    category: 'wubi',
    extensions: ['.table.bin'],
    isBinary: true,
    canImport: true,
    canExport: false,
    verificationTier: 'L3',
    description: 'Rime 编译后的五笔/形码二进制词表 (.table.bin，浏览器原生 WASM 反编译)',
    spec: {
      paradigm: 'table_code',
      codeSpec: { kind: 'shape_code', required: true, separator: '', umlaut: 'any' },
      orderSpec: {
        mechanism: 'freq_desc',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main'], exportable: [] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
        exportLimitationReason:
          'Rime 编译态 .table.bin 产物，请导出「Rime 五笔/形码 (.dict.yaml)」',
      },
    },
  },
  sniff(head, filename) {
    const base = sniffRimeTable(head, filename);
    if (base === 0) return 0;
    const lower = filename.toLowerCase();
    return lower.includes('wubi') || lower.includes('wb') ? base : base * 0.7;
  },
  import(data, options) {
    return importRimeTable(data, false, options);
  },
};
