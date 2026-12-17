import { describe, expect, it } from 'vitest';
import { createEntry } from '../../src/lib/core/index.ts';
import { detectBestFormat, doubaoUsrFormat } from '../../src/lib/formats/index.ts';

describe('豆包输入法生态（doubao_usr）', () => {
  it('usr.dat 64B 动态头、413 音节码、移位异或加解密与 lve→lue 往返', async () => {
    const sample = [
      createEntry('人工智能', { code: "ren'gong'zhi'neng", frequency: 520 }),
      createEntry('策略', { code: "ce'lve", frequency: 88 }),
      createEntry('虐待', { code: "nve'dai", frequency: 42 }),
    ];

    const bytes = await doubaoUsrFormat.export!(sample);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(dv.getUint32(0, true)).toBe(12001);
    expect(detectBestFormat(bytes, 'usr.dat')?.formatId).toBe('doubao_usr');

    const back = await doubaoUsrFormat.import!(bytes);
    expect(back.map((e) => `${e.word}:${e.code}:${e.frequency}`).sort()).toEqual([
      "人工智能:ren'gong'zhi'neng:520",
      "策略:ce'lue:88",
      "虐待:nue'dai:42",
    ]);
  });
});
