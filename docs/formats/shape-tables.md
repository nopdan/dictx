# 形码与码表工具生态格式规范（多多 / 极点 / 小小 / 冰凌）

专门覆盖中文五笔与自研形码方案作者最常用的 4 家独立码表工具（5 种格式）。

## 一眼区分：4 家形码码表语法横向对比

| 格式 ID | 名称 | 扩展名 | 形态 | 行结构语法 | 同码多词策略 | 特殊头部 / 编码 | 导入 / 导出 | 验真等级 |
|---|---|---|---|---|---|---|:-:|:-:|-|
| `duoduo_txt` | 多多生成器码表 | `.txt` | 文本 | `词条\t编码[\t词频]` | 一词一行 | 支持 `#` 注释与 `$ddcmd` 提示 | ✅ / ✅ | **L3** |
| `bingling_txt` | 冰凌五笔码表 | `.txt` | 文本 | `[CODETABLE]` + `编码\t词条` | 一词一行 | **UTF-16LE / CRLF**，必须含 `[CODETABLE]` 段头 | ✅ / ✅ | **L3** |
| `jidian_txt` | 极点码表 | `.txt` | 文本 | `编码 词1 词2 词3` | **同码同行空格合并** | UTF-16LE，`~` / `^` 前缀标记，同行顺位即 `rank` | ✅ / ✅ | **L3** |
| `jidian_mb` | 极点码表二进制 | `.mb` | 二进制 | `0x1B620` 起变长记录 | 顺序记录 | UTF-16LE 词面 + ASCII 码 | ✅ / ❌ | **L3** |
| `xiaoxiao_txt` | 小小输入法码表 | `.txt` | 文本 | 头部配置 + `[DATA]` + `编码 词1 词2` | **同码同行空格合并** | UTF-8 BOM，往返保留 `[DATA]` 之前方案头 | ✅ / ✅ | **L3** |

> [!TIP]
> **四家文本形码一眼分辨法**：
> - 用 **Tab** 分隔且**词在前** → `duoduo_txt`（`中国\tkhlg`）
> - 开头有 `[CODETABLE]` 且用 **Tab** 分隔、**码在前** → `bingling_txt`（`khlg\t中国`）
> - 用 **空格** 分隔、**码在前且同行可挂多个词**、无 `[DATA]` 头 → `jidian_txt`（`khlg 中国 忠告`）
> - 开头有 `name=` / `[DATA]` 段头、正文同码同行 → `xiaoxiao_txt`

---

## 1. 多多生成器码表（`duoduo_txt`）

- **源码**：[`src/lib/formats/shape/duoduo.ts`](../../src/lib/formats/shape/duoduo.ts)
- **真实样本**：[`tests/fixtures/duoduo_txt.txt`](../../tests/fixtures/duoduo_txt.txt)
- **样例**：
  ```text
  中	khk
  中国	khlg
  输入法	lwti
  ```
- **实现细节**：导出支持开关「输出第三列词频（`词\t码\t频`）」；导入时检测到 `$ddcmd(...)` 多多命令指令会在词源卡片提示 `notices`。

---

## 2. 极点码表（`jidian_txt`）与二进制（`jidian_mb`）

- **源码**：[`src/lib/formats/shape/jidian-txt.ts`](../../src/lib/formats/shape/jidian-txt.ts) · [`src/lib/formats/shape/jidian-mb.ts`](../../src/lib/formats/shape/jidian-mb.ts)
- **真实样本**：[`tests/fixtures/jidian_mb.mb`](../../tests/fixtures/jidian_mb.mb)（`212933` 条，与 `imewlconverter jdmb` 100% 词集重合）
- **文本样例（`jidian_txt`，默认 UTF-16LE / CRLF）**：
  ```text
  khk 中
  khlg 中国 ~忠告
  lwti 输入法
  ```
- **实现细节**：导入提取同行顺位为 `rank`（1 起），剥离记录 `~` / `^` 前缀标志至 `flags`；导出按 `rank` 升序 / `frequency` 降序排列后再合并同行。`jidian_mb` 数据区固定始于 `0x1B620`。

---

## 3. 小小输入法码表（`xiaoxiao_txt`）

- **源码**：[`src/lib/formats/shape/xiaoxiao.ts`](../../src/lib/formats/shape/xiaoxiao.ts)
- **默认物理编码**：UTF-8 BOM / LF（兼容默认 GB18030 读取的旧版工具与 `imewlconverter xiaoxiao`）
- **实现细节**：通过 `importDocument` / `exportDocument` 完整保留 `[DATA]` 之前头部配置，往返导出不丢方案头；正文同码合并。

---

## 4. 冰凌五笔码表（`bingling_txt`）

- **源码**：[`src/lib/formats/shape/bingling.ts`](../../src/lib/formats/shape/bingling.ts)
- **默认物理编码**：UTF-16LE / CRLF，导出自动按编码字典序排序并在首行写入 `[CODETABLE]`（确保冰凌客户端与 `rose:bingling` 100% 无损读回）。
- **样例**：
  ```text
  [CODETABLE]
  a	工
  khlg	中国
  ```

---

## 参考资料

- [studyzy/imewlconverter Wiki · Jidian](https://github.com/studyzy/imewlconverter/wiki/Jidian) · [Xiaoxiao](https://github.com/studyzy/imewlconverter/wiki/Xiaoxiao)
- [studyzy/imewlconverter · `Jidian/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/Jidian) · [`JidianMBDict/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/JidianMBDict) · [`Xiaoxiao/`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/Xiaoxiao)
- [nopdan/rose · `format/jidian_mb`](https://github.com/nopdan/rose/tree/main/format/jidian_mb) · [`format/custom_text`](https://github.com/nopdan/rose/tree/main/format/custom_text)
