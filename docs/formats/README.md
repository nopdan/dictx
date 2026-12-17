# dictx 词库格式规范与维护知识库

本目录按**输入法生态 / 厂商**维护 `dictx` 全部词库格式的底层协议、边界坑点、实现映射与社区参考资料，作为 `src/lib/formats/` 与 `specs.ts` 的唯一长期知识源。

> 页面实时能力矩阵由 [`src/lib/formats/specs.ts`](../../src/lib/formats/specs.ts) 自动渲染（访问 `/formats`）。修改任意格式的读写语义、默认编码、排序权重或限制时，请同步更新对应的生态文档与 `specs.ts`。

## 文档目录（按输入法生态分组）

| 文档 | 覆盖生态 | 已支持格式数 | 规划/调研中 |
|---|---|---:|---|
| [rime.md](rime.md) | Rime / 中州韵 / 小狼毫 / 鼠须管 / 同文 / 仓 | 5（+短语预置） | — |
| [microsoft.md](microsoft.md) | Windows 微软五笔 / 微软拼音短语 / 微软自学习 | 3 | `mspy_udl` 导出 |
| [sogou.md](sogou.md) | 搜狗拼音（细胞 / 备份 / 文本 / 用户自定义短语） | 4 | — |
| [baidu.md](baidu.md) | 百度拼音（PC / 手机 / 加密备份 / 自定义方案） | 6 | `bcd` 导出 |
| [qq.md](qq.md) | QQ 拼音（细胞 / 分类 / 文本 / 自定义短语） | 3 | `qqdy` |
| [linux-fcitx.md](linux-fcitx.md) | Linux Fcitx4 / Fcitx5 / LibIME | 2 | `libimebin`、`libime` 权重修正 |
| [mobile-apple.md](mobile-apple.md) | Gboard / Apple plist / 谷歌拼音 / 落格 | 3 | `gboardbin`、`logcg` |
| [shape-legacy.md](shape-legacy.md) | 多多 / 极点 / 小小 / 冰凌 / 拼音加加 / 紫光 / 卡饭 | 9 | — |
| [generic.md](generic.md) | 纯词组 / CSV / JSON / 自定义纯文本模板 | 4 | — |
| [emerging.md](emerging.md) | 新兴输入法调研（微信 WeType / 豆包 / 水杉 / 手心 / 讯飞 / 闭环评估） | 0 | `doubao`、`wetype`、`sspy`、`sxpy`、`ifly` |

> 注：以上合计精确对应 [`src/lib/formats/registry.ts`](../../src/lib/formats/registry.ts) 中已注册的 **39 种格式**（`rime_phrase` 为 `custom_text` 内置预置模板）。

## 39 种已支持格式速查

