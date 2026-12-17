# 通用交换与自定义模板格式规范

覆盖面向二次加工、脚本处理与非标准文本词库的 4 种通用格式。

---

## 1. 纯词组（`words`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.txt`
- **实现**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **范式**：`generic`（`codeSpec.kind = 'none'`）
- **行格式**：每行一个词条，不含编码与词频。
- **格式联动特性**：
  - 导入 `words` 并导出到任意需编码格式（Rime / 搜狗 / 微软五笔等）时，`format-link.ts` 会自动识别为「无编码源」并一键建议补全全拼、双拼或五笔 4 码。
  - 当目标导出格式为 `words` 时，重编码页会自动提示「目标格式无需编码」，避免无效配置。

---

## 2. CSV 表格（`csv`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.csv`
- **实现**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **格式**：RFC 4180 兼容逗号分隔（带双引号转义，支持多行短语），标准表头 `word,code,frequency,rank`。
- **用途**：适合导入 Excel / Google Sheets / Python Pandas 做人工批量审校与统计。

---

## 3. JSON 数据（`json`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.json`
- **实现**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **格式**：结构化对象数组 `[{ "word", "code", "frequency", "rank", ... }]`，适合开发者程序化读写及保留多行短语。

---

## 4. 自定义纯文本 / 模板（`custom_text`）

- **状态**：已支持导入 + 导出（含可视化模板构建器 [`CustomFormatBuilder.svelte`](../../src/lib/components/CustomFormatBuilder.svelte)）
- **扩展名**：`.txt`, `.tsv`
- **实现**：[`src/lib/formats/custom-text.ts`](../../src/lib/formats/custom-text.ts)
- **支持两种模式**：
  1. **行模板模式**：自由组合 `{word}`、`{code}`、`{freq}`、`{rank}` 与任意分隔符/常量（如 `{code},{rank}={word}`、`{word}\t{code}\t{freq}`），导入时自动编译为命名捕获正则，导出时逐行插值。
  2. **按列分隔模式**：按 Tab / 空格 / 逗号 / 自定义分隔符拆列，自由指定每列对应字段并支持跳过注释行与头部行数。
- **定位**：用于兜底覆盖任意小众/自研文本码表格式，避免为每个冷门文本变体硬编码新插件。
