# 新兴输入法格式调研与拓展规划

汇总截至 2026 年底社区呼声最高的新兴输入法（微信输入法、豆包输入法等）以及手机/轻量输入法的底层逆向进展、浏览器端可行性评估与不建议投入清单。

---

## 一、第一梯队：高热度且纯浏览器可行

### 1. 豆包输入法用户词库（`doubao` · `usr.dat`）

- **社区呼声**：`studyzy/imewlconverter#438`、GitHub `taxueseek/ime-lexicon`
- **实现参考**：`imewlconverter` 分支 `origin/feat/doubao-user-dict`（commit `b7ef436`：`DoubaoFormat.cs` / `DoubaoImporter.cs` / `DoubaoExporter.cs`）
- **文件形态**：单文件二进制 `usr.dat`（非常契合浏览器拖拽！）
- **协议要点**：
  - **64 字节固定头**，实读扩展区 / 槽表 / 值区偏移与长度，兼容不同豆包版本的变长容器。
  - 最小容器默认值：`DefaultExtSize = 140`、`DefaultSlotCount = 2500`、`DefaultDataCapacity = 80000`；`0x1C` 处 `word_cap = slotCount * 4`（按实际词条数动态扩容，无 2500 条硬上限）。
  - 音节编码：`36 + 413 音节表下标`（OimeEngine 排序表，含 `m` / `n`）。
  - 词条值区：「拼音 + UTF-16 词面」经移位异或加解密存储。
- **浏览器端可行性**：★★★★★（纯 TS 约 250~300 行，零外部依赖，支持导入 + 导出）。

### 2. 微信输入法个人词库（`wetype` · LevelDB 目录）

- **社区呼声**：`studyzy/imewlconverter#287`、`#438`；`Glory0707/wetype-dict-format`
- **实现参考**：`imewlconverter` `master` 分支 `src/ImeWlConverter.Formats/WeType/` 及设计文档 `docs/plans/2026-12-15-wetype-format-design.md`
- **目录与平台差异**：
  - **Windows**：`%USERPROFILE%\AppData\LocalLow\TENCENT\WeType\DictDir2\v5\<account_id>`
    - 中文键：`!u_d_v_p!<拼音>\x01<词>\x01<7B>`（末尾 7B 为 `[u8 频次][u32 词条ID][u16 pad=0]`，**必须先固定剥掉末尾 7B 再按 `\x01` 切分**）
    - 英文键：`!en_fe!<word>`
  - **macOS**：`~/Library/Application Support/WeType/userDict/v5/<dbid>`
    - 中文键：`!u_d_v_p!<拼音>\x01<词>`（词频在 value 第 2 字节 u8）+ 首选提权键 `!v2u!<拼音>`（u32 词频）
    - 英文键：`!en_fe!<word>`
- **值混淆与校验**：
  - 数据区每字节 `(plaintext + 6) mod 256`（解码减 `6`）。
  - 解密后固定 8B 尾部：`[(len - 14) & 0xFF][FA FA FA][54 9F 54 9F]`。
  - 底层为标准 LevelDB（SSTable `.ldb`/`.sst` + WAL `.log` + Snappy 压缩 + CRC32C 校验）。
- **浏览器端适配方案**：★★★★☆
  - 网页无法直接静默读写磁盘目录，但可通过**文件夹拖拽（`webkitGetAsEntry` / `webkitdirectory`）**或**拖入整个 `v5/<account>` 目录打成的 `.zip`**实现零安装解析；
  - 导出生成可直接替换或合并的 `.zip` 目录包，并在界面提示用户退出微信输入法后覆盖到对应账户目录。
  - 范围界定：仅迁移个人词库（`!u_d_v_p!` / `!v2u!` / `!en_fe!`），不碰 MMKV 常用语或 bigram/prefix 上下文统计。

### 3. 轻量文本生态补齐

| 格式 | 格式 ID 建议 | 规范要点 | 来源 |
|---|---|---|---|
| **水杉输入法全拼** | `sspy` | UTF-8 BOM，`词语\t全拼\t权重`（默认权重 100，导出跳过字数≠音节数词条防拒收） | `imewlconverter` v3.7.0 |
| **手心输入法** | `sxpy` | UTF-8/UTF-16 文本词库，存量用户多 | `imewlconverter` `ShouXinPinyin` |
| **讯飞输入法** | `ifly` | UTF-8 文本，头部 `#` 注释，行格式 `词语 [类型]` | `imewlconverter` `iFlyIME` |

---

## 二、现阶段不建议投入的闭环 / 过时格式

经全网与社区核实，以下格式不适合纳入 `dictx` 主线：

1. **华为小艺输入法 / 荣耀 / 步步高系自带输入法**：用户词库走账号云同步或系统私有分区，无公开稳定的本地批量导入/导出格式规范。
2. **小米系统内置输入法**：本质多为百度/搜狗/讯飞小米定制版，直接使用对应生态格式即可。
3. **微信输入法手机端 `.backup` 全量加密包**：强版本耦合加密，尚无稳定公开的跨版本读写规范。
4. **小鹤音形官方闭环加密词库**：官方主程序加密；社区实际均通过 Rime `.dict.yaml`（如 `amorphobia/openfly`）或微软短语 `.dat` / `.lex` 挂接（`dictx` 已原生支持）。
5. **极低活跃度历史格式**：雅虎奇摩注音、Mac FIT、新浪拼音、小鸭五笔等，保持核心格式集精干更利于长期维护。

---

## 参考资料与开源逆向项目

- 微信输入法 Windows 词库格式逆向笔记与解析工具（`Glory0707/wetype-dict-format`）：https://github.com/Glory0707/wetype-dict-format
- 豆包 / 微信输入法个人词库底层工具（`taxueseek/ime-lexicon`）：https://github.com/taxueseek/ime-lexicon
- `studyzy/imewlconverter` 相关 Issues：
  - `#287`（支持其他词库转微信输入法词库）
  - `#334`（希望支持微信输入法）
  - `#438`（微信输入法、豆包输入法导入词库请求）
- 开源小鹤音形 Rime 配方（`amorphobia/openfly`）：https://github.com/amorphobia/openfly
- 微软拼音挂接小鹤音形方案（`mruru/xhup`）：https://github.com/mruru/xhup
