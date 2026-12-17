# Rime / 中州韵生态格式规范

覆盖跨平台 Rime 引擎家族：Windows [小狼毫（Weasel）](https://github.com/rime/weasel)、macOS [鼠须管（Squirrel）](https://github.com/rime/squirrel)、Linux 中州韵、Android [同文（Trime）](https://github.com/osfans/trime)、iOS [仓输入法（Hamster）](https://github.com/imfuxiao/Hamster)。

## 一眼区分：Rime 家族 6 种格式对比

| 格式 ID | 名称 | 扩展名 | 形态 | 编码 / 分隔符 | 排序权重机制 | 导入 / 导出 | 何时选用 |
|---|---|---|---|---|---|:-:|---|
| `rime_pinyin` | Rime 拼音词库 | `.dict.yaml` | 文本 | 音节拼音（空格） | 正序词频 / `%` 权重 | ✅ / ✅ | Rime 拼音/双拼方案主力挂载词库 |
| `rime_wubi` | Rime 五笔/形码词库 | `.dict.yaml` | 文本 | 4 码形码（无分隔） | 正序词频 / 原序 | ✅ / ✅ | Rime 五笔/形码方案挂载词库 |
| `rime_userdb` | Rime 用户词典快照 | `.userdb.txt` | 文本 | 音节拼音（空格） | `c/d/t` 动态衰减 | ✅ / ✅ | `rime_dict_manager` 导出/回导个人造词记忆 |
| `rime_table_pinyin` | Rime 二进制表（拼音） | `.table.bin` | 二进制 | 音节拼音 | 正序词频 | ✅ / ❌ | 反编译已部署的拼音 `.table.bin` 抢救词条 |
| `rime_table_wubi` | Rime 二进制表（形码） | `.table.bin` | 二进制 | 形码 | 正序词频 | ✅ / ❌ | 反编译已部署的形码 `.table.bin` 抢救词条 |
| `rime_phrase`* | Rime 自定义短语 | `.txt` | 文本 | 任意触发码 | 正序权重 | ✅ / ✅ | `custom_phrase.txt` 固定短语（`custom_text` 内置预置） |

> [!NOTE]
> **怎么区分 `.dict.yaml`、`.userdb.txt`、`.table.bin` 和 `custom_phrase.txt`？**
> - **`.dict.yaml`**：静态源词库，有 `--- ...` YAML 元数据头，写好后由 Rime 重新部署编译。
> - **`.table.bin`**：`.dict.yaml` 编译后的二进制产物（含 Double-Array Trie），强绑定 `prism.bin`，因此**只支持反编译导入**，修改后应导出 `.dict.yaml` 重新部署。
> - **`.userdb.txt`**：用户日常打字积累的动态记忆快照（带 `c=` 次数、`d=` 衰减、`t=` 时间戳与 `c<=0` 已删墓碑）。
> - **`custom_phrase.txt`**：无 YAML 头的纯三列 `词\t码\t权`，由 `table_translator` 独立挂接固定词组/符号。

---

## 1. Rime 文本词库（`rime_pinyin` / `rime_wubi`）

- **源码**：[`src/lib/formats/rime.ts`](../../src/lib/formats/rime.ts)
- **默认物理编码**：UTF-8（无 BOM） / LF

### 文件样例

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
人工智能	ren gong zhi neng	91000
常用词	chang yong ci	5%
```

### 关键细节与坑点

1. **任意 `columns` 列顺序**：社区词库中既有 `[text, code, weight]`，也有 `[code, text, weight]` 或无编码的 `[text, weight]`（交由方案 prism 查表）。导入器会解析 YAML 头部 `columns` 动态映射列位置。
2. **百分比权重（如 `5%`）**：导入时打标 `flags: ['percentWeight']`，避免与绝对整数词频混淆。
3. **元数据继承与词频尺度**：`importDocument` / `exportDocument` 自动继承 `name`、`version`、`sort`；导出可选 `keep` / `scale_100k` / `scale_1m`，解决搜狗百万级词频混入雾凇万级词库导致候选失衡的问题。

---

## 2. Rime 用户词典快照（`rime_userdb`）

- **源码**：[`src/lib/formats/rime-userdb.ts`](../../src/lib/formats/rime-userdb.ts)
- **默认物理编码**：UTF-8 / LF

### 文件样例

```text
# Rime user dictionary
#@/db_name	luna_pinyin
#@/db_type	userdb
#@/rime_version	1.11.2
#@/tick	1024
zhong guo 	中国	c=12 d=0.85 t=1024
cuo wu 	错误词	c=-1 d=0.5 t=1020
```

### 关键细节与坑点

- **编码列尾随空格**：Rime 官方导出习惯在编码列后附加一个空格（`zhong guo \t中国`），解析需兼容，导出按官方格式保持一致。
- **墓碑词条恢复（`c <= 0`）**：用户在 Rime 中按 `Shift+Del` 删除的词会被写成 `c=-1` 或 `c=0`。`dictx` 将其归入 `deleted` 逻辑分区，默认不混入主词库，在左侧词源卡片中点击「已删除」标签即可一键勾选恢复。

---

## 3. Rime 二进制编译表（`rime_table_pinyin` / `rime_table_wubi`）

- **源码**：[`src/lib/formats/rime-table.ts`](../../src/lib/formats/rime-table.ts)
- **WASM 反编译模块**：[`static/assets/rime_table_decompiler.wasm`](../../static/assets/rime_table_decompiler.wasm)
- **魔数**：文件头含 ASCII `Rime::Table/`（如 `Rime::Table/2.0`）
- **说明**：纯浏览器 WebAssembly 内存反编译，不依赖本地安装 Rime 或命令行工具；反编译后自动交由 `rime_pinyin` / `rime_wubi` 解析器还原词条与权重。

---

## 参考资料与社区讨论

- [rime/librime — Rime 输入法引擎官方源码](https://github.com/rime/librime)
- [iDvel/rime-ice — 雾凇拼音（现代 Rime 词库与权重标杆）](https://github.com/iDvel/rime-ice)
- [osfans/trime — 同文输入法（Android Rime）](https://github.com/osfans/trime)
- [imfuxiao/Hamster — 仓输入法（iOS Rime）](https://github.com/imfuxiao/Hamster)
- [studyzy/imewlconverter Wiki · Rime](https://github.com/studyzy/imewlconverter/wiki/Rime)
- [nopdan/rose · format/rime_table（WASM 反编译参考）](https://github.com/nopdan/rose/tree/main/format/rime_table)
