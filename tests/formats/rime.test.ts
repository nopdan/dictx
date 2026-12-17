import { describe, expect, it } from 'vitest';
import { createEntry } from '../../src/lib/core/index.ts';
import {
  decodeTextAuto,
  detectBestFormat,
  exportFormatDocument,
  importFormatDocument,
  rimePinyinFormat,
  rimeTablePinyinFormat,
  rimeTableWubiFormat,
  rimeUserDbFormat,
  rimeWubiFormat,
} from '../../src/lib/formats/index.ts';
import { fixture, hasRimeWasm, readRimeWasm } from './_helpers.ts';

const encoder = new TextEncoder();

describe('Rime 生态（rime_pinyin / rime_wubi / rime_userdb / rime_table_*）', () => {
  it('rime_pinyin 真实样本与自定义 columns 列序无损透传', async () => {
    const sampleDoc = await importFormatDocument(
      rimePinyinFormat,
      fixture('rime_pinyin.dict.yaml'),
    );
    expect(sampleDoc.entries.length).toBeGreaterThan(0);

    const customColRaw = encoder.encode(
      '---\nname: custom_col\nversion: "1.0"\ncolumns:\n  - code\n  - text\n  - weight\n...\nzhong guo\t中国\t98000\n',
    );
    const parsed = await importFormatDocument(rimePinyinFormat, customColRaw);
    expect(parsed.docMeta.rimeColumns).toEqual(['code', 'text', 'weight']);
    expect(parsed.entries[0]!.word).toBe('中国');
    expect(parsed.entries[0]!.code).toBe('zhong guo');
    expect(parsed.entries[0]!.frequency).toBe(98000);

    const out = decodeTextAuto(await exportFormatDocument(rimePinyinFormat, parsed));
    expect(out).toContain('name: custom_col');
  });

  it('rime_wubi 双向导出与嗅探', async () => {
    const out = await rimeWubiFormat.export!([
      createEntry('中国', { code: 'khlg', frequency: 100 }),
    ]);
    expect(detectBestFormat(out, 'wubi86.dict.yaml')?.formatId).toBe('rime_wubi');
    const back = await rimeWubiFormat.import!(out);
    expect(back.map((e) => `${e.word}:${e.code}:${e.frequency}`)).toEqual(['中国:khlg:100']);
  });

  it('rime_userdb 双向读写与已删墓碑词（c<=0）过滤/保留', async () => {
    const raw = encoder.encode(
      '# Rime user dictionary\n#@/db_type\tuserdb\nzhong guo\t中国\tc=18 d=0.5 t=100\nshan chu\t已删词\tc=-1 d=0.1 t=90\n',
    );
    expect(detectBestFormat(raw, 'luna_pinyin.userdb.txt')?.formatId).toBe('rime_userdb');
    const liveRows = await rimeUserDbFormat.import!(raw);
    expect(liveRows.map((e) => `${e.word}:${e.code}:${e.frequency}`)).toEqual([
      '中国:zhong guo:18',
    ]);

    const doc = await importFormatDocument(rimeUserDbFormat, raw);
    expect(doc.sectionStats.deleted).toBe(1);
    const out = decodeTextAuto(await exportFormatDocument(rimeUserDbFormat, doc));
    expect(out).toContain('#@/db_type\tuserdb');
    expect(out).toContain('zhong guo \t中国\tc=18');
  });

  it('rime_table_pinyin / rime_table_wubi 原生 WASM 反编译真实 .table.bin', async () => {
    if (!hasRimeWasm()) return;
    const wasmBytes = readRimeWasm();

    const pyEntries = await rimeTablePinyinFormat.import!(fixture('rime_table_pinyin.table.bin'), {
      wasmBytes,
    });
    expect(pyEntries.length).toBeGreaterThan(100);

    const wbEntries = await rimeTableWubiFormat.import!(fixture('rime_table_wubi.table.bin'), {
      wasmBytes,
    });
    expect(wbEntries.length).toBeGreaterThan(100);
  });
});
