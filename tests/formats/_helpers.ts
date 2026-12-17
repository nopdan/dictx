import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const FIXTURES_DIR = join(__dirname, '..', 'fixtures');
export const STATIC_DIR = join(__dirname, '..', '..', 'static');

export function fixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(join(FIXTURES_DIR, name)));
}

export function hasRimeWasm(): boolean {
  return existsSync(join(STATIC_DIR, 'wasm', 'rime-table-decompile.wasm'));
}

export function readRimeWasm(): Uint8Array {
  return new Uint8Array(readFileSync(join(STATIC_DIR, 'wasm', 'rime-table-decompile.wasm')));
}
