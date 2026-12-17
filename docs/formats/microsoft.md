# 微软输入法家族格式规范

覆盖 Windows 10 / 11 系统内置微软五笔与微软拼音相关的 3 种二进制词库格式。

## 一眼区分：微软家族 3 种二进制格式对比

| 格式 ID | 名称 | 常见文件名 | 文件头魔数 | 编码形态 | 排序 / 权重语义 | 导入 / 导出 | 验真等级 | 客户端位置 / 用途 |
|---|---|---|---|---|---|:-:|:-:|-|
| `ms_wubi_lex` | 微软五笔词典 | `ChsWubiNew.lex` / `ChsWubi.lex` | `imscwubi` | 1~4 位 `[a-z]` 形码 | **倒序 `priority`**（越小越前） | ✅ / ✅ | **L3** | 微软五笔系统/用户词库替换与合并 |
| `ms_udp` | 微软自定义短语 | `UserDefinedPhrase.dat` / `ChsPinyinUDP.lex` | `mschxudp` | 无分隔触发码 / 连写拼音 | **`1..9` 候选坑位 `rank`** | ✅ / ✅ | **L3** | 微软拼音/五笔「学习与自定义短语 → 导入」 |
| `ms_pinyin_udl` | 微软拼音自学习词汇 | `ChsPinyinUDL.dat` | `55 AA 88 81` + `0x2400` 槽位 | 音节拼音（内部索引表） | 内部次数/时间 | ✅ / ✅ | **L3** | 微软拼音「自学习词汇」备份提取与回写 |

> [!WARNING]
> **切勿只凭 `.lex` / `.dat` 后缀判断微软格式！**
> 微软拼音导出的自定义短语文件在某些 Windows 版本里也会命名为 `ChsPinyinUDP.lex`，但其前 8 字节魔数是 `mschxudp`（属于 `ms_udp`），而不是微软五笔的 `imscwubi`（`ms_wubi_lex`）。`dictx` 的 `sniff()` 始终以魔数优先判定。

---

## 1. 微软五笔系统词典（`ms_wubi_lex`）

- **源码**：[`src/lib/formats/microsoft/wubi-lex.ts`](../../src/lib/formats/microsoft/wubi-lex.ts)
- **测试**：[`tests/formats/microsoft.test.ts`](../../tests/formats/microsoft.test.ts)（含真实样本 [`ms_wubi_lex.lex`](../../tests/fixtures/ms_wubi_lex.lex)）
- **魔数**：`0x00..0x07` = ASCII `imscwubi`

### 二进制结构

| 偏移 | 长度 | 字段 | 说明 |
|---|---|---|---|
| `0x00` | 8B | `magic` | ASCII `imscwubi` |
| `0x0C` | 4B | `idxStart` | 固定 `0x40` |
| `0x10` | 4B | `entryStart` | 固定 `0xA8` |
| `0x14` | 4B | `totalSize` | 文件总字节数 |
| `0x1C` | 4B | `timestamp` | Unix 秒级时间戳 |
| `0x40..0xA7` | 104B | `alphaIndex[26]` | 26 个首字母（`a..z`）的相对 `entryStart` 字节偏移表 |
| `0xA8..EOF` | 变长 | `entries[]` | 逐条词条（`uint16 length`, `uint16 priority`, `uint16 codeLen`, UTF-16LE `code`, UTF-16LE `word` + `\0\0`） |

### 关键坑点

1. **26 字母索引表必须严格排序**：导出时必须按首字母及编码字典序排序后再回填 `0x40..0xA7` 偏移表，否则 Windows 微软五笔加载会找不到词。
2. **倒序 `priority`（越小越前）**：常见值如「的」`3916`、「中国」`10938`、低频垫底 `60000`。导入时保存 `weightHint` 并将 `65535 - priority` 换算为通用正序 `frequency`；导出支持 `invertFreq`（对数反演到 `[4000, 60000]`）、`byOrder`（同码顺位递增）与 `preserveRaw`（无损保留原优先级）。
3. **严格 1~4 位小写字母**：超长编码、大写或空格拼音会被 Windows 拒收或截断，`dictx` 导出前自动由 [`preflight.ts`](../../src/lib/core/preflight.ts) 拦截并提示一键转五笔 4 码或双拼 4 码。

---

## 2. 微软自定义短语（`ms_udp`）

- **源码**：[`src/lib/formats/microsoft/udp.ts`](../../src/lib/formats/microsoft/udp.ts)
- **真实样本**：[`ms_udp.dat`](../../tests/fixtures/ms_udp.dat) · [`ms_udp_lex.lex`](../../tests/fixtures/ms_udp_lex.lex)
- **魔数**：`0x00..0x07` = ASCII `mschxudp`

### 二进制结构

- `0x10`: `uint32 offsetStart`（相对偏移表起始）
- `0x14`: `uint32 entryStart`（词条数据起始）
- `0x18`: `uint32 entryEnd`
- `0x1C`: `uint32 count`
- 每条词条含 `uint8 rank`（候选位 `1..9`）、`uint32 msStamp`（相对 `2000-01-01` 秒数，加 `946684800` 得 Unix 时间戳），后接 `\0\0` 终止的 UTF-16LE `code` 与 `word`。

### 关键细节

- 候选坑位限制为 `1..9`（导出自动钳制）。
- 支持多行短语与标点符号，不依赖词频，适合全拼/双拼/五笔通用的快捷短语。

---

## 3. 微软拼音自学习词汇（`ms_pinyin_udl`）

- **源码**：[`src/lib/formats/microsoft/pinyin-udl.ts`](../../src/lib/formats/microsoft/pinyin-udl.ts)
- **真实样本**：[`ms_pinyin_udl.dat`](../../tests/fixtures/ms_pinyin_udl.dat)（`dictx=66 vs imewlconverter=66`，双向 100% 验真）
- **结构要点**：前 `0x2400` 字节为固定文件头（魔数 `55 AA 88 81` + `0x18` 条目计数 + 头部元数据），自 `0x2400` 起为定长 `60` 字节槽位（单条最多 12 字，UTF-16LE 词面 + 2B 整数音节下标，对应 413 项标准音节表）。
- **纯索引音节双向兼容**：文件本身只存整数下标，不含 `lve`/`lue` 明文字符；导入统一解码为标准 `lue/nue`（与 `imewlconverter` 一致），导出时双向接受 `lve/nve` 与 `lue/nue`（对齐 [`commit dea5ada`](https://github.com/studyzy/imewlconverter/commit/dea5ada)），防止「策略」「虐待」等词条被丢弃。

---

## 参考资料与社区讨论

- [aardio/wubi-lex（微软五笔词库助手，含 `.lex` 逆向与倒序 priority 参考）](https://github.com/aardio/wubi-lex)
- [studyzy/imewlconverter Wiki · Win10MsPinyin](https://github.com/studyzy/imewlconverter/wiki/Win10MsPinyin)
- [studyzy/imewlconverter · `Win10Ms/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/Win10Ms) · [`Win10MsSelfStudy/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/Win10MsSelfStudy)
- [studyzy/imewlconverter commit `dea5ada`（微软自学习词汇音节规范修复）](https://github.com/studyzy/imewlconverter/commit/dea5ada)
- [nopdan/rose · `format/mswb_lex`](https://github.com/nopdan/rose/tree/main/format/mswb_lex)
