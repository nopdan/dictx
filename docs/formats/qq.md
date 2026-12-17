# QQ 输入法家族格式规范

覆盖 QQ 拼音新版细胞词库 `.qcel`、旧版压缩分类词库 `.qpyd`、文本词库 `.txt` 以及规划中的 QQ 自定义短语 `.ini`（`qqdy`）。

---

## 1. QQ 拼音细胞词库（`qcel`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.qcel`
- **实现**：[`src/lib/formats/scel.ts`](../../src/lib/formats/scel.ts)
- **范式**：`slm_pinyin`

### 结构说明

QQ 拼音 v6 及以上版本由搜狗团队接手维护，`.qcel` 与搜狗 `.scel` 共享完全相同的底层二进制容器（含 413 音节表、`lve/nve → lue/nue` 规范、主区/短语区/黑名单三分区及魔改 MD5 校验），详细字节布局见 [sogou.md](sogou.md)。

---

## 2. QQ 拼音分类词库（`qpyd`）

- **状态**：已支持导入（只读）
- **扩展名**：`.qpyd`
- **实现**：[`src/lib/formats/qq-qpyd.ts`](../../src/lib/formats/qq-qpyd.ts)
- **范式**：`slm_pinyin`
- **魔数**：`09 A6 1E 7D` 或 `99 09 EB AC`

### 二进制布局

- `0x38`: `uint32 zipOffset`（zlib 压缩体起始偏移）
- `0x3C`: `uint32 zipSize`
- `0x44`: `uint32 entryCount`
- 解压后（浏览器端由 `fflate.unzlibSync` 解压）：
  - 前 `entryCount * 10` 字节为 10 字节定长索引表：`uint8 codeLen` + `uint8 wordByteLen` + 4B 保留 + `uint32 offset`。
  - 跳转至 `offset` 读取 `codeLen` 字节 ASCII 撇号拼音 + `wordByteLen` 字节 UTF-16LE 词面。
- **为何只读**：`.qpyd` 属于 QQ 拼音 v6 之前的历史格式，新版均已迁移至 `.qcel`。

---

## 3. QQ 拼音文本（`qq_txt`）

- **状态**：已支持导入 + 导出
- **扩展名**：`.txt`
- **实现**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **行格式**：`zhong'guo 中国 100`（撇号分隔音节 + 空格 + 词条 + 可选空格词频）

---

## 4. 规划中：QQ 输入法自定义短语（`qqdy`）

- **状态**：规划新增（导入 + 导出）
- **扩展名**：`.ini`
- **默认物理编码**：UTF-16LE / CRLF
- **行格式**：`编码=排序位置,词语`（如 `slckzh=1,深蓝词库转换`）
- **关键坑点**：
  - **注意与搜狗短语的区别**：搜狗是 `编码,候位=词语`，QQ 是 `编码=候位,词语`，等号和逗号顺序相反！
  - 词语中允许包含逗号及 QQ 的 `$(...)` 日期/时间宏。
  - 形如 `编码=$[...]` 的行是 QQ 内置符号集定义（如 `zzbd=$[　、。…]`），导入时必须跳过。

---

## 参考资料与社区讨论

- `imewlconverter` QQ 拼音 Wiki：https://github.com/studyzy/imewlconverter/wiki/QQ_Pinyin_Win
- `imewlconverter` commit `429072b`（新增 `qqdy` 导入/导出，`src/ImeWlConverter.Formats/QQPhrase/`）
- `rose` QQ 格式参考：`D:\Code\dictionary\rose\format\qq_qpyd`
