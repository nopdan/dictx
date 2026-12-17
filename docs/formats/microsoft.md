# 微软输入法家族格式规范

覆盖 Windows 10 / 11 系统内置微软五笔与微软拼音相关的 3 种二进制词库格式。

## 一眼区分：微软家族 3 种二进制格式对比

| 格式 ID | 名称 | 常见文件名 | 文件头魔数 | 编码形态 | 排序 / 权重语义 | 导入 / 导出 | 客户端位置 / 用途 |
|---|---|---|---|---|---|:-:|---|
| `mswb_lex` | 微软五笔词典 | `ChsWubiNew.lex` / `ChsWubi.lex` | `imscwubi` | 1~4 位 `[a-z]` 形码 | **倒序 `priority`**（越小越前） | ✅ / ✅ | 微软五笔系统/用户词库替换与合并 |
| `msudp` | 微软自定义短语 | `UserDefinedPhrase.dat` / `ChsPinyinUDP.lex` | `mschxudp` | 无分隔触发码 / 连写拼音 | **`1..9` 候选坑位 `rank`** | ✅ / ✅ | 微软拼音/五笔「学习与自定义短语 → 导入」 |
| `mspy_udl` | 微软拼音自学习词汇 | `ChsPinyinUDL.dat` | `55 AA 88 81` + `0x2400` 槽位 | 音节拼音（内部索引表） | 内部次数/时间 | ✅ / ✅ | 微软拼音「自学习词汇」备份提取与回写 |

> [!WARNING]
> **切勿只凭 `.lex` / `.dat` 后缀判断微软格式！**
> 微软拼音导出的自定义短语文件在某些 Windows 版本里也会命名为 `ChsPinyinUDP.lex`，但其前 8 字节魔数是 `mschxudp`（属于 `msudp`），而不是微软五笔的 `imscwubi`（`mswb_lex`）。`dictx` 的 `sniff()` 始终以魔数优先判定。

---

## 1. 微软五笔系统词典（`mswb_lex`）

- **源码**：[`src/lib/formats/mswb-lex.ts`](../../src/lib/formats/mswb-lex.ts)
- **魔数**：`0x00..0x07` = ASCII `imscwubi`

### 二进制结构

| 偏移 | 长度 | 字段 | 说明 |
|---|---|---|---|
| `0x00` | 8B | `magic` | ASCII `imscwubi` |
| `0x0C` | 4B | `idxStart` | 固定 `0x40` |
| `0x10` | 4B | `entryStart` | 固定 `0xA8` |
| `0x14` | 4B | `fileSize` | 文件总字节数 |
| `0x40..0xA7` | 104B | `letterOffsets[26]` | **26 个 uint32：首字母 `'a'..'z'` 区块相对 `0xA8` 的字节偏移量** |
| `0xA8..EOF` | 变长 | `entries[]` | 必须按编码升序排列 |

单条词条记录：

```text
[uint16 totalLen] [uint16 priority] [uint16 codeLen (1..4)]
[byte[8] codeUtf16Le] [byte[totalLen - 16] wordUtf16Le] [uint16 0x0000]
```

### 关键坑点

