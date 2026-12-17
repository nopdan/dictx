const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
const utf8LooseDecoder = new TextDecoder('utf-8');
const utf16LeDecoder = new TextDecoder('utf-16le');
const utf16BeDecoder = new TextDecoder('utf-16be');
const gb18030Decoder = new TextDecoder('gb18030');
const utf8Encoder = new TextEncoder();

export function encodeUtf8(text: string): Uint8Array {
  return utf8Encoder.encode(text);
}

export function decodeUtf8Strict(bytes: Uint8Array): string | null {
  try {
    return utf8Decoder.decode(bytes);
  } catch {
    return null;
  }
}

export function decodeUtf8Loose(bytes: Uint8Array): string {
  return utf8LooseDecoder.decode(bytes);
}

export function decodeUtf16Le(bytes: Uint8Array): string {
  let end = bytes.length - (bytes.length % 2);
  for (let i = 0; i < end; i += 2) {
    if (bytes[i] === 0 && bytes[i + 1] === 0) {
      end = i;
      break;
    }
  }
  return utf16LeDecoder.decode(bytes.subarray(0, end));
}

export function encodeUtf16Le(text: string): Uint8Array {
  const out = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out[i * 2] = code & 0xff;
    out[i * 2 + 1] = (code >>> 8) & 0xff;
  }
  return out;
}

export function bytesToLatin1(bytes: Uint8Array): string {
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return out;
}

export function latin1ToBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

export function readU16LE(data: Uint8Array, offset: number): number {
  return data[offset]! | (data[offset + 1]! << 8);
}

export function readU32LE(data: Uint8Array, offset: number): number {
  return (
    (data[offset]! |
      (data[offset + 1]! << 8) |
      (data[offset + 2]! << 16) |
      (data[offset + 3]! << 24)) >>>
    0
  );
}

export function readI32LE(data: Uint8Array, offset: number): number {
  return (
    data[offset]! | (data[offset + 1]! << 8) | (data[offset + 2]! << 16) | (data[offset + 3]! << 24)
  );
}

export function readU64LE(data: Uint8Array, offset: number): bigint {
  const lo = BigInt(readU32LE(data, offset));
  const hi = BigInt(readU32LE(data, offset + 4));
  return lo | (hi << 32n);
}

export function writeU16LE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
}

export function writeU32LE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
  buf[offset + 2] = (val >>> 16) & 0xff;
  buf[offset + 3] = (val >>> 24) & 0xff;
}

export function writeU64LE(buf: Uint8Array, offset: number, val: bigint): void {
  writeU32LE(buf, offset, Number(val & 0xffffffffn));
  writeU32LE(buf, offset + 4, Number((val >> 32n) & 0xffffffffn));
}

export function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

export function indexOfBytes(haystack: Uint8Array, needle: Uint8Array, start = 0): number {
  const limit = haystack.length - needle.length;
  outer: for (let i = start; i <= limit; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

/** 快速扫描 ZIP 前部本地文件头名称，无需整包解压即可区分 WeType 与 Gboard 等 ZIP 容器 */
export function scanZipEntryNames(head: Uint8Array): string[] {
  const names: string[] = [];
  let pos = 0;
  while (pos + 30 <= head.length && names.length < 32) {
    if (
      head[pos] === 0x50 &&
      head[pos + 1] === 0x4b &&
      head[pos + 2] === 0x03 &&
      head[pos + 3] === 0x04
    ) {
      const compressedSize = readU32LE(head, pos + 18);
      const nameLen = readU16LE(head, pos + 26);
      const extraLen = readU16LE(head, pos + 28);
      if (pos + 30 + nameLen > head.length) break;
      const name = decodeUtf8Strict(head.subarray(pos + 30, pos + 30 + nameLen));
      if (name) names.push(name);
      const next = pos + 30 + nameLen + extraLen + compressedSize;
      if (next <= pos || next >= head.length) break;
      pos = next;
    } else {
      pos++;
    }
  }
  return names;
}

export function isLevelDbZipEntryName(name: string): boolean {
  const base = name.replaceAll('\\', '/').split('/').pop() ?? '';
  const lower = base.toLowerCase();
  return (
    base === 'CURRENT' ||
    base === 'LOCK' ||
    base.startsWith('MANIFEST-') ||
    lower.endsWith('.ldb') ||
    lower.endsWith('.sst') ||
    lower.endsWith('.log')
  );
}

export interface TextOutputOptions {
  encoding?: 'utf-8' | 'utf-8-bom' | 'utf-16le';
  lineEnding?: '\n' | '\r\n';
}

/** 按指定文本编码与换行符输出字节（所有纯文本导出格式通用） */
export function encodeTextLines(
  lines: string[],
  options?: Record<string, unknown>,
  defaults?: TextOutputOptions,
): Uint8Array {
  const rawLineEnding = options?.lineEnding ?? defaults?.lineEnding;
  const lineEnding = rawLineEnding === '\r\n' ? '\r\n' : '\n';
  const rawEncoding = options?.encoding ?? defaults?.encoding;
  const encoding =
    rawEncoding === 'utf-16le' || rawEncoding === 'utf-8-bom' ? rawEncoding : 'utf-8';
  const text = `${lines.join(lineEnding)}${lineEnding}`;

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

/**
 * 自动探测并解码纯文本词库（支持 UTF-8 BOM / UTF-16LE / UTF-16BE / UTF-8 / GB18030）
 */
export function decodeTextAuto(bytes: Uint8Array): string {
  if (bytes.length >= 2) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return utf16LeDecoder.decode(bytes.subarray(2));
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return utf16BeDecoder.decode(bytes.subarray(2));
    }
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return utf8LooseDecoder.decode(bytes.subarray(3));
  }
  try {
    return utf8Decoder.decode(bytes);
  } catch {
    return gb18030Decoder.decode(bytes);
  }
}

export function startsWithAscii(bytes: Uint8Array, ascii: string): boolean {
  if (bytes.length < ascii.length) return false;
  for (let i = 0; i < ascii.length; i++) {
    if (bytes[i] !== ascii.charCodeAt(i)) return false;
  }
  return true;
}

export function startsWithBytes(bytes: Uint8Array, magic: number[]): boolean {
  if (bytes.length < magic.length) return false;
  for (let i = 0; i < magic.length; i++) {
    if (bytes[i] !== magic[i]) return false;
  }
  return true;
}

/** 检测头部是否包含大量 NUL 字节且非 UTF-16 BOM 文本 */
export function isLikelyBinary(head: Uint8Array): boolean {
  if (head.length < 4) return false;
  if ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff)) {
    return false;
  }
  const len = Math.min(head.length, 512);
  let nulCount = 0;
  for (let i = 0; i < len; i++) {
    if (head[i] === 0) nulCount++;
  }
  return nulCount >= 4;
}

