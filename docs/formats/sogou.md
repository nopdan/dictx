# 搜狗输入法家族格式规范

覆盖搜狗拼音细胞词库 `.scel`、个人词库备份 `.bin`、文本词库 `.txt` 以及搜狗/QQ 通用用户自定义短语文本。

---

## 1. 搜狗细胞词库（`scel`）

- **状态**：已支持导入 + 导出（含三分区与元数据 Round-Trip）
- **扩展名**：`.scel`
- **实现**：[`src/lib/formats/scel.ts`](../../src/lib/formats/scel.ts)
- **范式**：`slm_pinyin`（音节拼音、搜狗 413 音节表）
- **魔数**：`40 15 00 00 44 43 53 01`（或变体 `40 15 00 00 45 43 53 01`）

### 二进制结构（三分区 + 头部元数据）

| 偏移 | 说明 |
|---|---|
| `0x00..0x0B` | 魔数 + 版本头 |
| `0x10..0x1F` | 校验区（**搜狗魔改 MD5**，覆盖 `0x1540..EOF` 全部数据） |
| `0x74..0x7F` | `deltblOffset` / `deltblSize`：**黑名单（删除词）分区**指针 |
| `0x130` | 词库名称 `title`（UTF-16LE） |
| `0x338` | 词库分类 `category`（UTF-16LE） |
| `0x540` | 词库描述 `description`（UTF-16LE） |
| `0xD40` | 示例词 `examples`（UTF-16LE） |
| `0x1540` | **拼音索引表**（413 个音节，魔数 `9D 01 00 00`） |
| `0x2628` | **主词库区（`main`）**：同音词组块（`sameCount` + `pyIndex[]` + 词面 UTF-16LE + `freq` uint16） |
| 紧随主区 | **原生短语区（`phrase`）**：存放英文/混排/非标准音节触发词 |
| `deltblOffset` | **黑名单区（`blacklist`）**：用户在细胞词库或词库管理中屏蔽的词条 |

### 关键坑点与实现要点

1. **`lve/nve → lue/nue` 归一化**：搜狗官方 413 音节表中存储的是 `lue` 和 `nue`（而不是 `lve`/`nve`）。导出前必须先归一化，否则会被误判为表外音节。
2. **禁止静默回落下标 `0` (`'a'`)**：旧版社区实现遇到无法映射的音节（如英文、数字、生僻拼音）会静默写成下标 `0`（把词编成 `a a a`）。`dictx` 通过严格 `resolveSogouPinyinIndex` 校验，默认自动分流到**原生短语区**（或按用户选择跳过），并在 `preflight.ts` 中提前报告。
3. **黑名单联动**：导入时保留 `blacklist` 分区，用户在词源卡片中可一键点击切换「作为排除规则生效」。
4. **二进制直出防 BOM 损坏**：参考 `studyzy/imewlconverter#433`，`.scel` 必须以纯 `Uint8Array` 二进制流写出，切勿经过文本编码层。

---

## 2. 搜狗拼音备份（`sogou_bak`）

- **状态**：已支持导入（只读，同时支持 **v2 加密版**与 **v3 SGPU 版**）
- **扩展名**：`.bin`
- **实现**：[`src/lib/formats/sogou-bak.ts`](../../src/lib/formats/sogou-bak.ts)
- **范式**：`user_memory`

### 格式要点

- **v3（SGPU）**：文件头 ASCII `SGPU`，包含加密块与内部索引区，使用 413 音节表解码 UTF-16LE 词条与词频。
- **v2**：旧版搜狗个人词库备份容器。
- **为何当前只读**：不同版本搜狗客户端对个人备份的加密头、校验区与版本标记较敏感，优先保证安全无损提取；如需导出给搜狗客户端，优先导出为 `.scel` 或 `sogou_txt` / `user_phrase`。

---

## 3. 搜狗拼音文本（`sogou_txt`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.txt`
- **实现**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **行格式**：`'zhong'guo 中国`（前导撇号 + 撇号分隔音节 + 空格 + 词条）
- **默认物理编码**：UTF-8 / CRLF（老版 Windows 工具导入若遇乱码可试 UTF-16LE 或 GBK）

---

## 4. 搜狗/通用用户自定义短语（`user_phrase`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.txt`, `.ini`
- **实现**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **行格式**：支持两种样式切换：
  - `code,rank=word`（搜狗官方自定义短语标准，如 `zg,1=中国`，支持 `$year` / `#(...)` 等动态宏）
  - `word,code,rank`（逗号三列兼容模式）
- **注意**：QQ 输入法自定义短语使用 `code=rank,word`（等号和逗号位置与搜狗相反！详见 [qq.md](qq.md)）。

---

## 参考资料与社区讨论

- `imewlconverter` 搜狗 Wiki：https://github.com/studyzy/imewlconverter/wiki/Sougou_Pinyin
- 相关 Issues：
  - `studyzy/imewlconverter#433`（SCEL 导出二进制流与 BOM 陷阱）
  - `imewlconverter` commit `dea5ada`（`lve/nve` → `lue/nue` 音节表映射）
  - `imewlconverter` commit `632c351`（区分搜狗 `code,rank=word` 与 QQ `code=rank,word` 短语格式）
- `rose` 搜狗实现参考：`D:\Code\dictionary\rose\format\sogou_scel`、`sogou_bak`
