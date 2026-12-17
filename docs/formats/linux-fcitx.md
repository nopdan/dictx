# Linux Fcitx4 / Fcitx5 / LibIME 格式规范

覆盖 Linux 主流中文输入法框架 Fcitx5（`libime` 引擎）与经典 Fcitx4 码表格式。

---

## 1. Fcitx5 / LibIME 拼音文本（`libime`）

- **状态**：已支持导入 + 导出（待同步修复 `#436` 对数权重尺度）
- **扩展名**：`.txt`
- **实现**：[`src/lib/formats/libime.ts`](../../src/lib/formats/libime.ts)
- **范式**：`slm_pinyin`（音节拼音、撇号 `'` 分隔）
- **默认物理编码**：**UTF-8 无 BOM** / LF（注意：带 BOM 会污染首条词条词面！）

### 文件格式

空格分隔三列（第三列权重可省略）：

```text
中国 zhong'guo 2.5
绿色 lv'se 1.2
```

### 关键语义与已知坑点

1. **`lue/nue → lve/nve`**：与搜狗相反，LibIME 规范统一使用 `lve` / `nve` 表示 `lüe` / `nüe`。
2. **对数浮点权重陷阱（重要待修，源自 `studyzy/imewlconverter#436`）**：
   - LibIME 第三列不是普通正整数词频，而是**对数尺度的浮点语言模型得分**（直接叠加到解码器得分上，典型范围 `-6.0 ~ +6.0`，低频词可以为负）。
   - 如果直接把 Rime/搜狗的整数词频（如 `98000`）写到第三列，会导致该词条绝对碾压用户自学习词序。
   - **标准换算公式**（参考 `imewlconverter` `LibimeWeight.cs`）：
     - 正整数词频 → LibIME 权重：`weight = clamp(log10(max(freq, 1)) - 1, -6, 6)`（基准词频 `10` 对应 `0.0`，低于 `10` 为负权重）
     - LibIME 权重 → 正整数词频：`freq = round(10^(weight + 1))`
3. **特殊字符转义**：当词面含空白、引号或反斜杠时，`libime` 文本需按 fcitx 规则转义。

---

## 2. Fcitx4 码表二进制（`fcitx4_mb`）

- **状态**：已支持导入（只读）
- **扩展名**：`.mb`
- **实现**：[`src/lib/formats/mb.ts`](../../src/lib/formats/mb.ts)
- **范式**：`table_code`
- **说明**：Fcitx4 已进入维护停更阶段，主流 Linux 桌面已迁移至 Fcitx5，保留只读导入用于旧五笔/形码 `.mb` 数据迁移。

---

## 3. 规划中：Fcitx5 / LibIME 二进制词典（`libimebin`）

- **状态**：规划评估（导入 + 导出）
- **扩展名**：`.dict`
- **痛点**：目前用户导出 `libime` 文本后，还需要在 Linux 终端手动执行 `libime_pinyindict input.txt output.dict` 才能被 Fcitx5 加载。
- **底层结构**（参考 `imewlconverter` `src/ImeWlConverter.Formats/LibIMEPinyin/`）：
  - 基于 `CedarFloatTrie`（双数组 Trie 存储 `pinyin -> (word, float weight)`）+ Zstd 压缩流。
  - **字节级细节**：参考 `imewlconverter` v3.7.0 变更记录，大词库尾部需精确复刻 Boost.Iostreams + `ZSTDCompressor` 的 128B/4096B 缓冲与 flush 行为，否则可能缺失末尾 13B 空帧导致与 `libime_pinyindict` 输出不一致。
  - 浏览器端可通过轻量 Zstd JS/WASM 编解码器实现零命令行直出 `*.dict`。

---

## 参考资料与社区讨论

- Fcitx5 LibIME 官方源码：https://github.com/fcitx/libime（`tools/libime_pinyindict.cpp`、`src/libime/pinyin/pinyindictionary.cpp`）
- `imewlconverter` 相关 Issues & Commits：
  - `studyzy/imewlconverter#436`（libime 权重按对数尺度映射，避免正整数抢占词序）
  - `imewlconverter` v3.6.0 / v3.7.0 Changelog（`libimebin`、`libimetxt` 无 BOM 与转义规则）
- Arch Wiki Fcitx5 词库指南：https://wiki.archlinux.org/title/Fcitx5