| 生态 | 格式 ID | 名称 | 扩展名 | 导入 | 导出 | 实现文件 |
|---|---|---|---|:-:|:-:|---|
| Rime | `rime_pinyin` | Rime 拼音词库 | `.dict.yaml` | ✅ | ✅ | [`rime.ts`](../../src/lib/formats/rime.ts) |
| Rime | `rime_wubi` | Rime 五笔/形码词库 | `.dict.yaml` | ✅ | ✅ | [`rime.ts`](../../src/lib/formats/rime.ts) |
| Rime | `rime_userdb` | Rime 用户词典 (UserDb) | `.userdb.txt` | ✅ | ✅ | [`rime-userdb.ts`](../../src/lib/formats/rime-userdb.ts) |
| Rime | `rime_table_pinyin` | Rime 二进制表（拼音） | `.table.bin` | ✅ | — | [`rime-table.ts`](../../src/lib/formats/rime-table.ts) |
| Rime | `rime_table_wubi` | Rime 二进制表（五笔/形码） | `.table.bin` | ✅ | — | [`rime-table.ts`](../../src/lib/formats/rime-table.ts) |
| 微软 | `mswb_lex` | 微软五笔词典 | `.lex` | ✅ | ✅ | [`mswb-lex.ts`](../../src/lib/formats/mswb-lex.ts) |
| 微软 | `msudp` | 微软自定义短语 | `.dat` | ✅ | ✅ | [`msudp.ts`](../../src/lib/formats/msudp.ts) |
| 微软 | `mspy_udl` | 微软拼音自学习词汇 | `.dat` | ✅ | — | [`mspy-udl.ts`](../../src/lib/formats/mspy-udl.ts) |
| 搜狗 | `scel` | 搜狗细胞词库 | `.scel` | ✅ | ✅ | [`scel.ts`](../../src/lib/formats/scel.ts) |
| 搜狗 | `sogou_bak` | 搜狗拼音备份 | `.bin` | ✅ | — | [`sogou-bak.ts`](../../src/lib/formats/sogou-bak.ts) |
| 搜狗 | `sogou_txt` | 搜狗拼音文本 | `.txt` | ✅ | ✅ | [`presets.ts`](../../src/lib/formats/presets.ts) |
| 搜狗 | `user_phrase` | 用户自定义短语 | `.txt` | ✅ | ✅ | [`presets.ts`](../../src/lib/formats/presets.ts) |
| 百度 | `bdict` | 百度分类词库 | `.bdict` | ✅ | — | [`baidu-bdict.ts`](../../src/lib/formats/baidu-bdict.ts) |
| 百度 | `bcd` | 百度分类词库（手机） | `.bcd` | ✅ | — | [`baidu-bdict.ts`](../../src/lib/formats/baidu-bdict.ts) |
| 百度 | `baidu_bak` | 百度输入法词库备份 | `.bin` | ✅ | — | [`baidu-bak.ts`](../../src/lib/formats/baidu-bak.ts) |
| 百度 | `def` | 百度手机自定义方案 | `.def` | ✅ | ✅ | [`baidu-def.ts`](../../src/lib/formats/baidu-def.ts) |
| 百度 | `baidu_txt` | 百度拼音文本 | `.txt` | ✅ | ✅ | [`presets.ts`](../../src/lib/formats/presets.ts) |
| 百度 | `baidu_shouji` | 百度手机码表 | `.txt` | ✅ | ✅ | [`presets.ts`](../../src/lib/formats/presets.ts) |
| QQ | `qcel` | QQ 拼音细胞词库 | `.qcel` | ✅ | ✅ | [`scel.ts`](../../src/lib/formats/scel.ts) |
| QQ | `qpyd` | QQ 拼音分类词库 | `.qpyd` | ✅ | — | [`qq-qpyd.ts`](../../src/lib/formats/qq-qpyd.ts) |
| QQ | `qq_txt` | QQ 拼音文本 | `.txt` | ✅ | ✅ | [`presets.ts`](../../src/lib/formats/presets.ts) |
| Fcitx | `libime` | Fcitx5 / LibIME 拼音 | `.txt` | ✅ | ✅ | [`libime.ts`](../../src/lib/formats/libime.ts) |
| Fcitx | `fcitx4_mb` | Fcitx4 码表二进制 | `.mb` | ✅ | — | [`mb.ts`](../../src/lib/formats/mb.ts) |
| 移动/Apple | `gboard` | Gboard 个人字典 | `.zip` | ✅ | ✅ | [`gboard.ts`](../../src/lib/formats/gboard.ts) |
| 移动/Apple | `mac_plist` | Apple 文本替换 (plist) | `.plist` | ✅ | ✅ | [`mac-plist.ts`](../../src/lib/formats/mac-plist.ts) |
| 移动/Apple | `google_txt` | 谷歌拼音文本 | `.txt` | ✅ | ✅ | [`presets.ts`](../../src/lib/formats/presets.ts) |
| 形码/经典 | `duoduo` | 多多生成器码表 | `.txt` | ✅ | ✅ | [`presets.ts`](../../src/lib/formats/presets.ts) |
| 形码/经典 | `jidian` | 极点码表 | `.txt` | ✅ | ✅ | [`presets.ts`](../../src/lib/formats/presets.ts) |
| 形码/经典 | `jidian_mb` | 极点码表二进制 | `.mb` | ✅ | — | [`mb.ts`](../../src/lib/formats/mb.ts) |
| 形码/经典 | `xiaoxiao` | 小小输入法码表 | `.txt` | ✅ | ✅ | [`presets.ts`](../../src/lib/formats/presets.ts) |
| 形码/经典 | `bingling` | 冰凌五笔码表 | `.txt` | ✅ | ✅ | [`presets.ts`](../../src/lib/formats/presets.ts) |
| 形码/经典 | `jiajia` | 拼音加加 | `.txt` | ✅ | ✅ | [`jiajia.ts`](../../src/lib/formats/jiajia.ts) |
| 形码/经典 | `uwl` | 紫光华宇拼音词库 | `.uwl` | ✅ | — | [`ziguang-uwl.ts`](../../src/lib/formats/ziguang-uwl.ts) |
| 形码/经典 | `kafan_wubi_bak` | 卡饭五笔备份 | `.dict` | ✅ | — | [`kafan.ts`](../../src/lib/formats/kafan.ts) |
| 形码/经典 | `kafan_pinyin_bak` | 卡饭拼音备份 | `.dict` | ✅ | — | [`kafan.ts`](../../src/lib/formats/kafan.ts) |
| 通用 | `words` | 纯词组 | `.txt` | ✅ | ✅ | [`presets.ts`](../../src/lib/formats/presets.ts) |
| 通用 | `csv` | CSV 表格 | `.csv` | ✅ | ✅ | [`presets.ts`](../../src/lib/formats/presets.ts) |
| 通用 | `json` | JSON 数据 | `.json` | ✅ | ✅ | [`presets.ts`](../../src/lib/formats/presets.ts) |
| 通用 | `custom_text` | 自定义纯文本 / 模板 | `.txt`, `.tsv` | ✅ | ✅ | [`custom-text.ts`](../../src/lib/formats/custom-text.ts) |

