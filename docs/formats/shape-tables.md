# 形码工具生态格式规范（多多 / 极点 / 小小 / 冰凌）

专门覆盖中文五笔与自研形码方案作者最常用的 4 家形码工具（5 种格式）。

## 一眼区分：4 家形码码表语法横向对比

| 格式 ID | 名称 | 扩展名 | 形态 | 行结构语法 | 同码多词策略 | 特殊头部 / 标志 | 导入 / 导出 |
|---|---|---|---|---|---|---|:-:|
| `duoduo` | 多多生成器码表 | `.txt` | 文本 | `词条\t编码[\t词频]` | 一词一行 | 支持 `#` 注释与 `$ddcmd` 提示 | ✅ / ✅ |
| `bingling` | 冰凌五笔码表 | `.txt` | 文本 | `编码\t词条` | 一词一行 | **列序与多多相反**（码在前、词在后） | ✅ / ✅ |
| `jidian` | 极点码表 | `.txt` | 文本 | `编码 词1 词2 词3` | **同码同行空格合并** | 支持 `~` / `^` 前缀标记，同行顺位即 `rank` | ✅ / ✅ |
| `jidian_mb` | 极点码表二进制 | `.mb` | 二进制 | `0x1B620` 起变长记录 | 顺序记录 | UTF-16LE 词面 + ASCII 码 | ✅ / ❌ |
| `xiaoxiao` | 小小输入法码表 | `.txt` | 文本 | 头部配置 + `[DATA]` + `编码 词1 词2` | **同码同行空格合并** | 往返保留 `[DATA]` 之前方案头 | ✅ / ✅ |

> [!TIP]
> **四家文本形码一眼分辨法**：
> - 用 **Tab** 分隔且**词在前** → `duoduo`（`中国\tkhlg`）
> - 用 **Tab** 分隔且**码在前** → `bingling`（`khlg\t中国`）
> - 用 **空格** 分隔、**码在前且同行可挂多个词**、无 `[DATA]` 头 → `jidian`（`khlg 中国 忠告`）
> - 开头有 `name=` / `[DATA]` 段头、正文同码同行 → `xiaoxiao`

---

## 1. 多多生成器码表（`duoduo`）

- **源码**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **样例**：
  ```text
  中	khk
  中国	khlg
  输入法	lwti
  ```
- **实现细节**：导出支持开关「输出第三列词频（`词\t码\t频`）」；导入时检测到 `$ddcmd(...)` 多多命令指令会在词源卡片提示 `notices`。

---

## 2. 极点码表（`jidian`）与二进制（`jidian_mb`）

- **文本源码**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **二进制源码**：[`src/lib/formats/mb.ts`](../../src/lib/formats/mb.ts)

### 文本样例（`jidian`）

```text
khk 中
khlg 中国 ~忠告
lwti 输入法
```

- **实现细节**：
  - 导入提取同行内顺序为 `rank`（1 起），并剥离记录 `~` / `^` 前缀标志至 `flags`。
  - 导出前先按同码的 `rank` 升序 / `frequency` 降序排好，再合并为同行输出。

### 二进制结构（`jidian_mb`）

- 词条区固定始于偏移 `0x1B620`。
- 每条记录：`uint8 codeLen`（遇 `0xFF` 跳过 1B 对齐填充）+ `uint8 wordSize` + 1B 保留 + ASCII `code` + UTF-16LE `word`。

---

## 3. 小小输入法码表（`xiaoxiao`）

- **源码**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)

### 文件样例

```text
name=五笔86
key=abcdefghijklmnopqrstuvwxyz
len=4
[DATA]
khk 中
khlg 中国 忠告
```

- **实现细节**：通过 `importDocument` / `exportDocument` 完整保存 `[DATA]` 之前头部配置，往返导出不丢方案头；正文导出同样按 `rank`/`frequency` 排序后再同码合并。

---

## 4. 冰凌五笔码表（`bingling`）

- **源码**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)
- **样例**：
  ```text
  khk	中
  khlg	中国
  ```

---

## 参考资料与社区讨论

- [studyzy/imewlconverter Wiki · Jidian（极点五笔/郑码）](https://github.com/studyzy/imewlconverter/wiki/Jidian)
- [studyzy/imewlconverter Wiki · Xiaoxiao（小小输入法）](https://github.com/studyzy/imewlconverter/wiki/Xiaoxiao)
- [nopdan/rose · `format/jidian`](https://github.com/nopdan/rose/tree/main/format/jidian) · [`format/jidian_mb`](https://github.com/nopdan/rose/tree/main/format/jidian_mb)
- [小小输入法（yong）官网与码表规范](https://yong.dgod.net/)
