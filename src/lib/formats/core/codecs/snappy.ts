import { readU16LE, readU32LE } from '../binary.ts';

function readVarint32(data: Uint8Array, state: { pos: number }): number {
  let result = 0;
  let shift = 0;
  while (state.pos < data.length) {
    const b = data[state.pos++]!;
    result |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) return result >>> 0;
    shift += 7;
    if (shift > 35) break;
  }
  throw new Error('Snappy varint 解析越界');
}

/** 纯 TypeScript Snappy 原始块解压（用于 LevelDB SSTable 块读取） */
export function snappyDecompress(data: Uint8Array): Uint8Array {
  if (data.length === 0) return new Uint8Array(0);
  const state = { pos: 0 };
  const targetLen = readVarint32(data, state);
  const output = new Uint8Array(targetLen);
  let outPos = 0;

  while (state.pos < data.length) {
    const tag = data[state.pos++]!;
    const kind = tag & 0x03;
    if (kind === 0) {
      let len = tag >>> 2;
      if (len < 60) {
        len += 1;
      } else {
        const extra = len - 59;
        let v = 0;
        for (let i = 0; i < extra; i++) {
          v |= (data[state.pos++] ?? 0) << (8 * i);
        }
        len = v + 1;
      }
      if (state.pos + len > data.length || outPos + len > targetLen) {
        throw new Error('Snappy literal 长度越界');
      }
      output.set(data.subarray(state.pos, state.pos + len), outPos);
      state.pos += len;
      outPos += len;
    } else {
      let len = 0;
      let offset = 0;
      if (kind === 1) {
        len = ((tag >>> 2) & 0x07) + 4;
        offset = ((tag >>> 5) << 8) | (data[state.pos++] ?? 0);
      } else if (kind === 2) {
        len = (tag >>> 2) + 1;
        offset = readU16LE(data, state.pos);
        state.pos += 2;
      } else {
        len = (tag >>> 2) + 1;
        offset = readU32LE(data, state.pos);
        state.pos += 4;
      }
      if (offset <= 0 || outPos - offset < 0 || outPos + len > targetLen) {
        throw new Error('Snappy 回溯复制越界');
      }
      const start = outPos - offset;
      for (let i = 0; i < len; i++) {
        output[outPos++] = output[start + i]!;
      }
    }
  }

  if (outPos !== targetLen) {
    throw new Error(`Snappy 解压长度不匹配：${outPos} != ${targetLen}`);
  }
  return output;
}
