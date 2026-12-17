# 经典形码与小众拼音格式规范

覆盖传统形码方案制作工具（多多、极点、小小、冰凌）及经典拼音/备份格式（拼音加加、紫光华宇、卡饭输入法）。

---

## 1. 多多生成器码表（`duoduo`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.txt`
- **实现**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **范式**：`table_code`
- **行格式**：`词条\t编码`（导出可选第三列词频 `词条\t编码\t词频`）
- **关键细节**：
  - 导入时自动识别 `#` 注释与 `$ddcmd(...)` 多多动态命令指令，并在文档 `notices` 中提示。
  - 作为最通用的「词 Tab 码」形码交换格式，常作为极点/五笔/双拼4码的中间母表。

---

## 2. 极点码表（`jidian`）与二进制（`jidian_mb`）

- **状态**：`jidian` 支持导入 + 导出；`jidian_mb` 支持导入（只读）
- **扩展名**：`.txt` / `.mb`
- **实现**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)、[`src/lib/formats/mb.ts`](../../src/lib/formats/mb.ts)
- **范式**：`table_code`（同码多词同行）

### 文本格式（`jidian`）

`编码 词1 词2 词3`（空格分隔，同行内按出现顺位决定候选优先级 `rank`）：
- 支持识别 `~`（临时英文/特殊项）和 `^`（次选/调频标记）等极点前缀标志并记录在 `flags`。
- 导出时将同码词条先按 `rank` 升序 / `frequency` 降序排好，再合并为同行输出。

### 二进制格式（`jidian_mb`）

- 数据区从固定偏移 `0x1B620` 开始，每条记录 `uint8 codeLen`（遇到 `0xFF` 跳过 1B 填充）+ `uint8 wordSize` + 1B 保留 + ASCII `code` + UTF-16LE `word`。

---

## 3. 小小输入法码表（`xiaoxiao`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.txt`
- **实现**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **范式**：`table_code`
- **文件结构**：头部元数据区（如 `name=`、`key=`、`len=`）+ `[DATA]` 分隔线 + `编码 词1 词2` 同码同行正文。
- **关键细节**：通过 `importDocument` / `exportDocument` 保留 `[DATA]` 之前头部配置，避免往返导出丢失方案头；导出时同样按 `rank`/`frequency` 排好再同行合并。

---

## 4. 冰凌五笔码表（`bingling`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.txt`
- **实现**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **行格式**：`编码\t词条`（按编码升序，常用于冰凌五笔挂接与自定义码表导入）。

---

## 5. 拼音加加（`jiajia`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.txt`
- **实现**：[`src/lib/formats/jiajia.ts`](../../src/lib/formats/jiajia.ts)
- **行格式**：`词条=编码` 或单字/短语扩展语法（如 `中国=zhongguo`），支持等号分隔解析与写出。

---

## 6. 紫光华宇拼音分类词库（`uwl`）

- **状态**：已支持导入（只读）
- **扩展名**：`.uwl`
- **实现**：[`src/lib/formats/ziguang-uwl.ts`](../../src/lib/formats/ziguang-uwl.ts)
- **范式**：`slm_pinyin`
- **二进制要点**：私有分页索引结构，内部使用独立声母表（24 项）+ 韵母表（36 项）解码 UTF-16LE 词条与词频。

---

## 7. 卡饭输入法备份（`kafan_wubi_bak` / `kafan_pinyin_bak`）

- **状态**：已支持导入（只读）
- **扩展名**：`.dict`
- **实现**：[`src/lib/formats/kafan.ts`](../../src/lib/formats/kafan.ts)
- **范式**：`user_memory`
- **说明**：卡饭输入法（原手心/独立衍生线）个人用户词库备份二进制，包含五笔与拼音两套子格式，内置 `KAFAN_PINYIN_LIST` 解码表。

---

## 参考资料与社区讨论

- `imewlconverter` 对应 Wiki：
  - 极点：https://github.com/studyzy/imewlconverter/wiki/Jidian
  - 小小：https://github.com/studyzy/imewlconverter/wiki/Xiaoxiao
  - 拼音加加：https://github.com/studyzy/imewlconverter/wiki/Pinyin_Jiajia
  - 紫光拼音：https://github.com/studyzy/imewlconverter/wiki/Ziguang_Pinyin
- `rose` 参考实现：`D:\Code\dictionary\rose\format\{jidian,xiaoxiao,duoduo,bingling,jiajia,ziguang_uwl,kafan}`
