# 跨平台与移动端格式规范（Gboard / Apple / 谷歌 / 落格）

覆盖 Android / iOS / macOS 生态中最常见的个人字典、系统文本替换与双拼扩展词库。

## 一眼区分：跨平台 / 移动端 5 种格式对比

| 格式 ID | 名称 | 扩展名 | 形态 | 编码 / 分隔符 | 排序权重机制 | 导入 / 导出 | 何时选用 |
|---|---|---|---|---|---|:-:|---|
| `gboard` | Gboard 个人字典 | `.zip` | ZIP+TSV | 连写拼音 / 触发码（无分隔） | 文件行序（无词频） | ✅ / ✅ | Gboard 设置里官方「导入/导出个人字典」 |
| `gboardbin` | Gboard 二进制用户词典 | `user_dict_3_3` | 二进制 | DA-TRIE + FPT1/2 音节 | 正序词频 | ✅ / ❌ | Android/iOS 提取 Gboard 真实自学习语言模型 |
| `mac_plist` | Apple 文本替换 | `.plist` | XML | 短语触发码（唯一键） | 文件行序（同码会覆盖） | ✅ / ✅ | macOS / iOS 系统「文本替换」通过 iCloud 同步 |
| `google_txt` | 谷歌拼音文本 | `.txt` | 文本 | 空格分隔拼音 | 正序词频 | ✅ / ✅ | 经典谷歌拼音词库与大量公开语料互转 |
| `logcg` | 落格输入法扩展词库 | `.txt` | 文本 | 撇号分隔拼音 | **倒序权重**（`0` 最高） | ✅ / ✅ | macOS / iOS 落格输入法通过 iCloud Drive 导入词库 |

> [!NOTE]
> **Gboard `.zip` 与 `user_dict_3_3` 的本质区别**：
> - `gboard`（`.zip`）：官方开放的「个人字典」接口，本质是**短语触发器**（无词频、连写编码、带 `zh-CN`/`zh-TW` 语言标签），适合千条级专词与快捷短语。
> - `gboardbin`（`user_dict_3_3`）：Gboard 底层真正的用户自学习二进制词典，支持完整音节与词频，但通常需在 Android 有备份/Root 权限时才能提取与放回。

---

## 1. Gboard 个人字典（`gboard`）

- **源码**：[`src/lib/formats/gboard.ts`](../../src/lib/formats/gboard.ts)
- **封装**：ZIP 压缩包内含 `dictionary.txt`（UTF-8 / LF）

### 文件样例

```text
# Gboard Dictionary version:1
zhongguo	中国	zh-CN
taiwan	臺灣	zh-TW
omw	On my way!	en-US
```

### 关键细节

- **逐条 `locale` 保留**：通过 `EntryRow.locale` 保留每条记录的语言标签；导出支持 `preserve`（原样保留）或 `override`（统一覆写为 `zh-CN` / `zh-TW` / 留空 / 自动判断）。
- **连写拼音桥接**：导入 `zh-*` 汉字词条时自动打标 `compact_pinyin`；导出到 Rime / `.scel` 时可一键触发「还原连写拼音切分」（保留原多音字读法，如 `yinhang → yin hang`）。

---

## 2. Apple 文本替换（`mac_plist`）

- **源码**：[`src/lib/formats/mac-plist.ts`](../../src/lib/formats/mac-plist.ts)
- **客户端路径**：macOS「系统设置 → 键盘 → 文本替换」，直接将 `.plist` 拖入列表即可批量导入，经 iCloud 自动同步至 iPhone / iPad。

### 文件样例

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

- **不支持重复 `shortcut`**：同一触发码在 Apple 系统中会被后项覆盖。`preflight.ts` 会自动标出重复触发码，导出提供 `keepMaxFreq`（默认去重保留高频/靠前）、`keepFirst`、`keepAll` 三档。
- 支持多行短语（需正确 XML 转义 `&`、`<`、`>`）。

---

## 3. 谷歌拼音文本（`google_txt`）

- **源码**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **样例**：`中国\t98000\tzhong guo`（注意列顺序是 **词 → 频 → 码**，与 Rime 的 **词 → 码 → 频** 恰好后两列相反！）

---

## 4. 落格输入法（`logcg` · ✅ 已支持）与 Gboard 二进制（`gboardbin` · ✅ 已支持导入）

- **落格输入法（`logcg`）**：
  - **源码**：[`src/lib/formats/extra-text.ts`](../../src/lib/formats/extra-text.ts)
  - 样例：`经济核算\tjing'ji'he'suan\t0`
  - **关键差异**：第三列权重**数值越小越靠前**（`0` 为最高），导入导出已自动完成正序词频 ↔ 倒序权重的双向对数换算，不会与 Rime 正序词频混用。
- **Gboard 二进制（`gboardbin` · `user_dict_3_3`）**：
  - **源码**：[`src/lib/formats/gboard-bin.ts`](../../src/lib/formats/gboard-bin.ts)
  - 结构：`96 A4 CB A7` 魔数头 + `DA-TRIE\0` + `FixedPhraseTable`（FPT1 / FPT2）+ `P-TABLE\0`。
  - 坑点：FPT2 中变体记录常排在 KEY 记录之前，解析严格按 KEY 记录（`flags & 0x40`）还原拼音与频次；并按 [`commit 4499eaf`](https://github.com/studyzy/imewlconverter/commit/4499eaf) 自动将 `ve` 还原为 `ue`。导出推荐走官方开放的 `gboard`（`.zip`）。

---

## 参考资料与社区讨论

- [studyzy/imewlconverter Wiki · MacPlist](https://github.com/studyzy/imewlconverter/wiki/MacPlist) · [GBoard_Binary](https://github.com/studyzy/imewlconverter/wiki/GBoard_Binary) · [Google_Pinyin](https://github.com/studyzy/imewlconverter/wiki/Google_Pinyin)
- [studyzy/imewlconverter#235（Gboard `zh-CN` 语言标签与繁简细节）](https://github.com/studyzy/imewlconverter/issues/235)
- [studyzy/imewlconverter commit `4499eaf`（`gboardbin` 导入把 `ve` 还原为 `ue`）](https://github.com/studyzy/imewlconverter/commit/4499eaf)
- [studyzy/imewlconverter · `GboardBinary/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/GboardBinary)
- [nopdan/rose · `format/gboard`](https://github.com/nopdan/rose/tree/main/format/gboard)
- [落格输入法官网与文档](https://logcg.com/)
