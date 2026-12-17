# Rime / 中州韵生态格式规范

覆盖跨平台 Rime 引擎家族：Windows [小狼毫（Weasel）](https://github.com/rime/weasel)、macOS [鼠须管（Squirrel）](https://github.com/rime/squirrel)、Linux 中州韵、Android [同文（Trime）](https://github.com/osfans/trime)、iOS [仓输入法（Hamster）](https://github.com/imfuxiao/Hamster)。

## 一眼区分：Rime 家族 5 种注册格式（+ 1 个短语预置）对比

| 格式 ID | 名称 | 扩展名 | 形态 | 编码 / 分隔符 | 排序权重机制 | 导入 / 导出 | 验真等级 | 何时选用 |
|---|---|---|---|---|---|:-:|:-:|-|
| `rime_pinyin` | Rime 拼音词库 | `.dict.yaml` | 文本 | 音节拼音（空格） | 正序词频 / `%` 权重 | ✅ / ✅ | **L3** | Rime 拼音/双拼方案主力挂载词库 |
| `rime_wubi` | Rime 五笔/形码词库 | `.dict.yaml` | 文本 | 形码（无分隔） | 正序词频 / 原序 | ✅ / ✅ | **L3** | Rime 五笔/形码方案挂载词库 |
| `rime_userdb` | Rime 用户词典快照 | `.userdb.txt` | 文本 | 音节拼音（空格） | `c/d/t` 动态衰减 | ✅ / ✅ | **L3** | `rime_dict_manager` 导出/回导个人造词记忆 |
| `rime_table_pinyin` | Rime 二进制表（拼音） | `.table.bin` | 二进制 | 音节拼音 | 正序词频 | ✅ / ❌ | **L3** | 反编译已部署的拼音 `.table.bin` 抢救词条 |
| `rime_table_wubi` | Rime 二进制表（形码） | `.table.bin` | 二进制 | 形码 | 正序词频 | ✅ / ❌ | **L3** | 反编译已部署的形码 `.table.bin` 抢救词条 |
| `custom_text` (`rime_phrase`)* | Rime 自定义短语 | `.txt` | 文本 | 任意触发码 | 正序权重 | ✅ / ✅ | L1 | `custom_phrase.txt` 固定短语（`custom_text` 内置预置） |

> [!NOTE]
> **怎么区分 `.dict.yaml`、`.userdb.txt`、`.table.bin` 和 `custom_phrase.txt`？**
> - **`.dict.yaml`**：静态源词库，有 `--- ...` YAML 元数据头，写好后由 Rime 重新部署编译。
> - **`.userdb.txt`**：通过 `rime_dict_manager -e` 导出的个人动态词典快照，带 `#@/db_type\tuserdb` 头与 `c= d= t=` 统计列，其中 `c<=0` 表示用户删过的墓碑词。
> - **`.table.bin`**：Rime 部署后生成的底层二进制索引文件，可通过浏览器 WASM 反编译抢救词条。
> - **`custom_phrase.txt`**：无 YAML 头的固定短语表（`词\t码\t权重`），在 `dictx` 中作为 [`custom_text`](generic.md) 内置预置提供。

---

## 1. Rime YAML 词库（`rime_pinyin` / `rime_wubi`）

- **源码**：[`src/lib/formats/rime/yaml.ts`](../../src/lib/formats/rime/yaml.ts)
- **测试**：[`tests/formats/rime.test.ts`](../../tests/formats/rime.test.ts)（含真实样本 [`rime_pinyin.dict.yaml`](../../tests/fixtures/rime_pinyin.dict.yaml)）
- **默认物理编码**：UTF-8（无 BOM）/ LF

### 文件样例

```yaml
# Rime dictionary
---
name: luna_pinyin.custom
version: "2026.01"
sort: by_weight
columns:
  - text
  - code
  - weight
...
中国	zhong guo	98000
人工智能	ren gong zhi neng	54000
常用词	chang yong ci	5%
```

### 关键细节与坑点

1. **任意 `columns` 列顺序**：社区词库中既有 `[text, code, weight]`，也有 `[code, text, weight]` 或无编码的 `[text, weight]`（交由方案 prism 查表）。导入器解析 YAML 头部 `columns` 动态映射列位置。
2. **百分比权重（如 `5%`）**：导入时打标 `flags: ['percentWeight']`，避免与绝对整数词频混淆。
3. **元数据继承与词频尺度**：`importDocument` / `exportDocument` 自动继承 `name`、`version`、`sort`；导出可选 `keep` / `scale_100k` / `scale_1m`，解决搜狗百万级词频混入雾凇万级词库导致候选失衡的问题。

---

## 2. Rime 用户词典快照（`rime_userdb`）

- **源码**：[`src/lib/formats/rime/userdb.ts`](../../src/lib/formats/rime/userdb.ts)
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

1. **尾随空格细节**：Rime 官方 `userdb.txt` 的编码列末尾常带一个空格（如 `zhong guo \t中国`），导入自动剔除、导出自动还原以保证 `rime_dict_manager` 兼容。
2. **已删词墓碑（`c <= 0`）**：普通导入默认过滤墓碑词；`importDocument` 归入 `section: 'deleted'`，便于用户恢复误删词或无损回导。
3. **第三方交叉验真（L3）**：`pnpm verify:interop` 已验证 `dictx` 导出的 `.userdb.txt` 可被 `imewlconverter rimedb` 100% 完整读回。

---

## 3. Rime 二进制编译表（`rime_table_pinyin` / `rime_table_wubi`）

- **源码**：[`src/lib/formats/rime/table-bin.ts`](../../src/lib/formats/rime/table-bin.ts)（调用 [`static/assets/rime_table_decompiler.wasm`](../../static/assets/rime_table_decompiler.wasm)）
- **真实样本**：[`rime_table_pinyin.table.bin`](../../tests/fixtures/rime_table_pinyin.table.bin) · [`rime_table_wubi.table.bin`](../../tests/fixtures/rime_table_wubi.table.bin)（已与 `rose` 交叉验证 100% 词集重合）
- **魔数**：`Rime::Table/1.0` / `Rime::Table/2.0` / `Rime::Table/3.0` / `Rime::Table/4.0`
- **为何只读**：`.table.bin` 为 Rime 部署编译产物（含双数组 Trie 与音节索引），规范用法是导出 `.dict.yaml` 后由 Rime 客户端重新部署生成。

---

## 参考资料

- [rime/librime 官方仓库](https://github.com/rime/librime) · [Rime 定制指南 Wiki](https://github.com/rime/home/wiki/CustomizationGuide)
- [iDvel/rime-ice（雾凇拼音开源词库）](https://github.com/iDvel/rime-ice)
- [studyzy/imewlconverter Wiki · Rime](https://github.com/studyzy/imewlconverter/wiki/Rime)
- [nopdan/rose · `format/rime_table`](https://github.com/nopdan/rose/tree/main/format/rime_table)
