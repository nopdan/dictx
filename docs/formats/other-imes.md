# 其他独立与经典输入法格式规范

覆盖落格、水杉、手心、讯飞、拼音加加、紫光华宇、卡饭等 8 种独立输入法格式（按产品中立归类，不按新旧或平台划分）。

## 一眼区分：8 种独立输入法格式对比

| 格式 ID | 名称 | 扩展名 | 形态 | 编码 / 结构特征 | 排序权重机制 | 导入 / 导出 | 验真等级 |
|---|---|---|---|---|---|:-:|:-:|-|
| `logcg_txt` | 落格输入法扩展词库 | `.txt` | 文本 | `词\t撇号拼音\t权重` | **倒序权重**（`0` 最高） | ✅ / ✅ | **L1** |
| `metasequoia_txt` | 水杉输入法全拼 | `.txt` | 文本 | UTF-8 BOM，`词\t全拼\t权重`（`lve/nve`） | 正序词频 | ✅ / ✅ | **L3** |
| `shouxin_txt` | 手心输入法 | `.txt` | 文本 | UTF-16LE，`词\t撇号拼音\t词频` | 正序词频 | ✅ / ✅ | **L3** |
| `ifly_txt` | 讯飞输入法 | `.txt` | 文本 | UTF-8，带 `#` 注释头，2..16 字纯词组 | 文件行序 | ✅ / ✅ | **L3** |
| `jiajia_txt` | 拼音加加 | `.txt` | 文本 | UTF-16LE，交错注音（`中zhong国guo`）或 `词=码` | 文件行序 | ✅ / ✅ | **L3** |
| `ziguang_uwl` | 紫光华宇拼音词库 | `.uwl` | 二进制 | 分页索引 + 24 声母 / 36 韵母表 | 正序词频 | ✅ / ❌ | **L3** |
| `kafan_pinyin_bak` | 卡饭拼音备份 | `.dict` | 二进制 | 卡饭私有音节索引表（`KAFAN_PINYIN_LIST`） | 用户记忆 | ✅ / ❌ | **L3** |
| `kafan_wubi_bak` | 卡饭五笔备份 | `.dict` | 二进制 | 卡饭私有五笔备份容器 | 用户记忆 | ✅ / ❌ | **L3** |

---

## 1. 落格输入法（`logcg_txt`）

- **源码**：[`src/lib/formats/other/logcg.ts`](../../src/lib/formats/other/logcg.ts)
- **文件样例**：`经济核算\tjing'ji'he'suan\t0`
- **关键坑点**：第三列权重**数值越小越靠前**（`0` 为最高）。导入导出已自动完成正序词频 ↔ 倒序权重的双向对数换算，不会与 Rime 正序词频混用。

## 2. 水杉输入法全拼（`metasequoia_txt`）

- **源码**：[`src/lib/formats/other/metasequoia.ts`](../../src/lib/formats/other/metasequoia.ts)
- **协议要点**：UTF-8 BOM / LF，行格式 `词语\t全拼\t权重`（默认权重 `100`，`lue/nue → lve/nve`）；导出自动跳过「字数 ≠ 音节数」或无完整拼音的词条，避免水杉客户端批量导入拒收。

## 3. 手心输入法（`shouxin_txt`）

- **源码**：[`src/lib/formats/other/shouxin.ts`](../../src/lib/formats/other/shouxin.ts)
- **协议要点**：UTF-16LE / CRLF，行格式 `词语\t撇号拼音\t词频`，与 [imewlconverter `ShouXinPinyin/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/ShouXinPinyin) 双向对齐。

## 4. 讯飞输入法（`ifly_txt`）

- **源码**：[`src/lib/formats/other/ifly.ts`](../../src/lib/formats/other/ifly.ts)
- **协议要点**：UTF-8 文本，导出自带官方 `#` 注释头并过滤为 2..16 字纯词组，与 [imewlconverter `iFlyIME/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/iFlyIME) 双向对齐。

## 5. 拼音加加（`jiajia_txt`）

- **源码**：[`src/lib/formats/other/jiajia.ts`](../../src/lib/formats/other/jiajia.ts)
- **真实样本**：[`tests/fixtures/jiajia_txt.txt`](../../tests/fixtures/jiajia_txt.txt)
- **默认物理编码**：UTF-16LE / CRLF（与 `imewlconverter pyjj` 及桌面客户端原生编码对齐）
- **文件样例**：`中zhong国guo`（交错注音）或 `中国=zhongguo`（注意等号语法中**词条在左侧**，与搜狗/QQ 短语相反）。

## 6. 紫光华宇拼音分类词库（`ziguang_uwl`）

- **源码**：[`src/lib/formats/other/ziguang-uwl.ts`](../../src/lib/formats/other/ziguang-uwl.ts)
- **真实样本**：[`tests/fixtures/ziguang_uwl.uwl`](../../tests/fixtures/ziguang_uwl.uwl)（`dictx=12366 vs imewlconverter=12366`，100% 一致）
- **二进制结构**：采用私有分页索引结构，独立声母表（24 项，下标 `0` 为零声母）+ 韵母表（36 项）解码 GBK / UTF-16LE 词条与词频。

## 7. 卡饭输入法备份（`kafan_pinyin_bak` / `kafan_wubi_bak`）

- **源码**：[`src/lib/formats/other/kafan.ts`](../../src/lib/formats/other/kafan.ts)
- **真实样本**：[`kafan_pinyin_bak.dict`](../../tests/fixtures/kafan_pinyin_bak.dict) · [`kafan_wubi_bak.dict`](../../tests/fixtures/kafan_wubi_bak.dict)（均已通过 `rose` 交叉验真 100% 词集重合）
- **区分规则**：两者均使用 `.dict` 扩展名，`sniff()` 依据文件内魔数、词库类型标志及文件名关键字（`拼音`/`pinyin` vs `五笔`/`wubi`）精准互斥区分。

---

## 明确不投入的闭环格式（Non-Goals）

| 对象 | 结论与依据 | 替代路径 |
|---|---|---|
| 华为小艺 / 荣耀 / 步步高自带输入法 | 走账号云同步或系统受限私有区，无公开稳定的本地批量导入/导出格式 | — |
| 小米系统内置输入法 | 实际为百度/搜狗/讯飞小米定制版，非独立词库格式 | 使用对应三方生态格式 |
| 小鹤音形官方加密主词库 | 闭环加密；社区实际走 Rime 或微软短语挂接 | 参见 [amorphobia/openfly](https://github.com/amorphobia/openfly)、[mruru/xhup](https://github.com/mruru/xhup) |

---

## 参考资料

- [落格输入法官网与文档](https://logcg.com/)
- [studyzy/imewlconverter · `MetasequoiaPinyin/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/MetasequoiaPinyin) · [`ShouXinPinyin/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/ShouXinPinyin) · [`iFlyIME/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/iFlyIME)
- [studyzy/imewlconverter · `PinyinJiaJia/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/PinyinJiaJia) · [`ZiGuangPinyinUwl/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/ZiGuangPinyinUwl)
- [nopdan/rose · `format/ziguang_uwl`](https://github.com/nopdan/rose/tree/main/format/ziguang_uwl) · [`format/kafan_bak`](https://github.com/nopdan/rose/tree/main/format/kafan_bak)
