# 百度输入法家族格式规范

覆盖百度输入法 PC 端与手机端的 6 种二进制与文本格式。

## 一眼区分：百度家族 6 种格式对比

| 格式 ID | 名称 | 扩展名 | 形态 | 编码机制 | 逻辑分区 / 特性 | 导入 / 导出 | 何时选用 |
|---|---|---|---|---|---|:-:|---|
| `bdict` | 百度分类词库（PC） | `.bdict` | 二进制 | 24 声母 + 34 韵母双字节表 | `main` / `english` / `mixed` | ✅ / ❌ | 解析 PC 端下载的分类词库 |
| `bcd` | 百度分类词库（手机） | `.bcd` | 二进制 | 同 `bdict`（`0x350` 固定头） | `main` / `english` / `mixed` | ✅ / ✅ | 手机端大词库导入（避免 txt 截断） |
| `baidu_bak` | 百度输入法词库备份 | `.bin` | 二进制 | 变体 Base64 + XOR 移位加密 | 用户记忆 | ✅ / ❌ | 提取百度 PC 个人词库加密备份 |
| `def` | 百度手机自定义方案 | `.def` | 二进制 | ASCII 码（含 `=rank`）+ 首字母索引 | 形码/自定义方案 | ✅ / ✅ | 百度手机输入法挂接五笔/自定义方案 |
| `baidu_txt` | 百度拼音文本 | `.txt` | 文本 | 撇号拼音（可选末尾 `'`） | 支持词频 | ✅ / ✅ | 百度 PC/手机文本导入导出 |
| `baidu_shouji` | 百度手机码表 | `.txt` | 文本 | 形码 / 拼音文本 | 纯码表 | ✅ / ✅ | 百度手机自定义文本码表 |

---

## 1. 百度分类词库 PC（`bdict`）与手机（`bcd`）

- **源码**：[`src/lib/formats/baidu-bdict.ts`](../../src/lib/formats/baidu-bdict.ts)
- **魔数**：ASCII `biptbdsw`

### 二进制结构

- `0x00..0x34F`：固定头部（`0x70` / `0x250` 词条数、`0x90` 词库名、`0xD0` 作者、`0x110` 示例、`0x150` 描述，UTF-16LE，FNV-1a 生成词库 ID）。
- `0x350..EOF`：词条区，支持 `main`（纯中文，`(shengmu: uint8, yunmu: uint8)` 音节对 + UTF-16LE 词面）、`english`（纯英文）与 `mixed`（中英混排，ASCII 字符用 `0xFF + asciiByte` 标记）三分区无损保留。

### `bcd` 双向导出实现（解决手机端 txt 截断痛点）

- 已按 [studyzy/imewlconverter#432](https://github.com/studyzy/imewlconverter/issues/432) 与 [`BaiduBcdExporter.cs`](https://github.com/studyzy/imewlconverter/blob/master/src/ImeWlConverter.Formats/BaiduBcd/BaiduBcdExporter.cs) 补齐 `bcd` 完整二进制导出（含 `lve/nve → lue/nue` 与中英混排 ASCII 编码），彻底避免手机百度导入大 `.txt` 被截断的问题。
- PC 端 `bdict` 含额外内部偏移索引与未公开校验区，保持只读解析。

---

## 2. 百度输入法加密备份（`baidu_bak`）

- **源码**：[`src/lib/formats/baidu-bak.ts`](../../src/lib/formats/baidu-bak.ts)
- **解密链**：
  1. 按自定义 64 字符表 `qogjOuCRNkfil5p4SQ3LAmxGKZTdesvB6z_YPahMI9t80rJyHW1DEwFbc7nUVX2-` 做变体 Base64 解码（末尾 2B 为余数标记与 `0x00`）。
  2. 每 4B 小端 `uint32` 与 `MASK = 0x2d382324` 异或后循环左移 3 位，还原 UTF-16LE 明文词条。

---

## 3. 百度手机自定义方案（`def`）

- **源码**：[`src/lib/formats/baidu-def.ts`](../../src/lib/formats/baidu-def.ts)
- **二进制要点**：
  - 字节 `0x00` 写入实际最大编码长度 `maxCodeLen`；`0x01..0x6C` 为首字母偏移索引表；`0x6D` 起为词条区。
  - 每条记录：`uint8 codeLen` + `uint8 wordSize` + ASCII `code`（支持 `code=rank`）+ UTF-16LE `word` + 6B 尾部填充。
  - 硬限制：`codeLen <= 255`、`wordBytes + 2 <= 255`、首字节范围 `0x60..0x7a`（`` ` `` 与 `a..z`），记录须按编码升序排列。

---

## 4. 百度拼音文本（`baidu_txt`）与手机码表（`baidu_shouji`）

- **源码**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)

### 文件样例

```text
# baidu_txt（支持导出勾选「末尾附带撇号 '」对齐百度官方规范）
zhong'guo'	中国	98000
shu'ru'fa'	输入法	85000

# baidu_shouji（百度手机自定义文本码表）
khlg 中国
lwti 输入法
```

---

## 参考资料与社区讨论

- [studyzy/imewlconverter Wiki · Baidu_PC](https://github.com/studyzy/imewlconverter/wiki/Baidu_PC)
- [studyzy/imewlconverter#432（百度手机 `bcd` 导出支持）](https://github.com/studyzy/imewlconverter/issues/432)
- [studyzy/imewlconverter · `BaiduBcdExporter.cs`](https://github.com/studyzy/imewlconverter/blob/master/src/ImeWlConverter.Formats/BaiduBcd/BaiduBcdExporter.cs)
- [nopdan/rose · `format/baidu_bdict`](https://github.com/nopdan/rose/tree/main/format/baidu_bdict) · [`format/baidu_bak`](https://github.com/nopdan/rose/tree/main/format/baidu_bak) · [`format/baidu_def`](https://github.com/nopdan/rose/tree/main/format/baidu_def)
