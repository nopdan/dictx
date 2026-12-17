# 微信输入法（WeType）生态格式规范

覆盖微信输入法（WeType）Windows 与 macOS 桌面端的个人自学习 LevelDB 词库（1 种格式，同时支持 Win / macOS 双平台变体）。

## 格式总览

| 格式 ID | 名称 | 载体形态 | 底层技术 | 导入 / 导出 | 验真等级 | 浏览器使用方式 |
|---|---|---|---|:-:|:-:|-|
| `wetype_leveldb` | 微信输入法个人词库 | LevelDB 目录（`v5/<id>`）或 `.zip` | SSTable + WAL + Snappy + CRC32C + 值偏移 `-6` | ✅ / ✅ | **L3** | 直接拖入账户文件夹或 `.zip` / 导出 Win/macOS `.zip` |

---

## 微信输入法个人词库（`wetype_leveldb`）

- **源码**：
  - 插件入口：[`src/lib/formats/wetype/leveldb.ts`](../../src/lib/formats/wetype/leveldb.ts)
  - 通用编解码器：[`leveldb.ts`](../../src/lib/formats/core/codecs/leveldb.ts)（SSTable + WAL）、[`snappy.ts`](../../src/lib/formats/core/codecs/snappy.ts)、[`crc32c.ts`](../../src/lib/formats/core/codecs/crc32c.ts)
  - 文件夹拖拽打包桥接：[`src/lib/drop-files.ts`](../../src/lib/drop-files.ts)
- **测试**：[`tests/formats/wetype.test.ts`](../../tests/formats/wetype.test.ts)

### Windows 与 macOS 目录及键布局差异

| 维度 | Windows | macOS |
|---|---|---|
| 数据根目录 | `%USERPROFILE%\AppData\LocalLow\TENCENT\WeType` | `~/Library/Application Support/WeType` |
| 用户词库目录 | `DictDir2/v5/<account_id>` | `userDict/v5/<dbid>` |
| 中文键结构 | `!u_d_v_p!<拼音>\x01<词>\x01<7B>` | `!u_d_v_p!<拼音>\x01<词>` |
| 词频位置 | 键末尾 7B：`[u8 频次][u32 词条ID][u16 pad=0]` | value 第 2 字节（u8）+ 首选键 `!v2u!<拼音>`（u32） |
| 英文键结构 | `!en_fe!<word>`、`!env2!` | `!en_fe!<word>` |

### 核心坑点与实现细节

1. **剥尾顺序不可错**：Windows 键末尾 7 字节内部可能出现 `0x01`，必须**先固定剥掉末尾 7B，再按 `\x01` 切分拼音与词条**。
2. **值混淆与校验**：所有值字节 = `(明文 + 6) mod 256`（解码减 6）；解密后固定 8B 尾部 `[(len - 14) & 0xFF][FA FA FA][54 9F 54 9F]`。
3. **纯浏览器交互方式**：
   - 导入：直接把本地 `v5/<account_id>` 文件夹拖入 `dictx` 拖拽区（自动在内存打包为 LevelDB ZIP 并识别为 `wetype_leveldb`），或直接拖入 `.zip` 压缩包。
   - 导出：可在右侧导出面板选择目标平台（Windows `DictDir2/v5` / macOS `userDict/v5`），生成含 `CURRENT` / `MANIFEST-000001` / `000003.log` / `LOCK` 的标准 LevelDB `.zip`。
4. **手机端 `.backup` 说明**：微信输入法手机端 `.backup` 为全量加密备份包，强版本耦合且无稳定跨版本规范，当前不在支持范围内。
5. **第三方交叉验真（L3）**：`pnpm verify:interop` 已验证 `dictx` 导出的 Windows 与 macOS 两套 LevelDB 目录均可被 [imewlconverter `wetype`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/WeType) 100% 完整读回词面与拼音。

---

## 参考资料与社区讨论

- [studyzy/imewlconverter#287（微信输入法词库需求讨论）](https://github.com/studyzy/imewlconverter/issues/287) · [#438](https://github.com/studyzy/imewlconverter/issues/438)
- [studyzy/imewlconverter · `WeType/` 实现](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/WeType) · [`commit 8ee0c9b`](https://github.com/studyzy/imewlconverter/commit/8ee0c9b69eefa314546c3e46bfef39fb3bb74dc4)
- [studyzy/imewlconverter · `2026-12-15-wetype-format-design.md` 设计文档](https://github.com/studyzy/imewlconverter/blob/master/docs/plans/2026-12-15-wetype-format-design.md)
- [Glory0707/wetype-dict-format（Windows 逆向笔记与 Python 工具）](https://github.com/Glory0707/wetype-dict-format)
- [taxueseek/ime-lexicon（豆包/微信个人词库底层工具）](https://github.com/taxueseek/ime-lexicon)