## 新增 / 修改格式维护检查清单

1. **契约先行**：在 [`src/lib/formats/specs.ts`](../../src/lib/formats/specs.ts) 补全 `FormatSpec`（`paradigm`、`codeSpec`、`orderSpec`、`ioDefaults`、`sections`、`capabilities`），让格式联动（`format-link.ts`）、导出前体检（`preflight.ts`）和 `/formats` 页面自动感知。
2. **明确排序与权重方向**：务必核实是「正序词频（越大越前）」、「倒序优先级（越小越前，如 `mswb_lex` / `logcg`）」、「候选坑位 `rank`（1 优先）」还是「对数浮点权重（如 `libime`）」，绝不把原始整数词频直接写入异构引擎。
3. **核对 `ü` 音节规范**：区分使用 `lue/nue`（搜狗 `.scel` 413 音节表、微软自学习 `mspy_udl`）还是 `lve/nve`（Fcitx5 `libime`、`sgpybin`）。
4. **补充回归测试**：在 [`tests/formats.test.ts`](../../tests/formats.test.ts) 中加入二进制/文本 Round-Trip 校验（含边界字段、魔数、校验和或真实样本断言）。
5. **同步知识库文档**：在本目录对应的生态文档中记录文件头、偏移、坑点以及上游参考链接/Issue。

## 核心上游参考项目

- **深蓝词库转换 (`studyzy/imewlconverter`)**：https://github.com/studyzy/imewlconverter（Wiki：https://github.com/studyzy/imewlconverter/wiki）
- **蔷薇词库转换 (`nopdan/rose`)**：https://github.com/nopdan/rose
- **五笔词库助手 (`aardio/wubi-lex`)**：https://github.com/aardio/wubi-lex
- **Rime 输入法引擎 (`rime/librime`)**：https://github.com/rime/librime
- **Fcitx5 LibIME (`fcitx/libime`)**：https://github.com/fcitx/libime
