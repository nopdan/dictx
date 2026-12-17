# 经典与小众拼音格式规范（拼音加加 / 紫光华宇 / 卡饭）

覆盖经典独立拼音引擎及个人备份迁移格式（4 种格式）。

## 一眼区分：经典 / 小众拼音 4 种格式对比

| 格式 ID | 名称 | 扩展名 | 形态 | 编码 / 结构特征 | 范式 | 导入 / 导出 | 何时选用 |
|---|---|---|---|---|---|:-:|---|
| `jiajia` | 拼音加加 | `.txt` | 文本 | `词条=编码` 或双拼/短语等号语法 | `slm_pinyin` | ✅ / ✅ | 拼音加加词库/自定义编码文本互转 |
| `uwl` | 紫光华宇拼音词库 | `.uwl` | 二进制 | 分页索引 + 24 声母 / 36 韵母表 | `slm_pinyin` | ✅ / ❌ | 提取紫光/华宇官方分类词库 `.uwl` |
| `kafan_pinyin_bak` | 卡饭拼音备份 | `.dict` | 二进制 | 卡饭私有音节索引表（`KAFAN_PINYIN_LIST`） | `user_memory` | ✅ / ❌ | 提取卡饭输入法拼音个人词库备份 |
| `kafan_wubi_bak` | 卡饭五笔备份 | `.dict` | 二进制 | 卡饭私有五笔备份容器 | `user_memory` | ✅ / ❌ | 提取卡饭输入法五笔个人词库备份 |

---

## 1. 拼音加加（`jiajia`）

- **源码**：[`src/lib/formats/jiajia.ts`](../../src/lib/formats/jiajia.ts)
- **文件样例**：
  ```text
  中国=zhongguo
  输入法=shurufa
  ```
- **与搜狗/QQ 短语的区别**：无 `,rank` 候位段，固定为 `词条=编码`（注意**词条在等号左侧**，而搜狗 `user_phrase` 和 QQ `qqdy` 是编码在等号左侧）。

---

## 2. 紫光华宇拼音分类词库（`uwl`）

- **源码**：[`src/lib/formats/ziguang-uwl.ts`](../../src/lib/formats/ziguang-uwl.ts)
- **二进制结构**：采用私有分页索引结构，独立声母表（24 项，下标 `0` 为零声母）+ 韵母表（36 项）解码 UTF-16LE 词条与词频。
- **为何只读**：私有分页索引对页对齐和内部指针要求严格，且紫光华宇 PC 端支持直接导入文本词库，因此保留只读解析提取。

---

## 3. 卡饭输入法备份（`kafan_pinyin_bak` / `kafan_wubi_bak`）

- **源码**：[`src/lib/formats/kafan.ts`](../../src/lib/formats/kafan.ts)
- **说明**：卡饭输入法（独立维护的轻量输入法）导出的 `.dict` 个人用户词库备份，分为拼音与五笔两套二进制容器，供跨输入法迁移提取。

---

## 参考资料与社区讨论

- [studyzy/imewlconverter Wiki · Pinyin_Jiajia](https://github.com/studyzy/imewlconverter/wiki/Pinyin_Jiajia)
- [studyzy/imewlconverter Wiki · Ziguang_Pinyin](https://github.com/studyzy/imewlconverter/wiki/Ziguang_Pinyin)
- [nopdan/rose · `format/jiajia`](https://github.com/nopdan/rose/tree/main/format/jiajia) · [`format/ziguang_uwl`](https://github.com/nopdan/rose/tree/main/format/ziguang_uwl) · [`format/kafan_pinyin_bak`](https://github.com/nopdan/rose/tree/main/format/kafan_pinyin_bak) · [`format/kafan_wubi_bak`](https://github.com/nopdan/rose/tree/main/format/kafan_wubi_bak)
