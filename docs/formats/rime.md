# Rime / 中州韵生态格式规范

覆盖跨平台 Rime 引擎家族：Windows 小狼毫（Weasel）、macOS 鼠须管（Squirrel）、Linux 中州韵（ibus-rime / fcitx5-rime）、Android 同文（Trime）、iOS 仓输入法（Hamster）。

---

## 1. Rime 文本词库（`rime_pinyin` / `rime_wubi`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.dict.yaml`
- **实现**：[`src/lib/formats/rime.ts`](../../src/lib/formats/rime.ts)
- **范式**：`rime_pinyin` 为 `slm_pinyin`（音节拼音、空格分隔）；`rime_wubi` 为 `table_code`（定长形码）
- **默认物理编码**：UTF-8（无 BOM） / LF

### 文件结构

YAML 头部（`---` 到 `...`）+ Tab 分隔词条正文：

```yaml
---
name: my_dict
version: "2026.12"
sort: by_weight
use_preset_vocabulary: false
columns:
  - text
  - code
  - weight
...
中国	zhong guo	98000
```

### 关键语义与实现细节

- **任意 `columns` 声明**：不写死 `text / code / weight` 顺序。导入时解析 YAML 中的 `columns` 列表，兼容 `[code, text, weight]`、`[text, weight]`（无码词库交由引擎查表）等常见社区变体。
- **百分比权重（如 `5%`）**：Rime 支持按比例分配权重；导入时保留标记 `flags: ['percentWeight']` 避免被误当普通整数破坏语义。
- **元数据无损继承**：通过 `importDocument` / `exportDocument` 保存并回写 `name`、`version`、`sort` 等文档头信息。
- **词频尺度缩放**：导出提供 `keep`（原样）/ `scale_100k` / `scale_1m` 三档缩放，方便融合搜狗百万级词频与雾凇等万级/十万级词库。

---

## 2. Rime 用户词典快照（`rime_userdb`）

- **状态**：已支持导入 + 导出（双向）
- **扩展名**：`.userdb.txt`, `.txt`
- **实现**：[`src/lib/formats/rime-userdb.ts`](../../src/lib/formats/rime-userdb.ts)
- **范式**：`user_memory`（次数 + 动态衰减 + 时间戳）
- **默认物理编码**：UTF-8 / LF

### 文件结构

头部以 `# Rime user dictionary` 及 `#@/db_name`、`#@/tick` 等元数据行开头，数据行格式为：

```text
zhong guo 	中国	c=12 d=0.85 t=1024
```

### 关键语义与实现细节

- **尾部空格注意**：Rime `userdb.txt` 的编码列末尾常带一个尾随空格（`code \tword\tc=... d=... t=...`），解析时需容错处理。
- **墓碑词条（已删除记录）**：`c <= 0`（尤其是负数如 `c=-1`）代表用户在输入法里按 `Shift+Del` 删除过的词条。`dictx` 将其解析入 `deleted` 逻辑分区，默认不混入主词库，但在来源卡片中提供一键勾选恢复。
- **无损回写**：保留 `c`、`d`、`t` 字段，双向导出可直接交由 `rime_dict_manager -i` 导回。

---

## 3. Rime 二进制编译表（`rime_table_pinyin` / `rime_table_wubi`）

- **状态**：已支持导入（只读，浏览器原生 WASM 反编译）
- **扩展名**：`.table.bin`
- **实现**：[`src/lib/formats/rime-table.ts`](../../src/lib/formats/rime-table.ts)，WASM 模块 [`static/assets/rime_table_decompiler.wasm`](../../static/assets/rime_table_decompiler.wasm)
- **魔数**：ASCII 前缀 `Rime::Table/2.0` 等 Rime Table 格式标识

### 为什么只读

`.table.bin` 是 `librime` 将 `.dict.yaml` 与方案 prism 编译后的 Double-Array Trie 二进制产物，强绑定特定 `prism.bin` 与方案拼写代数。标准工作流是反编译提取词条后导出 `.dict.yaml` 交由 Rime 客户端重新部署编译。

---

## 4. Rime 自定义短语（`custom_text` 预置模板 `rime_phrase`）

- **状态**：已支持导入 + 导出（内置在「自定义纯文本 / 模板」预置中）
- **扩展名**：`.txt`（常命名为 `custom_phrase.txt`）
- **实现**：[`src/lib/formats/custom-text.ts`](../../src/lib/formats/custom-text.ts)
- **行格式**：`词条\t编码\t权重`（纯文本无 YAML 头，权重越大越靠前，由 Rime `table_translator` 挂载）。

---

## 参考资料与社区讨论

- Rime 官方源码与词库格式说明：https://github.com/rime/librime
- 雾凇拼音（现代 Rime 简体词库标杆与权重参考）：https://github.com/iDvel/rime-ice
- 仓输入法（iOS Rime）：https://github.com/imfuxiao/Hamster
- 同文输入法（Android Rime）：https://github.com/osfans/trime
- `imewlconverter` Rime Wiki：https://github.com/studyzy/imewlconverter/wiki/Rime
- `rose` Rime 实现参考：`D:\Code\dictionary\rose\format\rime`
