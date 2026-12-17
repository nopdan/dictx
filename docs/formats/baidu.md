# 百度输入法家族格式规范

覆盖百度输入法 PC 端与手机端的 6 种二进制与文本格式。

## 一眼区分：百度家族 6 种格式对比

| 格式 ID | 名称 | 扩展名 | 形态 | 编码机制 | 逻辑分区 / 特性 | 导入 / 导出 | 验真等级 | 何时选用 |
|---|---|---|---|---|---|:-:|:-:|-|
| `baidu_bdict` | 百度分类词库（PC） | `.bdict` | 二进制 | 24 声母 + 34 韵母双字节表 | `main` / `english` / `mixed` | ✅ / ❌ | **L3** | 解析 PC 端下载的分类词库 |
| `baidu_bcd` | 百度分类词库（手机） | `.bcd` | 二进制 | 同 `baidu_bdict`（`0x350` 固定头） | `main` / `english` / `mixed` | ✅ / ✅ | **L3** | 手机端大词库导入（避免 txt 截断） |
| `baidu_bak` | 百度输入法词库备份 | `.bin` | 二进制 | 变体 Base64 + XOR 移位加密 | 用户记忆 | ✅ / ❌ | **L3** | 提取百度 PC 个人词库加密备份 |
| `baidu_def` | 百度手机自定义方案 | `.def` | 二进制 | ASCII 码（含 `=rank`）+ 首字母索引 | 形码/自定义方案 | ✅ / ✅ | **L3** | 百度手机输入法挂接五笔/自定义方案 |
| `baidu_txt` | 百度拼音文本 | `.txt` | 文本 | UTF-16LE，撇号拼音（可选末尾 `'`） | 支持词频 | ✅ / ✅ | **L3** | 百度 PC/手机文本导入导出 |
| `baidu_table` | 百度手机码表 | `.txt` | 文本 | 编码 `<TAB>` 词条（按码排序） | 纯码表 | ✅ / ✅ | **L3** | 百度手机自定义纯文本码表 |

---

## 1. 百度分类词库 PC（`baidu_bdict`）与手机（`baidu_bcd`）

- **源码**：[`src/lib/formats/baidu/bdict.ts`](../../src/lib/formats/baidu/bdict.ts) · [`src/lib/formats/baidu/bcd.ts`](../../src/lib/formats/baidu/bcd.ts) + 共享编解码器 [`bdict-codec.ts`](../../src/lib/formats/core/codecs/bdict-codec.ts)
- **真实样本**：[`baidu_bdict.bdict`](../../tests/fixtures/baidu_bdict.bdict)（`1314` 条）· [`baidu_bcd.bcd`](../../tests/fixtures/baidu_bcd.bcd)（`10854` 条），均与 `imewlconverter` 100% 一致
- **魔数**：ASCII `biptbdsw`
- **二进制结构**：
  - `0x00..0x34F`：固定头部（`0x70` / `0x250` 词条数、`0x90` 词库名、`0xD0` 作者、`0x110` 示例、`0x150` 描述，UTF-16LE，FNV-1a 生成词库 ID）。
  - 词条区每条记录由词长、24 声母 + 34 韵母双字节音节索引（或中英混排标记 `0xFF`）+ UTF-16LE 词面组成。
  - `baidu_bcd` 已按 [studyzy/imewlconverter#432](https://github.com/studyzy/imewlconverter/issues/432) 与 [`BaiduBcdExporter.cs`](https://github.com/studyzy/imewlconverter/blob/master/src/ImeWlConverter.Formats/BaiduBcd/BaiduBcdExporter.cs) 补齐双向导出，PC 端 `baidu_bdict` 含未公开内部偏移校验区保持只读。

---

## 2. 百度输入法加密备份（`baidu_bak`）

- **源码**：[`src/lib/formats/baidu/bak.ts`](../../src/lib/formats/baidu/bak.ts)
- **真实样本**：[`baidu_bak.bin`](../../tests/fixtures/baidu_bak.bin)
- **解密链**：
  1. 按自定义 64 字符表 `qogjOuCRNkfil5p4SQ3LAmxGKZTdesvB6z_YPahMI9t80rJyHW1DEwFbc7nUVX2-` 做变体 Base64 解码。
  2. 每 4B 小端 `uint32` 与 `MASK = 0x2d382324` 异或后循环左移 3 位，还原 UTF-16LE 明文词条。

---

## 3. 百度手机自定义方案（`baidu_def`）

- **源码**：[`src/lib/formats/baidu/def.ts`](../../src/lib/formats/baidu/def.ts)
- **真实样本**：[`baidu_def.def`](../../tests/fixtures/baidu_def.def)（已与 `rose:def` 双向交叉验真）
- **结构要点**：支持首字母索引表与 `=rank` 内联候选位语法，适合将五笔/自定义形码方案打包导入百度手机输入法。

---

## 4. 百度拼音文本（`baidu_txt`）与手机码表（`baidu_table`）

- **源码**：[`src/lib/formats/baidu/txt.ts`](../../src/lib/formats/baidu/txt.ts) · [`src/lib/formats/baidu/table.ts`](../../src/lib/formats/baidu/table.ts)
- **真实样本**：[`baidu_txt.txt`](../../tests/fixtures/baidu_txt.txt)（原生 **UTF-16LE BOM**）
- **默认物理编码**：`baidu_txt` 默认 **UTF-16LE / CRLF**（与真实百度客户端导出文件及 `imewlconverter bdpy` 对齐）；支持末尾撇号开关（如 `中国\tzhong'guo'\t98000`）。

---

## 参考资料与社区讨论

- [studyzy/imewlconverter#432（百度手机 `.bcd` 二进制导出）](https://github.com/studyzy/imewlconverter/issues/432)
- [studyzy/imewlconverter Wiki · Baidu_Bdict](https://github.com/studyzy/imewlconverter/wiki/Baidu_Bdict)
- [studyzy/imewlconverter · `BaiduBcd/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/BaiduBcd) · [`BaiduPinyin/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/BaiduPinyin)
- [nopdan/rose · `format/baidu_def`](https://github.com/nopdan/rose/tree/main/format/baidu_def) · [`format/baidu_bak`](https://github.com/nopdan/rose/tree/main/format/baidu_bak)
