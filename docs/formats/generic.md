# 通用交换与自定义模板格式规范

覆盖面向二次加工、电子表格审校、程序化读写与非标准文本的 4 种通用格式。

## 一眼区分：4 种通用格式对比

| 格式 ID | 名称 | 扩展名 | 编码列 | 词频 / 候位 | 多行短语 | 导入 / 导出 | 何时选用 |
|---|---|---|:-:|:-:|:-:|:-:|-|
| `words` | 纯词组 | `.txt` | ❌ 无 | ❌ | ❌ | ✅ / ✅ | 只需提取纯净词表，或导入纯词表后交给重编码生成拼音/五笔 |
| `csv` | CSV 表格 | `.csv` | ✅ | ✅ / ✅ | ✅（引号转义） | ✅ / ✅ | 拖进 Excel / WPS / Pandas 批量审校与统计 |
| `json` | JSON 数据 | `.json` | ✅ | ✅ / ✅ | ✅ | ✅ / ✅ | 开发者脚本二次处理、完整保留结构字段 |
| `custom_text` | 自定义纯文本 / 模板 | `.txt`, `.tsv` | 可配 | 可配 | ❌ | ✅ / ✅ | 任意非标准列顺序或自定义行模板（如 `{code},{rank}={word}`） |

---

## 1. 纯词组（`words`）

- **源码**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **样例**：
  ```text
  中国
  人工智能
  输入法
  ```
- **格式联动特性**：
  - 导入 `words` 并选择任意需编码目标（如 Rime / 微软五笔）时，[`format-link.ts`](../../src/lib/core/format-link.ts) 自动识别为无编码源并一键建议补全全拼、双拼或五笔 4 码。
  - 目标导出选择 `words` 时，重编码页自动隐藏无关编码配置。

---

## 2. CSV 表格（`csv`）与 JSON 数据（`json`）

- **源码**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **样例**：
  ```csv
  word,code,frequency,rank
  中国,zhong guo,98000,
  "第一行
  第二行",dh,100,1
  ```
  ```json
  [
    { "word": "中国", "code": "zhong guo", "frequency": 98000 }
  ]
  ```

---

## 3. 自定义纯文本 / 模板（`custom_text`）

- **源码**：[`src/lib/formats/custom-text.ts`](../../src/lib/formats/custom-text.ts)
- **可视化构建器**：[`src/lib/components/CustomFormatBuilder.svelte`](../../src/lib/components/CustomFormatBuilder.svelte)
- **内置常用预置**：`词\t码\t频`、`码\t词`、`码,候位=词`、`词\t码\t频\t候位`、`Rime 自定义短语 (rime_phrase)`、`Gboard TSV`。
- **支持两种模式**：行模板模式（`{word}` / `{code}` / `{freq}` / `{rank}` 编译为命名捕获正则）与按列分隔模式（Tab / 空格 / 逗号 / 自定义分隔符）。

---

## 参考资料

- [RFC 4180 — Common Format and MIME Type for CSV Files](https://datatracker.ietf.org/doc/html/rfc4180)
- [nopdan/rose · `format/custom_text`](https://github.com/nopdan/rose/tree/main/format/custom_text)
