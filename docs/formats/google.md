# Google / Gboard 生态格式规范

覆盖 Google 跨平台 Gboard（Android / iOS）的个人字典压缩包、底层二进制自学习词典，以及经典的谷歌拼音文本词库（3 种格式）。

## 一眼区分：Google / Gboard 3 种格式对比

| 格式 ID | 名称 | 扩展名 | 形态 | 编码 / 分隔符 | 排序权重机制 | 导入 / 导出 | 验真等级 | 何时选用 |
|---|---|---|---|---|---|:-:|:-:|-|
| `gboard_zip` | Gboard 个人字典 | `.zip` | ZIP+TSV | 连写拼音 / 触发码（无分隔） | 文件行序（无词频） | ✅ / ✅ | **L3** | Gboard 设置里官方「导入/导出个人字典」 |
| `gboard_bin` | Gboard 二进制词典 | `user_dict_3_3` | 二进制 | DA-TRIE + FPT1/2 音节 | 正序词频 | ✅ / ❌ | **L3** | Android/iOS 提取 Gboard 底层自学习词典 |
| `google_pinyin_txt` | 谷歌拼音文本 | `.txt` | 文本 | 空格分隔拼音 | 正序词频 | ✅ / ✅ | **L3** | 经典谷歌拼音词库与公开语料互转 |

> [!NOTE]
> **Gboard `.zip` 与 `user_dict_3_3` 的本质区别**：
> - `gboard_zip`（`.zip`）：官方开放的「个人字典」接口，本质是**短语触发器**（无词频、连写编码、带 `zh-CN`/`zh-TW` 语言标签），适合千条级专词与快捷短语。
> - `gboard_bin`（`user_dict_3_3`）：Gboard 底层真正的用户自学习二进制语言模型，支持完整音节与词频，通常需在 Android 有备份或 Root 权限时才能提取。

---

## 1. Gboard 个人字典（`gboard_zip`）

- **源码**：[`src/lib/formats/google/gboard-zip.ts`](../../src/lib/formats/google/gboard-zip.ts)
- **测试**：[`tests/formats/google.test.ts`](../../tests/formats/google.test.ts)（含真实样本 [`gboard_zip.zip`](../../tests/fixtures/gboard_zip.zip)）
- **封装**：ZIP 压缩包内含 `dictionary.txt`（UTF-8 / LF）

### 文件样例

```text
# Gboard Dictionary version:1
zhongguo	中国	zh-CN
taiwan	臺灣	zh-TW
omw	On my way!	en-US
```

### 关键细节

- **逐条 `locale` 保留**：通过 `DictEntry.locale` 保留每条记录的语言标签；导出支持 `preserve`（原样保留）或 `override`（统一覆写为 `zh-CN` / `zh-TW` / 留空）。
- **连写拼音桥接**：导入 `zh-CN` / `zh-TW` 汉字词条时自动打标 `compact_pinyin`；跨转 Rime / `.scel` 时可一键触发「还原连写拼音切分」（保留原多音字读法，如 `yinhang → yin hang`）。
- **与 `wetype_leveldb` 的 ZIP 区分**：`sniff()` 通过局部文件头扫描 ZIP 内条目名，含 `dictionary.txt` 判为 `gboard_zip`，含 LevelDB 文件（`CURRENT`/`MANIFEST-`/`.ldb`/`.log`）则直接让位给 `wetype_leveldb`。

---

## 2. Gboard 二进制用户词典（`gboard_bin`）

- **源码**：[`src/lib/formats/google/gboard-bin.ts`](../../src/lib/formats/google/gboard-bin.ts)
- **测试**：[`tests/formats/google.test.ts`](../../tests/formats/google.test.ts)
- **二进制结构**：`96 A4 CB A7` 魔数头 + `DA-TRIE\0` + `FixedPhraseTable`（FPT1 / FPT2）+ `P-TABLE\0`。
- **关键坑点**：
  - FPT2 中变体记录常排在 KEY 记录之前，解析严格按 KEY 记录（`flags & 0x40`）还原拼音与频次。
  - 按 [imewlconverter `4499eaf`](https://github.com/studyzy/imewlconverter/commit/4499eaf) 自动将内部 `ve` 还原为标准 `ue`。
  - **第三方交叉验真（L3）**：`pnpm verify:interop` 由 `imewlconverter -o gboardbin` 独立生成真实 `user_dict_3_3` 二进制，交由 `dictx` 100% 完整解析词面与拼音。
- **为何只读**：普通用户手机端无法直接替换受限目录的 `user_dict_3_3`，导出推荐走官方开放的 `gboard_zip`（`.zip`）。

---

## 3. 谷歌拼音文本（`google_pinyin_txt`）

- **源码**：[`src/lib/formats/google/google-pinyin-txt.ts`](../../src/lib/formats/google/google-pinyin-txt.ts)
- **默认物理编码**：UTF-8 BOM / CRLF（兼容默认按 GBK 读取的 Windows 旧客户端与 `imewlconverter`）
- **样例**：`中国\t98000\tzhong guo`（注意列顺序是 **词 → 频 → 码**，与 Rime 的 **词 → 码 → 频** 恰好后两列相反！）

---

## 参考资料与社区讨论

- [studyzy/imewlconverter Wiki · GBoard_Binary](https://github.com/studyzy/imewlconverter/wiki/GBoard_Binary) · [Google_Pinyin](https://github.com/studyzy/imewlconverter/wiki/Google_Pinyin)
- [studyzy/imewlconverter#235（Gboard `zh-CN` 语言标签与繁简细节）](https://github.com/studyzy/imewlconverter/issues/235)
- [studyzy/imewlconverter commit `4499eaf`（`gboardbin` 导入把 `ve` 还原为 `ue`）](https://github.com/studyzy/imewlconverter/commit/4499eaf)
- [studyzy/imewlconverter · `Gboard/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/Gboard) · [`GboardBinary/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/GboardBinary)
- [nopdan/rose · `format/gboard`](https://github.com/nopdan/rose/tree/main/format/gboard)
