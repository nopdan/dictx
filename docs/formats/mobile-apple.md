# 跨平台与移动端格式规范（Gboard / Apple / 谷歌 / 落格）

覆盖 Android / iOS / macOS 平台最常用的个人字典、系统文本替换以及独立双拼生态格式。

---

## 1. Gboard 个人字典（`gboard`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.zip`（内含 `dictionary.txt`）
- **实现**：[`src/lib/formats/gboard.ts`](../../src/lib/formats/gboard.ts)
- **范式**：`phrase_trigger`（连写拼音 / 触发码 + 文件行序）
- **默认物理编码**：ZIP 内 UTF-8 / LF

### 文件格式

首行固定注释 `# Gboard Dictionary version:1`，正文 Tab 分隔三列：

```text
# Gboard Dictionary version:1
zhongguo	中国	zh-CN
taiwan	臺灣	zh-TW
```

### 关键语义与实现细节

- **逐条语言标签 `locale`**：不同词条可能属于 `zh-CN`、`zh-TW`、`en-US` 或留空（全部语言）。`dictx` 在 `EntryRow.locale` 中逐条保留，导出提供 `preserve`（保留原标签）或 `override`（统一覆写）两种模式。
- **连写拼音自动识别**：对 `zh-*` 语言且编码为纯字母的汉字词条自动打标 `compact_pinyin`，转 Rime / 搜狗 `.scel` 时可一键触发「还原连写拼音切分」（保留原多音字读法，如 `yinhang → yin hang`）。
- **不支持词频**：Gboard 个人字典按文件行序决定顺位，适合高频短语与常用专词；大量整句语言模型词库见下方 `gboardbin`。

---

## 2. Apple 文本替换（`mac_plist`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.plist`（Apple XML Property List 1.0）
- **实现**：[`src/lib/formats/mac-plist.ts`](../../src/lib/formats/mac-plist.ts)
- **范式**：`phrase_trigger`
- **适用平台**：macOS「系统设置 → 键盘 → 文本替换」拖拽导入导出，通过 iCloud 自动同步到 iOS / iPadOS。

### 文件格式

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<array>
  <dict>
    <key>phrase</key>
    <string>中国</string>
    <key>shortcut</key>
    <string>zg</string>
  </dict>
</array>
</plist>
```

### 关键坑点

- **不支持重复 `shortcut`**：macOS/iOS 文本替换中相同的 `shortcut` 会互相覆盖。`dictx` 在 `preflight.ts` 中检测重复触发码，导出默认提供 `keepMaxFreq`（去重保留高频/靠前）、`keepFirst`、`keepAll` 三种策略。
- 支持**多行短语**（XML 内合法保留换行符，注意转义 `& < >`）。

---

## 3. 谷歌拼音文本（`google_txt`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.txt`
- **实现**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **行格式**：`词条\t词频\t空格分隔拼音`（如 `中国\t98000\tzhong guo`）
- **说明**：经典谷歌拼音 PC 版导出格式，在大量公开中文词库语料中仍广泛流通。

---

## 4. 规划中：落格输入法扩展词库（`logcg`）

- **状态**：规划新增（导入 + 导出）
- **扩展名**：`.txt`
- **适用平台**：macOS / iOS 落格输入法（iCloud Drive 导入扩展词库编码表）
- **行格式**：`词语\t带撇号拼音\t权重`（如 `经济核算\tjing'ji'he'suan\t0`）
- **关键语义**：权重为**倒序优先级（数字越小越靠前，`0` 最高）**，与 `mswb_lex` 类似，写入前需将正序 `frequency` 合理反演，不能直接把大词频写进去。

---

## 5. 规划中：Gboard Android 二进制用户词典（`gboardbin`）

- **状态**：规划评估（导入 + 导出）
- **文件名**：`user_dict_3_3`（Android Gboard 本地自学习二进制词典）
- **底层结构**（参考 `imewlconverter` `src/ImeWlConverter.Formats/GboardBinary/`）：
  - 包含 `DA-TRIE\0`、两个 `FixedPhraseTable`（FPT1 / FPT2）、`P-TABLE\0` 与 CRC64 校验。
  - **关键坑点**：FPT2 中同一词常有「变体 + KEY + VAL」多条记录，且变体常排在 KEY 前面，必须取 KEY 条目拼音；另注意 `imewlconverter` commit `4499eaf`：`ve` 需还原为 `ue`。

---

## 参考资料与社区讨论

- `imewlconverter` Gboard / MacPlist Wiki：
  - https://github.com/studyzy/imewlconverter/wiki/MacPlist
  - https://github.com/studyzy/imewlconverter/wiki/GBoard_Binary
  - https://github.com/studyzy/imewlconverter/wiki/Google_Pinyin
- 相关 Issues：
  - `studyzy/imewlconverter#235`（Gboard 语言标签 `zh-CN` / 繁简细节）
  - `imewlconverter` commit `4499eaf`（`gboardbin` 导入把 `ve` 还原为 `ue`）
- 落格输入法官方文档：https://logcg.com/
