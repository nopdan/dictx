# QQ 输入法家族格式规范

覆盖 QQ 拼音 v6+ 细胞词库 `.qcel`、v6 以下旧版压缩词库 `.qpyd`、文本词库 `.txt` 以及 QQ 自定义短语 `.ini`（4 种格式）。

## 一眼区分：QQ 家族 4 种格式对比

| 格式 ID | 名称 | 扩展名 | 形态 | 编码 / 分隔符 | 排序权重机制 | 导入 / 导出 | 验真等级 | 何时选用 |
|---|---|---|---|---|---|:-:|:-:|-|
| `qq_qcel` | QQ 拼音细胞词库 | `.qcel` | 二进制 | 标准 413 音节表（同 `.scel`） | 正序 uint16 词频 | ✅ / ✅ | **L3** | QQ 拼音 v6+ 分类词库双向互转 |
| `qq_qpyd` | QQ 拼音分类词库 | `.qpyd` | 二进制 | zlib 压缩 + 撇号拼音 | 文件行序 | ✅ / ❌ | **L3** | 提取 QQ 拼音 v6 之前旧分类词库 |
| `qq_txt` | QQ 拼音文本 | `.txt` | 文本 | UTF-16LE，`zhong'guo`（无前导撇号） | 正序词频 | ✅ / ✅ | **L3** | QQ 拼音纯文本词库导入导出 |
| `qq_phrase` | QQ 自定义短语 | `.ini` | 文本 | UTF-16LE，无分隔缩写 | **`rank` 候选位** | ✅ / ✅ | **L3** | QQ 拼音「自定义短语」导出/导入 |

> [!IMPORTANT]
> **QQ 与搜狗文本/短语的细微区别**：
> - `qq_txt`：`zhong'guo 中国 100`（**无前导撇号**，UTF-16LE，第三列带词频）
> - `sogou_txt`：`'zhong'guo 中国`（**带前导撇号 `'`**, 无词频列）
> - `qq_phrase`：`slckzh=1,深蓝词库转换`（**等号在前、逗号在后**，UTF-16LE）vs `sogou_phrase`：`slckzh,1=深蓝词库转换`（逗号在前、等号在后）

---

## 1. QQ 拼音细胞词库（`qq_qcel`）

- **源码**：[`src/lib/formats/qq/qcel.ts`](../../src/lib/formats/qq/qcel.ts) + 共享编解码器 [`scel-codec.ts`](../../src/lib/formats/core/codecs/scel-codec.ts)
- **真实样本**：[`tests/fixtures/qq_qcel.qcel`](../../tests/fixtures/qq_qcel.qcel)（`47259` 条，已与 `imewlconverter qcel` 双向 100% 验真）
- **说明**：QQ 拼音 v6 及以上版本与搜狗 `.scel` 共享底层二进制结构（`0xD2 0x6D 0x53 0x01` 头 + 严格 **413 项**止于 `zuo` 的拼音表 + `0x2628` 主词区 + 魔改 MD5），详细字节布局见 [sogou.md](sogou.md)。

---

## 2. QQ 拼音分类词库（`qq_qpyd`）

- **源码**：[`src/lib/formats/qq/qpyd.ts`](../../src/lib/formats/qq/qpyd.ts)
- **真实样本**：[`tests/fixtures/qq_qpyd.qpyd`](../../tests/fixtures/qq_qpyd.qpyd)（`4538` 条，100% 验真）
- **魔数**：`09 A6 1E 7D` 或 `99 09 EB AC`
- **二进制结构**：`0x38` `zipOffset`、`0x3C` `zipSize`、`0x44` `entryCount`；经 `fflate.unzlibSync` 解压后，前 `entryCount * 10` 字节为 10B 索引项，读取 ASCII 撇号拼音与 UTF-16LE 词面。旧版遗留容器，保持只读。

---

## 3. QQ 拼音文本（`qq_txt`）与 QQ 自定义短语（`qq_phrase`）

- **源码**：[`src/lib/formats/qq/txt.ts`](../../src/lib/formats/qq/txt.ts) · [`src/lib/formats/qq/phrase.ts`](../../src/lib/formats/qq/phrase.ts)
- **默认物理编码**：两者均默认 **UTF-16LE / CRLF**；`qq_phrase` 导入自动跳过 `$[...]` 内置符号集行，并正确保留短语内容中的逗号。

```text
# qq_txt（QQ 拼音文本，UTF-16LE）
zhong'guo 中国 98000
shu'ru'fa 输入法 85000

# qq_phrase（QQ 自定义短语 .ini，UTF-16LE）
slckzh=1,深蓝词库转换
rq=1,$(year)-$(month)-$(day)
; 注意：如下以 $[ 开头的内置符号集行导入时会自动跳过
zzbd=$[　、。…]
```

---

## 参考资料与社区讨论

- [studyzy/imewlconverter Wiki · QQ_Pinyin_Win](https://github.com/studyzy/imewlconverter/wiki/QQ_Pinyin_Win)
- [studyzy/imewlconverter commit `429072b`（新增 QQ 自定义短语 `qqdy` 导入导出）](https://github.com/studyzy/imewlconverter/commit/429072b)
- [studyzy/imewlconverter · `QQPinyinQcel/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/QQPinyinQcel) · [`QQPhrase/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/QQPhrase)
- [nopdan/rose · `format/qq_qpyd`](https://github.com/nopdan/rose/tree/main/format/qq_qpyd)