export class BinaryReader {
  private readonly bytes: Uint8Array;
  private readonly view: DataView;
  private offset = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get pos(): number {
    return this.offset;
  }

  get length(): number {
    return this.bytes.byteLength;
  }

  get remaining(): number {
    return Math.max(0, this.bytes.byteLength - this.offset);
  }

  seek(offset: number): void {
    this.offset = Math.max(0, Math.min(offset, this.bytes.byteLength));
  }

  skip(delta: number): void {
    this.seek(this.offset + delta);
  }

  readUint8(): number {
    const val = this.view.getUint8(this.offset);
    this.offset += 1;
    return val;
  }

  readUint16(): number {
    const val = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return val;
  }

  readUint32(): number {
    const val = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return val;
  }

  readBytes(len: number): Uint8Array {
    const end = Math.min(this.offset + len, this.bytes.byteLength);
    const slice = this.bytes.subarray(this.offset, end);
    this.offset = end;
    return slice;
  }

  readUtf16Le(byteLen: number): string {
    return decodeUtf16Le(this.readBytes(byteLen));
  }

  readNullTerminatedUtf16Le(): string {
    const start = this.offset;
    while (this.offset + 2 <= this.bytes.byteLength) {
      if (this.bytes[this.offset] === 0 && this.bytes[this.offset + 1] === 0) {
        const str = utf16LeDecoder.decode(this.bytes.subarray(start, this.offset));
        this.offset += 2;
        return str;
      }
      this.offset += 2;
    }
    return utf16LeDecoder.decode(this.bytes.subarray(start, this.offset));
  }
}

export class BinaryWriter {
  private chunks: Uint8Array[] = [];
  private totalLength = 0;

  get size(): number {
    return this.totalLength;
  }

  writeBytes(bytes: Uint8Array): void {
    this.chunks.push(bytes);
    this.totalLength += bytes.byteLength;
  }

  writeAscii(text: string): void {
    const buf = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
      buf[i] = text.charCodeAt(i) & 0xff;
    }
    this.writeBytes(buf);
  }

  writeZeros(count: number): void {
    if (count > 0) {
      this.writeBytes(new Uint8Array(count));
    }
  }

  writeUint8(value: number): void {
    this.writeBytes(new Uint8Array([value & 0xff]));
  }

  writeUint16(value: number): void {
    const buf = new Uint8Array(2);
    new DataView(buf.buffer).setUint16(0, value & 0xffff, true);
    this.writeBytes(buf);
  }

  writeUint32(value: number): void {
    const buf = new Uint8Array(4);
    new DataView(buf.buffer).setUint32(0, value >>> 0, true);
    this.writeBytes(buf);
  }

  toUint8Array(): Uint8Array {
    const out = new Uint8Array(this.totalLength);
    let offset = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  }
}
