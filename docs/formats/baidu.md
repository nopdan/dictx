# 百度输入法家族格式规范

覆盖百度拼音 PC/手机分类词库（`.bdict` / `.bcd`）、加密备份（`.bin`）、手机自定义五笔方案（`.def`）以及百度 PC/手机文本格式。

---

## 1. 百度分类词库 PC（`bdict`）与手机（`bcd`）

- **状态**：已支持导入（含中文/英文/混排三分区）；**`bcd` 规划补齐导出**
- **扩展名**：`.bdict`（PC 端）、`.bcd`（手机端）
- **实现**：[`src/lib/formats/baidu-bdict.ts`](../../src/lib/formats/baidu-bdict.ts)
- **范式**：`slm_pinyin`（声母表 `SM_LIST` + 韵母表 `YM_LIST` 双字节音节索引）
- **魔数**：ASCII `biptbdct`

### 二进制结构要点

- 头部固定区至 `0x350`（含词库名 `0x90`、作者 `0xD0`、示例 `0x110`、描述 `0x150`，均为 UTF-16LE）。
- 词条区区分三种子块，由 `dictx` 完整保留为 `main`（纯中文）、`english`（纯英文）、`mixed`（中英混排）逻辑分区：
  - 常规中文词条采用 `(shengmuIdx: uint8, yunmuIdx: uint8)` 音节对 + UTF-16LE 词面。
  - 声母表 24 项（`c, d, b, f, ...`），韵母表 34 项（`uang, iang, ...`）。

### 规划：`bcd` 导出（解决手机端导入限制）

- 参考 `studyzy/imewlconverter#432` 与 `BaiduBcdExporter.cs`：百度手机端直接导入大体积 `.txt` 词库经常被截断，导出为 `.bcd` 可绕过限制。
- `.bcd` 头部固定 `0x350` 字节，无复杂校验区，仅需写常规词条区即可被手机百度直接识别，纯前端约 200 行即可实现。
- `bdict`（PC 端）因含额外偏移索引与未知校验区，继续保持只读导入。

---

## 2. 百度输入法个人词库加密备份（`baidu_bak`）

- **状态**：已支持导入（只读）
- **扩展名**：`.bin`
- **实现**：[`src/lib/formats/baidu-bak.ts`](../../src/lib/formats/baidu-bak.ts)
- **范式**：`user_memory`

### 解密算法（已验证）

每行密文按自定义 64 字符码表 `qogjOuCRNkfil5p4SQ3LAmxGKZTdesvB6z_YPahMI9t80rJyHW1DEwFbc7nUVX2-` 做变体 Base64 解包（末尾 2B 为余数标记与 `0x00`），随后按 4 字节小端 chunk 与常量 `MASK = 0x2d382324` 异或并循环左移 3 位，解出 UTF-16LE 词条明文。

---

## 3. 百度手机自定义方案（`def`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.def`
- **实现**：[`src/lib/formats/baidu-def.ts`](../../src/lib/formats/baidu-def.ts)
- **范式**：`table_code`（五笔 / 形码方案）

### 二进制结构要点

- 字节 `0x00` 记录实际最大编码长度 `maxCodeLen`；`0x01..0x6C` 含首字母索引表；`0x6D` 起为词条区。
- 每条记录：`uint8 codeLen` + `uint8 wordSize`（含 2B 头部）+ ASCII `code`（支持 `code=rank` 表达同码候位）+ UTF-16LE `word` + 6B 尾部填充。
- **硬限制**：`codeLen <= 255`、`wordBytes + 2 <= 255`、编码首字节须在 `0x60..0x7a` 范围内（`a..z` 及 `` ` ``），记录按编码升序排列。

---

## 4. 百度拼音文本（`baidu_txt`）与百度手机码表（`baidu_shouji`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.txt`
- **实现**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **行格式**：
  - `baidu_txt`：`词条\tz'g'f'` 或 `zhong'guo'\t中国\t词频`（支持导出选项「拼音末尾附带撇号 `'`」对齐百度官方规范）。
  - `baidu_shouji`：百度手机自定义文本码表 `编码 词条` 或 `词条 编码`。

---

## 参考资料与社区讨论

- `imewlconverter` 百度 PC Wiki：https://github.com/studyzy/imewlconverter/wiki/Baidu_PC
- 相关 Issues：
  - `studyzy/imewlconverter#432`（百度手机 `bcd` 导出支持，避免 txt 截断）
  - `imewlconverter` `BaiduBcdExporter.cs`（`src/ImeWlConverter.Formats/BaiduBcd/`）
- `rose` 百度格式参考：`D:\Code\dictionary\rose\format\baidu_def`、`baidu_bdict`、`baidu_bak`
