# QQ 输入法家族格式规范

覆盖 QQ 拼音 v6+ 细胞词库 `.qcel`、v6 以下旧版压缩词库 `.qpyd`、文本词库 `.txt` 以及 QQ 自定义短语 `.ini`（`qqdy`）。

## 一眼区分：QQ 家族 4 种格式对比

| 格式 ID | 名称 | 扩展名 | 形态 | 编码 / 分隔符 | 排序权重机制 | 导入 / 导出 | 何时选用 |
|---|---|---|---|---|---|:-:|---|
| `qcel` | QQ 拼音细胞词库 | `.qcel` | 二进制 | 413 音节表（同 `.scel`） | 正序 uint16 词频 | ✅ / ✅ | QQ 拼音 v6+ 分类词库双向互转 |
| `qpyd` | QQ 拼音分类词库 | `.qpyd` | 二进制 | zlib 压缩 + 撇号拼音 | 文件行序 | ✅ / ❌ | 提取 QQ 拼音 v6 之前旧分类词库 |
| `qq_txt` | QQ 拼音文本 | `.txt` | 文本 | `zhong'guo`（无前导撇号） | 正序词频 | ✅ / ✅ | QQ 拼音纯文本词库导入导出 |
| `qqdy` | QQ 自定义短语 | `.ini` | 文本 | 无分隔缩写 | **`rank` 候选位** | ✅ / ✅ | QQ 拼音「自定义短语」导出/导入 |

> [!IMPORTANT]
> **QQ 拼音文本与搜狗拼音文本的细微区别**：
> - `qq_txt`：`zhong'guo 中国 100`（**无前导撇号**，第三列可带词频）
> - `sogou_txt`：`'zhong'guo 中国`（**带前导撇号 `'`**, 无词频列）
> - `qqdy`（QQ 短语）：`slckzh=1,深蓝词库转换`（**等号在前、逗号在后**，UTF-16LE）vs 搜狗 `user_phrase`：`slckzh,1=深蓝词库转换`（逗号在前、等号在后）

---

## 1. QQ 拼音细胞词库（`qcel`）

- **源码**：[`src/lib/formats/scel.ts`](../../src/lib/formats/scel.ts)
- **说明**：QQ 拼音 v6 及以上版本由搜狗团队接手维护，`.qcel` 与 `.scel` 共享完全一致的底层二进制结构（含主区/短语区/黑名单三分区、`lue/nue` 音节规范与魔改 MD5），详细字节布局见 [sogou.md](sogou.md)。

---

## 2. QQ 拼音分类词库（`qpyd`）

- **源码**：[`src/lib/formats/qq-qpyd.ts`](../../src/lib/formats/qq-qpyd.ts)
- **魔数**：`09 A6 1E 7D` 或 `99 09 EB AC`

### 二进制结构

- `0x38`: `uint32 zipOffset`（zlib 压缩区偏移）
- `0x3C`: `uint32 zipSize`
- `0x44`: `uint32 entryCount`
- 经 `fflate.unzlibSync` 解压后，前 `entryCount * 10` 字节为 10B 索引项（`uint8 codeLen` + `uint8 wordByteLen` + 4B 保留 + `uint32 offset`），按 `offset` 读取 ASCII 撇号拼音与 UTF-16LE 词面。
- **为何只读**：属于历史遗留容器，新版 QQ 拼音统一使用 `.qcel`。

---

## 3. QQ 拼音文本（`qq_txt`）与 QQ 自定义短语（`qqdy`）

- **`qq_txt` 源码**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **`qqdy` 源码**：[`src/lib/formats/extra-text.ts`](../../src/lib/formats/extra-text.ts)（默认 UTF-16LE / CRLF，自动跳过 `$[...]` 内置符号集行，正确保留短语内容中的逗号）

### 文件样例

```text
# qq_txt（QQ 拼音文本）
zhong'guo 中国 98000
shu'ru'fa 输入法 85000

# qqdy（QQ 自定义短语 .ini，UTF-16LE）
slckzh=1,深蓝词库转换
rq=1,$(year)-$(month)-$(day)
; 注意：如下以 $[ 开头的内置符号集行导入时会自动跳过
zzbd=$[　、。…]
```

---

## 参考资料与社区讨论

- [studyzy/imewlconverter Wiki · QQ_Pinyin_Win](https://github.com/studyzy/imewlconverter/wiki/QQ_Pinyin_Win)
- [studyzy/imewlconverter commit `429072b`（新增 QQ 自定义短语 `qqdy` 导入导出）](https://github.com/studyzy/imewlconverter/commit/429072b)
- [studyzy/imewlconverter · `QQPhraseImporter.cs`](https://github.com/studyzy/imewlconverter/blob/master/src/ImeWlConverter.Formats/QQPhrase/QQPhraseImporter.cs)
- [nopdan/rose · `format/qq_qpyd`](https://github.com/nopdan/rose/tree/main/format/qq_qpyd)
