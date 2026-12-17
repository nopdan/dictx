import { describe, expect, it } from 'vitest';
import { createEntry } from '../../src/lib/core/index.ts';
import {
  detectBestFormat,
  gboardZipFormat,
  snappyDecompress,
  wetypeLeveldbFormat,
} from '../../src/lib/formats/index.ts';

describe('微信输入法生态（wetype_leveldb + Snappy + LevelDB）', () => {
  it('Snappy literal + back-reference 解压', () => {
    const snappyBuf = new Uint8Array([9, (2 << 2) | 0, 0x61, 0x62, 0x63, ((6 - 4) << 2) | 1, 3]);
    expect(new TextDecoder().decode(snappyDecompress(snappyBuf))).toBe('abcabcabc');
  });

  it('Windows / macOS 双变体 LevelDB ZIP 双向往返与 Gboard ZIP 互斥', async () => {
    const sample = [
      createEntry('微信输入法', { code: "wei'xin'shu'ru'fa", frequency: 200 }),
      createEntry('人工智能', { code: "ren'gong'zhi'neng", frequency: 12000 }),
      createEntry('TypeScript', { code: '', frequency: 350 }),
    ];

    // Windows 变体：验证 freq=1 尾部含 0x01 时先剥 7B 再切 \x01
    const winZip = await wetypeLeveldbFormat.export!(
      [...sample, createEntry('边缘测试', { code: "bian'yuan'ce'shi", frequency: 1 })],
      { wetypeVariant: 'windows' },
    );
    expect(detectBestFormat(winZip, 'backup.zip')?.formatId).toBe('wetype_leveldb');
    expect(gboardZipFormat.sniff!(winZip.subarray(0, 8192), 'backup.zip')).toBe(0);

    const winBack = await wetypeLeveldbFormat.import!(winZip);
    const winMap = new Map(winBack.map((e) => [e.word, e]));
    expect(winMap.get('微信输入法')?.code).toBe("wei'xin'shu'ru'fa");
    expect(winMap.get('微信输入法')?.frequency).toBe(200);
    expect(winMap.get('边缘测试')?.code).toBe("bian'yuan'ce'shi");
    expect(winMap.get('边缘测试')?.frequency).toBe(1);
    expect(winMap.get('TypeScript')?.section).toBe('english');
    expect(winMap.get('TypeScript')?.frequency).toBe(350);

    // macOS 变体：!v2u! 保留 uint32 词频 12000
    const macZip = await wetypeLeveldbFormat.export!(sample, { wetypeVariant: 'macos' });
    expect(detectBestFormat(macZip, 'wetype_mac.zip')?.formatId).toBe('wetype_leveldb');
    const macBack = await wetypeLeveldbFormat.import!(macZip);
    const macMap = new Map(macBack.map((e) => [e.word, e]));
    expect(macMap.get('人工智能')?.frequency).toBe(12000);
    expect(macMap.get('人工智能')?.code).toBe("ren'gong'zhi'neng");
    expect(macMap.get('TypeScript')?.frequency).toBe(350);
  });
});
