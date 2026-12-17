# Linux Fcitx4 / Fcitx5 / LibIME 格式规范

覆盖 Linux 主流中文输入法框架 [Fcitx5 / LibIME](https://github.com/fcitx/libime) 与经典 Fcitx4 二进制码表。

## 一眼区分：Fcitx 家族 3 种格式对比

| 格式 ID | 名称 | 扩展名 | 形态 | 编码 / 分隔符 | 排序权重机制 | 导入 / 导出 | 何时选用 |
|---|---|---|---|---|---|:-:|---|
| `libime` | Fcitx5 / LibIME 拼音文本 | `.txt` | 文本 | 撇号拼音（`lve/nve`） | **对数浮点权重**（`-6 ~ +6`） | ✅ / ✅ | 配合 `libime_pinyindict` 编译 Fcitx5 拼音词库 |
| `libimebin` | Fcitx5 / LibIME 二进制词典 | `.dict` | 二进制 | CedarFloatTrie + Zstd | 对数浮点权重 | ✅ / ✅ | 零命令行直出 Fcitx5 可直接加载的 `*.dict` |
| `fcitx4_mb` | Fcitx4 码表二进制 | `.mb` | 二进制 | 形码/五笔 | 文件顺序 | ✅ / ❌ | 抢救旧版 Fcitx4 `.mb` 形码词库迁移至 Rime/Fcitx5 |

---

## 1. Fcitx5 / LibIME 拼音文本（`libime`）

- **源码**：[`src/lib/formats/libime.ts`](../../src/lib/formats/libime.ts)
- **默认物理编码**：**UTF-8（严格无 BOM）** / LF

### 文件样例

```text
中国 zhong'guo 3.99
绿色 lv'se 1.52
```

### 关键坑点

1. **禁止带 UTF-8 BOM**：带 BOM 会污染第一行词条词面（参考 [imewlconverter v3.6.0 Changelog](https://github.com/studyzy/imewlconverter/blob/master/CHANGELOG.md)）。
2. **必须用 `lve/nve`**：与搜狗 `.scel` 相反，LibIME 规范要求写作 `lve` / `nve`（`libime.ts` 已自动转换）。
3. **对数浮点权重换算（✅ 已按 [studyzy/imewlconverter#436](https://github.com/studyzy/imewlconverter/issues/436) 修复）**：
   - LibIME 第三列是叠加到解码器的**对数浮点得分**（典型范围 `-6.0 ~ +6.0`），不是正整数词频。
   - 若直接写入 `98000` 这类正整数，会彻底碾压用户自学习词序。
   - `dictx` 已实现与 [studyzy/imewlconverter · `LibimeWeight.cs`](https://github.com/studyzy/imewlconverter/blob/master/src/ImeWlConverter.Formats/LibIMEPinyin/LibimeWeight.cs) 及 [`commit 23f96c6`](https://github.com/studyzy/imewlconverter/commit/23f96c6) 一致的双向换算（`rankToLibimeWeight` / `libimeWeightToRank`）：
     - 正整数词频 → LibIME 权重：`weight = clamp(log10(max(freq, 1)) - 1, -6, 6)`（基准词频 `10` → `0.0`，低频词为负值）
     - LibIME 权重 → 正整数词频：`freq = round(10^(weight + 1))`
4. **词面空白/引号转义（✅ 已支持）**：含空格、双引号或反斜杠的词面导出时按 fcitx5 文本规范双引号转义，导入与 `sniff()` 同步按 fcitx5 分词器还原。

---

## 2. Fcitx4 码表二进制（`fcitx4_mb`）

- **源码**：[`src/lib/formats/mb.ts`](../../src/lib/formats/mb.ts)
- **与极点 `.mb` 的区分**：同样使用 `.mb` 后缀，但 Fcitx4 头部前两字节特征与结构显著不同于极点固定偏移 `0x1B620` 的大文件布局。Fcitx4 已停止演进，保持只读迁移支持。

---

## 3. Fcitx5 / LibIME 二进制词典（`libimebin` · ✅ 已支持双向读写）

- **源码**：[`src/lib/formats/libime-bin.ts`](../../src/lib/formats/libime-bin.ts)（纯 TypeScript 移植 Cedar `DATrie<float>` + `fzstd` Zstd 解压 + RFC 8878 Zstd Raw-Block 封装，零 WASM 依赖）
- **参考源码**：[studyzy/imewlconverter · `LibIMEPinyin/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/LibIMEPinyin)
- **底层结构**：大端魔数 `0x000fc613` + 版本号（`0x1` 未压缩 / `0x2` Zstd 压缩）+ `CedarFloatTrie`（键为每音节 2B `PinyinInitial/PinyinFinal` 编码 + `'!'` + UTF-8 词面，值为 float32 对数权重）。
- **导入导出特性**：导入同时兼容 `v1` 与 `v2`（含多帧 Zstd）；导出直出 `v2` `.dict` 并复用 `libime` 对数权重换算，免 `libime_pinyindict` 编译即可放入 `~/.local/share/fcitx5/pinyin/dictionaries/` 使用。

---

## 参考资料与社区讨论

- [fcitx/libime — Fcitx5 LibIME 官方源码](https://github.com/fcitx/libime)
- [studyzy/imewlconverter#436（libime 对数权重尺度修复）](https://github.com/studyzy/imewlconverter/issues/436)
- [studyzy/imewlconverter commit `23f96c6`（对数权重映射实现）](https://github.com/studyzy/imewlconverter/commit/23f96c6)
- [studyzy/imewlconverter · `LibimeWeight.cs`](https://github.com/studyzy/imewlconverter/blob/master/src/ImeWlConverter.Formats/LibIMEPinyin/LibimeWeight.cs)
- [nopdan/rose · `format/fcitx4_mb`](https://github.com/nopdan/rose/tree/main/format/fcitx4_mb)
- [Arch Wiki · Fcitx5 中文输入法指南](https://wiki.archlinux.org/title/Fcitx5)
