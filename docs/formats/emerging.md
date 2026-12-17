# 新兴与轻量输入法格式规范（豆包 / 微信 / 水杉 / 手心 / 讯飞）

汇总社区呼声最高的新兴输入法（豆包输入法、微信输入法等）及热门轻量输入法的实现状态、逆向协议、浏览器纯前端可行性与不建议投入的闭环清单。

## 一眼区分：新兴与轻量格式对比

| 格式 ID | 输入法 | 载体形态 | 底层技术 | 导入 / 导出 | 浏览器适配方式 | 上游来源 / 讨论 |
|---|---|---|---|:-:|---|---|
| `doubao` | 豆包输入法 | 单文件 `usr.dat` | 64B 头 + 413 音节 + 移位异或 | ✅ / ✅ | 直接拖拽导入 / 下载写出 | [imewlconverter#438](https://github.com/studyzy/imewlconverter/issues/438) · [`b7ef436`](https://github.com/studyzy/imewlconverter/commit/b7ef4367599ae6b96e97b791b0873e36c4bed113) |
| `sspy` | 水杉输入法全拼 | 单文件 `.txt` | UTF-8 BOM，`词\t全拼\t权重` | ✅ / ✅ | 直接文本导入导出 | [imewlconverter · `MetasequoiaPinyin/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/MetasequoiaPinyin) |
| `sxpy` | 手心输入法 | 单文件 `.txt` | UTF-16LE 文本，`词\t拼音\t词频` | ✅ / ✅ | 直接文本导入导出 | [imewlconverter · `ShouXinPinyin/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/ShouXinPinyin) |
| `ifly` | 讯飞输入法 | 单文件 `.txt` | UTF-8 文本（`#` 注释头，2..16 字纯词组） | ✅ / ✅ | 直接文本导入导出 | [imewlconverter · `iFlyIME/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/iFlyIME) |
| `wetype` | 微信输入法 | LevelDB 目录（`v5/<id>`）或 `.zip` | SSTable + WAL + Snappy + 偏移 `-6` | ✅ / ✅ | 直接拖入账户文件夹或 `.zip` / 导出 `.zip` 包 | [imewlconverter#287](https://github.com/studyzy/imewlconverter/issues/287) · [#438](https://github.com/studyzy/imewlconverter/issues/438) · [`8ee0c9b`](https://github.com/studyzy/imewlconverter/commit/8ee0c9b69eefa314546c3e46bfef39fb3bb74dc4) |

---

## 1. 豆包输入法用户词库（`doubao` · `usr.dat` · ✅ 已支持）

- **源码**：[`src/lib/formats/doubao.ts`](../../src/lib/formats/doubao.ts)
- **上游参考**：[studyzy/imewlconverter · 分支 `feat/doubao-user-dict` (`b7ef436`)](https://github.com/studyzy/imewlconverter/commit/b7ef4367599ae6b96e97b791b0873e36c4bed113)、[taxueseek/ime-lexicon](https://github.com/taxueseek/ime-lexicon)
- **二进制协议要点**：
  - **64 字节文件头**：动态记录扩展区 / 槽表 / 值区的偏移与长度，`DictIdUser = 12001`、`BuildDate = 20230630`，导入实读 header 兼容不同版本容器。
  - **动态扩容**：默认最小容器 `DefaultExtSize = 140`、`DefaultSlotCount = 2500`、`DefaultDataCapacity = 80000`；`0x1C` 处 `word_cap = slotCount * 4`（按实际词条数自动扩容，无 2500 条硬上限）。
  - **音节与密文**：键为 `36 + OimeEngine 413 音节表下标`（含 `m` / `n`，支持 `lue/nue`）；值为「拼音 + UTF-16LE 词面」经 `rotl8/rotl16` 移位异或加解密。

---

## 2. 微信输入法个人词库（`wetype` · LevelDB · ✅ 已支持双向读写）

- **源码**：[`src/lib/formats/wetype.ts`](../../src/lib/formats/wetype.ts)（纯 TypeScript 实现 LevelDB SSTable/WAL、Snappy 解压、CRC32C 校验与 Windows/macOS 编解码）
- **上游实现与逆向资料**：
  - [studyzy/imewlconverter · `WeType/` 实现](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/WeType)
  - [studyzy/imewlconverter · `2026-12-15-wetype-format-design.md` 设计文档](https://github.com/studyzy/imewlconverter/blob/master/docs/plans/2026-12-15-wetype-format-design.md)
  - [Glory0707/wetype-dict-format（Windows 逆向笔记与 Python 解析工具）](https://github.com/Glory0707/wetype-dict-format)
  - [taxueseek/ime-lexicon（豆包/微信个人词库底层工具）](https://github.com/taxueseek/ime-lexicon)

### 跨平台目录与键布局差异

| 维度 | Windows | macOS |
|---|---|---|
| 数据根目录 | `%USERPROFILE%\AppData\LocalLow\TENCENT\WeType` | `~/Library/Application Support/WeType` |
| 用户词库目录 | `DictDir2/v5/<account_id>` | `userDict/v5/<dbid>` |
| 中文键结构 | `!u_d_v_p!<拼音>\x01<词>\x01<7B>` | `!u_d_v_p!<拼音>\x01<词>` |
| 词频位置 | 键末尾 7B：`[u8 频次][u32 词条ID][u16 pad=0]` | value 第 2 字节（u8）+ 首选键 `!v2u!<拼音>`（u32） |
| 英文键结构 | `!en_fe!<word>`、`!env2!` | `!en_fe!<word>` |

### 核心坑点与浏览器端方案

1. **剥尾顺序不可错**：Windows 键末尾 7 字节内部可能出现 `0x01`，必须**先固定剥掉末尾 7B，再按 `\x01` 切分拼音与词条**。
2. **值混淆与校验**：所有值字节 = `(明文 + 6) mod 256`（解码减 6）；解密后固定 8B 尾部 `[(len - 14) & 0xFF][FA FA FA][54 9F 54 9F]`。
3. **浏览器形态（✅ 已落地）**：支持直接将本地 `v5/<account_id>` 文件夹拖入 `dictx` 拖拽区（自动在内存打包为 LevelDB ZIP 并识别为 `wetype`），或直接拖入 `.zip` 压缩包；导出时可在右侧面板选择目标平台（Windows `DictDir2/v5` / macOS `userDict/v5`），生成含 `CURRENT` / `MANIFEST-000001` / `000003.log` / `LOCK` 的标准 LevelDB `.zip`。

---

## 3. 轻量文本格式要点（水杉 / 手心 / 讯飞 · ✅ 均已支持）

- **源码**：[`src/lib/formats/extra-text.ts`](../../src/lib/formats/extra-text.ts)
- **水杉输入法全拼（`sspy`）**：UTF-8 BOM，行格式 `词语\t全拼\t权重`（默认权重 `100`，`lue/nue → lve/nve`）；导出自动跳过「字数 ≠ 音节数」或无完整拼音的词条，避免水杉客户端「设置 → 词库 → 全拼 → 批量导入」拒收。
- **手心输入法（`sxpy`）**：UTF-16LE / CRLF，`词语\t撇号拼音\t词频`，对齐 [`ShouXinPinyin/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/ShouXinPinyin)。
- **讯飞输入法（`ifly`）**：UTF-8 文本，导出自带官方 `#` 注释头并过滤为 2..16 字纯词组，对齐 [`iFlyIME/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/iFlyIME)。

---

## 4. 现阶段明确不投入的闭环 / 过时格式

| 对象 | 结论与依据 | 替代路径 |
|---|---|---|
| 华为小艺 / 荣耀 / 步步高自带输入法 | 走账号云同步或系统受限私有区，无公开稳定的本地批量导入/导出格式 | — |
| 小米系统内置输入法 | 实际为百度/搜狗/讯飞小米定制版，非独立词库格式 | 使用对应三方生态格式 |
| 微信输入法手机端 `.backup` | 全量加密备份包，强版本耦合且无稳定跨版本规范 | PC 端改用 LevelDB `wetype` |
| 小鹤音形官方加密主词库 | 闭环加密；社区实际走 Rime 或微软短语挂接 | 参见 [amorphobia/openfly](https://github.com/amorphobia/openfly)、[mruru/xhup](https://github.com/mruru/xhup) |
| 雅虎奇摩 / Mac FIT / 新浪拼音 / 小鸭五笔 | 极低活跃度历史格式 | 偶发文本需求可用 `custom_text` 兜底 |

---

## 参考讨论与外部链接

- [studyzy/imewlconverter#287（支持其他词库转微信输入法词库）](https://github.com/studyzy/imewlconverter/issues/287)
- [studyzy/imewlconverter#334（希望支持微信输入法）](https://github.com/studyzy/imewlconverter/issues/334)
- [studyzy/imewlconverter#438（微信输入法、豆包输入法支持请求）](https://github.com/studyzy/imewlconverter/issues/438)
- [Glory0707/wetype-dict-format](https://github.com/Glory0707/wetype-dict-format)
- [taxueseek/ime-lexicon](https://github.com/taxueseek/ime-lexicon)
- [amorphobia/openfly（开源小鹤音形 Rime 配方）](https://github.com/amorphobia/openfly)
- [mruru/xhup（微软拼音挂接小鹤音形）](https://github.com/mruru/xhup)
