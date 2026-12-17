import { decompress as fzstdDecompress } from 'fzstd';

const ZSTD_RAW_BLOCK_MAX = 131072; // RFC 8878 max block size = 128 KiB

/** 解压标准单帧或多帧 Zstd 字节流 */
export function zstdDecompress(data: Uint8Array): Uint8Array {
  return fzstdDecompress(data);
}

/**
 * 封装标准 RFC 8878 Zstd 帧（Raw_Block, Block_Type=0, Single_Segment_Flag=1）：
 * 兼容 libzstd / Fcitx5 libime（ZSTD_decompressStream）与 fzstd，零 WASM 依赖。
 */
export function wrapZstdRawFrame(payload: Uint8Array): Uint8Array {
  const blockCount = Math.max(1, Math.ceil(payload.length / ZSTD_RAW_BLOCK_MAX));
  const out = new Uint8Array(9 + blockCount * 3 + payload.length);
  // Magic: 28 B5 2F FD
  out[0] = 0x28;
  out[1] = 0xb5;
  out[2] = 0x2f;
  out[3] = 0xfd;
  // Frame_Header_Descriptor = 0xA0 (FCS_Field_Size=2 -> 4B uint32 LE, Single_Segment_Flag=1)
  out[4] = 0xa0;
  out[5] = payload.length & 0xff;
  out[6] = (payload.length >>> 8) & 0xff;
  out[7] = (payload.length >>> 16) & 0xff;
  out[8] = (payload.length >>> 24) & 0xff;

  let outPos = 9;
  let inPos = 0;
  for (let b = 0; b < blockCount; b++) {
    const remaining = payload.length - inPos;
    const take = Math.min(remaining, ZSTD_RAW_BLOCK_MAX);
    const isLast = b === blockCount - 1 ? 1 : 0;
    const header = (take << 3) | isLast; // Block_Type = 0 (Raw)
    out[outPos++] = header & 0xff;
    out[outPos++] = (header >>> 8) & 0xff;
    out[outPos++] = (header >>> 16) & 0xff;
    if (take > 0) {
      out.set(payload.subarray(inPos, inPos + take), outPos);
      outPos += take;
      inPos += take;
    }
  }
  return out;
}