1. **`0x40..0xA7` 是字节偏移量，不是词条数量**：早期社区实现曾误写为各字母词条个数，导致 Windows 查词错位。经核对 [aardio/wubi-lex · `lexFile.aardio`](https://github.com/aardio/wubi-lex/blob/master/lib/wubi/lexFile.aardio)，必须记录每个首字母块相对 `0xA8` 的字节偏移，无词条的字母沿用下一有效偏移。
2. **倒序 `priority`（越小越靠前）**：实测常见值如「的」`3916`、「中国」`10938`、低频垫底 `60000`。导入时保存 `weightHint` 并将 `65535 - priority` 换算为通用正序 `frequency`；导出支持 `invertFreq`（对数反演到 `[4000, 60000]`）、`byOrder`（同码顺位递增）与 `preserveRaw`（无损保留原优先级）。
3. **严格 1~4 位小写字母**：超长编码、大写或空格拼音会被 Windows 拒收或截断，`dictx` 导出前自动由 `preflight.ts` 拦截提示一键转五笔 4 码或双拼 4 码。

---

## 2. 微软自定义短语（`msudp`）

- **源码**：[`src/lib/formats/msudp.ts`](../../src/lib/formats/msudp.ts)
- **魔数**：`0x00..0x07` = ASCII `mschxudp`

### 二进制结构

- `0x10`: `uint32 offsetStart`（相对偏移表起始）
- `0x14`: `uint32 entryStart`（词条数据起始）
- `0x18`: `uint32 entryEnd`
- `0x1C`: `uint32 count`
- 每条词条含 `uint8 rank`（候选位 `1..9`）、`uint32 msStamp`（相对 `2000-01-01` 秒数，加 `946684800` 得 Unix 时间戳），后接 `\0\0` 终止的 UTF-16LE `code` 与 `word`。

### 关键细节与坑点

- **支持多行短语**：`word` 内可包含换行符，导出给单行格式（如 Rime / 多多）前会由 `preflight.ts` 提醒。
- **同码 `rank` 防覆盖**：同编码相同 `rank` 在微软输入法中后者会覆盖前者；导出默认开启 `autoRank`，按 `rank` 升序 + `frequency` 降序排好后顺延分配 `1..9`。
- **连写拼音识别**：导入纯汉字 + 纯字母触发码时自动打标 `compact_pinyin`，转 Rime / `.scel` 时可一键还原音节切分。

---

## 3. 微软拼音自学习词汇（`mspy_udl`）

- **源码**：[`src/lib/formats/mspy-udl.ts`](../../src/lib/formats/mspy-udl.ts)
- **状态**：✅ 已支持双向读写（导入 + 导出）

### 二进制结构

- `0x00..0x0B`：固定头 `55 AA 88 81 02 00 60 00 55 AA 55 AA`
- `0x0C`：`uint32 count`
- `0x2400` 起为固定 **60 字节**槽位（文件总长按 1KB 对齐，单文件上限 20,000 条）：
  - `slot[10]`：`wordLen`（导出限 2~12 字，不含 UTF-16 代理对）
  - `slot[12 .. 12 + wordLen * 2]`：UTF-16LE 词面
  - 紧随其后为 `wordLen` 个 `uint16` 拼音表下标（查 `MSPY_PINYIN_LIST`）

### 导出注意事项

- 对齐 [studyzy/imewlconverter · `Win10MsPinyinSelfStudyExporter.cs`](https://github.com/studyzy/imewlconverter/blob/master/src/ImeWlConverter.Formats/Win10MsSelfStudy/Win10MsPinyinSelfStudyExporter.cs)。
- 音节索引兼容 `lue/nue` 与 `lve/nve` 双向查表（对应 [`commit dea5ada`](https://github.com/studyzy/imewlconverter/commit/dea5ada)），自动过滤单字及 `> 12` 字的词条（单槽 60B 物理上限）。

---

## 参考资料与社区讨论

- [aardio/wubi-lex · `lib/wubi/lexFile.aardio`（`imscwubi` 权威参考实现）](https://github.com/aardio/wubi-lex/blob/master/lib/wubi/lexFile.aardio)
- [nopdan/rose · `format/mswb_lex`](https://github.com/nopdan/rose/tree/main/format/mswb_lex) · [`format/msudp`](https://github.com/nopdan/rose/tree/main/format/msudp) · [`format/mspy_udl`](https://github.com/nopdan/rose/tree/main/format/mspy_udl)
- [studyzy/imewlconverter Wiki · Win10Ms_Pinyin](https://github.com/studyzy/imewlconverter/wiki/Win10Ms_Pinyin) · [Win10Ms_Wubi](https://github.com/studyzy/imewlconverter/wiki/Win10Ms_Wubi)
- 相关 Issues 与提交：
  - [studyzy/imewlconverter#40（区分自学习词汇与自定义短语）](https://github.com/studyzy/imewlconverter/issues/40)
  - [studyzy/imewlconverter#137](https://github.com/studyzy/imewlconverter/issues/137) / [#185](https://github.com/studyzy/imewlconverter/issues/185) / [#440（自定义短语容量、候位与 `.lex` 兼容）](https://github.com/studyzy/imewlconverter/issues/440)
  - [studyzy/imewlconverter#421（微软拼音自学习词汇导入边界）](https://github.com/studyzy/imewlconverter/issues/421)
  - [studyzy/imewlconverter commit `dea5ada`（`lve/nve` → `lue/nue`）](https://github.com/studyzy/imewlconverter/commit/dea5ada)
