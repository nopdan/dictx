# 搜狗输入法家族格式规范

覆盖搜狗拼音细胞词库 `.scel`、个人词库备份 `.bin`、拼音文本 `.txt` 及用户自定义短语文本（4 种格式）。

## 一眼区分：搜狗家族 4 种格式对比

| 格式 ID | 名称 | 扩展名 | 形态 | 编码 / 分隔符 | 排序权重机制 | 导入 / 导出 | 验真等级 | 何时选用 |
|---|---|---|---|---|---|:-:|:-:|-|
| `sogou_scel` | 搜狗细胞词库 | `.scel` | 二进制 | 标准 413 音节表（`lue/nue`） | 正序 uint16 词频 | ✅ / ✅ | **L3** | 行业专业词库互转，含主区/短语区/黑名单三分区 |
| `sogou_bak` | 搜狗拼音备份 | `.bin` | 二进制 | 413 音节表（`lve/nve`） | 正序词频 | ✅ / ❌ | **L3** | 提取搜狗个人词库备份（v2 加密版 + v3 SGPU 版） |
| `sogou_txt` | 搜狗拼音文本 | `.txt` | 文本 | `'zhong'guo`（前导撇号） | 文件行序 | ✅ / ✅ | **L3** | 搜狗「导出纯文本词库」互转 |
| `sogou_phrase` | 搜狗自定义短语 | `.txt`, `.ini` | 文本 | 无分隔缩写（`zg`） | **`rank` 候选位** | ✅ / ✅ | **L3** | 搜狗「自定义短语设置」导出/导入（支持动态宏） |

> [!IMPORTANT]
> **容易与 QQ 短语搞混的语法细节**：
> - **搜狗自定义短语（`sogou_phrase`）**：`编码,候位=词条`（**逗号在前，等号在后**，如 `zg,1=中国`）
> - **QQ 自定义短语（`qq_phrase`，见 [qq.md](qq.md)）**：`编码=候位,词条`（**等号在前，逗号在后**，如 `zg=1,中国`）

---

## 1. 搜狗细胞词库（`sogou_scel`）

