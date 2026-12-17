# 搜狗输入法家族格式规范

覆盖搜狗拼音细胞词库 `.scel`、个人词库备份 `.bin`、拼音文本 `.txt` 及用户自定义短语文本。

## 一眼区分：搜狗家族 4 种格式对比

| 格式 ID | 名称 | 扩展名 | 形态 | 编码 / 分隔符 | 排序权重机制 | 导入 / 导出 | 何时选用 |
|---|---|---|---|---|---|:-:|---|
| `scel` | 搜狗细胞词库 | `.scel` | 二进制 | 413 音节表（`lue/nue`） | 正序 uint16 词频 | ✅ / ✅ | 行业专业词库互转，含主区/短语区/黑名单三分区 |
| `sogou_bak` | 搜狗拼音备份 | `.bin` | 二进制 | 413 音节表 | 正序词频 | ✅ / ❌ | 提取搜狗个人词库备份（v2 加密版 + v3 SGPU 版） |
| `sogou_txt` | 搜狗拼音文本 | `.txt` | 文本 | `'zhong'guo`（前导撇号） | 文件行序 | ✅ / ✅ | 搜狗「导出纯文本词库」互转 |
| `user_phrase` | 用户自定义短语 | `.txt`, `.ini` | 文本 | 无分隔缩写（`zg`） | **`rank` 候选位** | ✅ / ✅ | 搜狗「自定义短语设置」导出/导入（支持动态宏） |

> [!IMPORTANT]
> **容易与 QQ 短语搞混的语法细节**：
> - **搜狗自定义短语（`user_phrase`）**：`编码,候位=词条`（**逗号在前，等号在后**，如 `zg,1=中国`）
> - **QQ 自定义短语（`qqdy`，见 [qq.md](qq.md)）**：`编码=候位,词条`（**等号在前，逗号在后**，如 `zg=1,中国`）

---

## 1. 搜狗细胞词库（`scel`）

- **源码**：[`src/lib/formats/scel.ts`](../../src/lib/formats/scel.ts)
- **魔数**：`40 15 00 00 44 43 53 01`（或 `40 15 00 00 45 43 53 01`）

### 二进制结构（三分区 + 元数据 + 魔改 MD5）

| 偏移 | 说明 |
|---|---|
| `0x00..0x0B` | 魔数 + 版本头 |
| `0x10..0x1F` | **搜狗魔改 MD5 校验区**（覆盖 `0x1540..EOF` 全部字节） |
| `0x74..0x7F` | `deltblOffset` / `deltblSize`：**黑名单（屏蔽词）分区** |
| `0x130` / `0x338` / `0x540` / `0xD40` | 词库名 / 分类 / 描述 / 示例词（UTF-16LE，支持无损 Round-Trip） |
| `0x1540` | 拼音表头（`9D 01 00 00` = 413 个音节） |
| `0x2628` | **主词库区（`main`）**：同音词块 + `pyIndex[]` + UTF-16LE 词面 + uint16 词频 |
| 主区之后 | **原生短语区（`phrase`）**：存放英文、混排或非标准音节触发词 |
| `deltblOffset` | **黑名单区（`blacklist`）**：可在词源卡片中一键切换为「排除表」生效 |

### 关键坑点

1. **`lve/nve → lue/nue`**：搜狗 413 音节表使用 `lue` / `nue`（见 [`commit dea5ada`](https://github.com/studyzy/imewlconverter/commit/dea5ada)），必须归一化后再查表。
2. **禁止表外音节静默落回 `0 ('a')`**：`dictx` 通过严格 `resolveSogouPinyinIndex` 校验，遇到表外音节默认自动分流到**原生短语区**（或按导出选项严格跳过），不再把英文/异常词静默写成 `a a a`。
3. **二进制直出防 BOM 损坏**：参考 [studyzy/imewlconverter#433](https://github.com/studyzy/imewlconverter/issues/433)，`.scel` 必须以原始 `Uint8Array` 写出，绝不经过文本编码器。

---

## 2. 搜狗拼音备份（`sogou_bak`）

- **源码**：[`src/lib/formats/sogou-bak.ts`](../../src/lib/formats/sogou-bak.ts)
- **魔数**：v3 版为 ASCII `SGPU`；v2 版为旧加密头
- **为何只读**：不同版本搜狗客户端对个人备份加密容器和头部校验较为敏感，`dictx` 专注安全无损提取；如需回导搜狗，请导出 `.scel`、`sogou_txt` 或 `user_phrase`。

---

## 3. 搜狗拼音文本（`sogou_txt`）与自定义短语（`user_phrase`）

- **源码**：[`src/lib/formats/presets.ts`](../../src/lib/formats/presets.ts)

### 文件样例

```text
# sogou_txt（搜狗拼音文本）
'zhong'guo 中国
'shu'ru'fa 输入法

# user_phrase（搜狗用户自定义短语）
zg,1=中国
dt,1=$year-$month-$day
```

---

## 参考资料与社区讨论

- [studyzy/imewlconverter Wiki · Sougou_Pinyin](https://github.com/studyzy/imewlconverter/wiki/Sougou_Pinyin)
- [nopdan/rose · `format/sogou_scel`](https://github.com/nopdan/rose/tree/main/format/sogou_scel) · [`format/sogou_bak`](https://github.com/nopdan/rose/tree/main/format/sogou_bak)
- 相关 Issues 与提交：
  - [studyzy/imewlconverter#433（SCEL 导出二进制流与 BOM 陷阱）](https://github.com/studyzy/imewlconverter/issues/433)
  - [studyzy/imewlconverter commit `dea5ada`（SCEL 413 音节 `lue/nue` 规范）](https://github.com/studyzy/imewlconverter/commit/dea5ada)
  - [studyzy/imewlconverter commit `632c351`（明确区分搜狗用户自定义短语与 QQ 短语）](https://github.com/studyzy/imewlconverter/commit/632c351)
