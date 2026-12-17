# 微软输入法家族格式规范

覆盖 Windows 10 / 11 内置微软五笔与微软拼音相关的三类二进制格式。

> **高频混淆提醒**：Windows 微软生态中 `.lex` 与 `.dat` 扩展名经常被混用，务必以**文件头魔数**区分：
> - `imscwubi` → 微软五笔系统词典（`mswb_lex`）
> - `mschxudp` → 微软自定义短语（`msudp`，有时文件名也叫 `ChsPinyinUDP.lex`！）
> - `proto` / `0x55 0xAA ...` 固定 60B 槽位 → 微软拼音自学习词汇（`mspy_udl`，`ChsPinyinUDL.dat`）

---

## 1. 微软五笔系统词典（`mswb_lex`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.lex`（常见文件名 `ChsWubiNew.lex` / `ChsWubi.lex`）
- **实现**：[`src/lib/formats/mswb-lex.ts`](../../src/lib/formats/mswb-lex.ts)
- **范式**：`table_code`（1~4 位小写 ASCII 字母形码/定长码）
- **魔数**：ASCII `imscwubi`（`0x00..0x07`）

### 二进制布局

| 偏移 | 长度 | 说明 |
|---|---|---|
| `0x00` | 8B | 魔数 `imscwubi` |
| `0x0C` | 4B | 索引表起始偏移（固定 `0x40`） |
| `0x10` | 4B | 词条区起始偏移（固定 `0xA8`） |
| `0x14` | 4B | 文件总字节数 `fileSize` |
| `0x40..0xA7` | 104B | **26 个 uint32**：首字母 `'a'..'z'` 区块相对 `0xA8` 的**字节偏移量** |
| `0xA8..EOF` | 变长 | 词条序列，按编码升序排列 |

每条词条记录布局：
- `uint16 totalLen`（整条记录字节数，含末尾 2B `0x0000`）
- `uint16 priority`（**倒序优先级：数值越小越靠前**）
- `uint16 codeLen`（1~4）
- `byte[8] codeRaw`（UTF-16LE 编码字符，不足 4 字符补 0）
- `byte[totalLen - 16] word`（UTF-16LE 词面）
- `uint16 0x0000` 结尾终止符

### 已知坑点（曾踩过的历史 Bug）

1. **`0x40..0xA7` 索引表不是词条数**：早期社区部分代码（含旧版 `rose`）误写成首字母累计词条个数，会导致 Windows 微软五笔查表错位。经对照 `wubi-lex` (`lib/wubi/lexFile.aardio`) 确认必须写**相对 `0xA8` 的字节偏移**，且空字母桶沿用后续偏移。
2. **倒序优先级语义**：例如「的」约 `3916`、「中国」约 `10938`、低频垫底约 `60000`。导入时需同时保存 `weightHint` 并将 `65535 - priority` 映射为通用正序 `frequency`；导出提供三种模式：`invertFreq`（对数反演到 `[4000, 60000]`）、`byOrder`（同码顺位递增）、`preserveRaw`（保留原 `.lex` 优先级）。
3. **编码硬限制**：严格仅允许 `1..4` 位 `[a-z]`，导出前由 `preflight.ts` 自动拦截超长或拼音编码。

---

## 2. 微软自定义短语（`msudp`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.dat`（部分导出版本亦用 `.lex`，如 `ChsPinyinUDP.lex`）
- **实现**：[`src/lib/formats/msudp.ts`](../../src/lib/formats/msudp.ts)
- **范式**：`phrase_trigger`（短语触发码 + `1..9` 候选坑位）
- **魔数**：ASCII `mschxudp`（`0x00..0x07`）

### 二进制布局

- `0x10`: `uint32 offsetStart`（相对偏移表起始位置）
- `0x14`: `uint32 entryStart`（词条数据区起始位置）
- `0x18`: `uint32 entryEnd`
- `0x1C`: `uint32 count`（总词条数）
- 每条记录头部含 `uint8 rank`（候选位 `1..9`）与 `uint32 msStamp`（相对 `2000-01-01` 秒数，加 `946684800` 得 Unix 时间戳），随后紧跟以 `\0\0` 结尾的 UTF-16LE `code` 与 `word`。

### 关键细节

- 支持**多行短语**（`\n` / `\r\n`）。
- 同一触发码若有相同 `rank`，微软输入法会互相覆盖；导出默认开启 `autoRank`，先按 `rank` 升序 + `frequency` 降序排序，再顺延分配 `1..9` 坑位。
- 触发码通常为无分隔纯字母（连写拼音如 `zhongguo` 或自定义缩写），导入时对纯汉字+纯字母组合自动打标 `compact_pinyin`，方便转 Rime / `.scel` 时触发智能音节切分。

---

## 3. 微软拼音自学习词汇（`mspy_udl`）

- **状态**：已支持导入；**规划补齐导出**
- **扩展名**：`.dat`（系统路径 `ChsPinyinUDL.dat`）
- **实现**：[`src/lib/formats/mspy-udl.ts`](../../src/lib/formats/mspy-udl.ts)
- **范式**：`user_memory`（音节拼音）

### 二进制布局

- `0x0C`: `uint32 count`
- `0x2400` 起为定长 **60 字节**槽位：
  - `slot[10]`: `wordLen`（1~12 汉字）
  - `slot[12 .. 12 + wordLen * 2]`: UTF-16LE 词面
  - 其后为 `wordLen` 个 `uint16` 拼音下标（查内部 410+ `MSPY_PINYIN_LIST` 音节表）

### 规划与坑点

- **补齐导出参考**：`imewlconverter` 已实现 `Win10MsPinyinSelfStudyExporter`（`src/ImeWlConverter.Formats/Win10MsSelfStudy/`）。
- **音节陷阱**：参照 `imewlconverter` commit `dea5ada`，导出时必须将 `lve`/`nve` 映射为 `lue`/`nue`，否则音节查表失败。
- 词条字数上限为 12 字（单槽 60B 物理上限），超长词条需跳过并在预检中提示。

---

## 参考资料与社区讨论

- 五笔词库助手（`imscwubi` `.lex` 规范最权威实现）：https://github.com/aardio/wubi-lex（`lib/wubi/lexFile.aardio`）
- `imewlconverter` Win10 微软拼音 / 五笔 Wiki：
  - https://github.com/studyzy/imewlconverter/wiki/Win10Ms_Pinyin
  - https://github.com/studyzy/imewlconverter/wiki/Win10Ms_Wubi
- 相关 Issues：
  - `studyzy/imewlconverter#40`（区分自学习词汇与自定义短语）
  - `studyzy/imewlconverter#137`, `#185`, `#440`（微软自定义短语容量、候位与 `.lex` 兼容）
  - `studyzy/imewlconverter#421`（微软拼音自学习词汇导入导出边界）
- `rose` 微软格式参考：`D:\Code\dictionary\rose\format\mswb_lex`、`msudp`