- **源码**：[`src/lib/formats/sogou/scel.ts`](../../src/lib/formats/sogou/scel.ts) + 共享编解码器 [`src/lib/formats/core/codecs/scel-codec.ts`](../../src/lib/formats/core/codecs/scel-codec.ts)
- **测试**：[`tests/formats/sogou.test.ts`](../../tests/formats/sogou.test.ts)（含真实样本 [`sogou_scel.scel`](../../tests/fixtures/sogou_scel.scel)）
- **魔数**：`40 15 00 00 44 43 53 01`（官方词库头，兼容搜狗 Windows 与 Linux-NG 版；见 [nopdan/scel-maker#1](https://github.com/nopdan/scel-maker/pull/1)）；导入同时兼容 `40 15 00 00 D2 6D 53 01`（用户自定义词库头 / QQ `.qcel` 常用头）

### 二进制结构（三分区 + 元数据 + 魔改 MD5）

| 偏移 | 说明 |
|---|---|
| `0x00..0x0B` | 魔数 + 版本头 |
| `0x0C..0x1B` | 16 字节搜狗魔改 MD5 校验和（覆盖 `0x1540` 起全部数据区） |
| `0x5C..0x6F` | 原生短语区计数 / 偏移 / 大小 |
| `0x74..0x7F` | 黑名单区计数 / 偏移 / 大小 |
| `0x120..0x12F` | 编码组数 / 词条总数 / 字节大小 |
| `0x130..0x153F` | UTF-16LE 词库名称 / 分类 / 描述 / 示例词 |
| `0x1540..0x2627` | 严格 **413** 项标准拼音表（`0..412`，止于 `zuo`） |
| `0x2628` | **主词库区（`main`）**：同音词块 + `pyIndex[]` + UTF-16LE 词面 + uint16 词频 |
| 主区之后 | **原生短语区（`phrase`）**：存放英文、混排或非标准音节触发词 |
| `deltblOffset` | **黑名单区（`blacklist`）**：可在词源卡片中一键切换为「排除表」生效 |

### 关键坑点

1. **文件头魔数兼容 Linux-NG**：参考 [nopdan/scel-maker#1](https://github.com/nopdan/scel-maker/pull/1)，`D2 6D` 表示用户自定义词库、`44 43` 表示官方词库；`sogou_scel` 导出统一写出 `44 43 53 01` 以兼容搜狗输入法 Linux-NG 版且不影响 Windows 版。
2. **拼音表严格 413 项止于 `zuo`**：绝对不能在 `0x1540` 拼音表中额外写入 `A..Z`/`0..9`（超过 413 项会把主词库区挤出 `0x2628`，导致严格按 `0x2628` 或 `zuo` 截断的客户端及 QQ `.qcel` 解析彻底错位）。
3. **`lve/nve → lue/nue`（`lv/nv` 恒为 `v`）**：搜狗 413 音节表使用 `lue` / `nue`（见 [`commit dea5ada`](https://github.com/studyzy/imewlconverter/commit/dea5ada)），导出前自动归一化。
4. **禁止表外音节静默落回 `0 ('a')`**：通过严格 `resolveSogouPinyinIndex` 校验，表外音节默认分流至原生短语区（或按导出选项跳过）。
5. **二进制直出防 BOM 损坏**：参考 [studyzy/imewlconverter#433](https://github.com/studyzy/imewlconverter/issues/433)，`.scel` 直接以原始 `Uint8Array` 写出。

---

## 2. 搜狗拼音备份（`sogou_bak`）

- **源码**：[`src/lib/formats/sogou/bak.ts`](../../src/lib/formats/sogou/bak.ts)
- **真实样本**：[`sogou_bak_v2.bin`](../../tests/fixtures/sogou_bak_v2.bin)（v2 加密版 `6504` 条）· [`sogou_bak_v3.bin`](../../tests/fixtures/sogou_bak_v3.bin)（v3 SGPU 版 `3600` 条），均与 `imewlconverter sgpybin` 100% 词集一致。
- **支持双版本**：v2（旧版密钥解密 + 链表哈希桶）与 v3（`SGPU` 魔数头）。

---

## 3. 搜狗拼音文本（`sogou_txt`）与自定义短语（`sogou_phrase`）

- **源码**：[`src/lib/formats/sogou/txt.ts`](../../src/lib/formats/sogou/txt.ts) · [`src/lib/formats/sogou/phrase.ts`](../../src/lib/formats/sogou/phrase.ts)
- **默认物理编码**：`sogou_txt` 默认 **UTF-8 BOM / CRLF**（确保 Windows 桌面端与默认 GBK 读取的工具自动识别为 UTF-8 无乱码）；`sogou_phrase` 默认 UTF-8 / CRLF。
- **样例**：
  ```text
  # sogou_txt（带前导撇号）
  'zhong'guo 中国
  'shu'ru'fa 输入法

  # sogou_phrase（逗号在前，等号在后；支持多行与动态宏）
  zg,1=中国
  rq,1=#$year-$month_mm-$day_dd
  ```

---

## 参考资料与社区讨论

- [nopdan/scel-maker#1（修改 `.scel` 文件头 `D26D → 4443` 以兼容搜狗 Linux-NG 版）](https://github.com/nopdan/scel-maker/pull/1)
- [studyzy/imewlconverter Wiki · Sougou_Scel](https://github.com/studyzy/imewlconverter/wiki/Sougou_Scel) · [Sougou_Bak](https://github.com/studyzy/imewlconverter/wiki/Sougou_Bak)
- [studyzy/imewlconverter#433（`.scel` 二进制导出防 BOM 损坏）](https://github.com/studyzy/imewlconverter/issues/433)
- [nopdan/rose · `format/sogou_scel`](https://github.com/nopdan/rose/tree/main/format/sogou_scel) · [`format/sogou_bak`](https://github.com/nopdan/rose/tree/main/format/sogou_bak)
