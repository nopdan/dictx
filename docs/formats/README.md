# dictx 词库格式规范与维护知识库

本目录按**输入法生态 / 厂商**独立维护 `dictx` 全部词库格式的底层协议、文件样例、易混区分、已知坑点与上游参考链接。

> 实时渲染的交互式能力矩阵位于应用内 `/formats` 页面，由 [`src/lib/formats/specs.ts`](../../src/lib/formats/specs.ts) 驱动。修改任何格式实现时，请同步更新对应的生态文档与 `specs.ts`。

## 按生态快速导航（11 份专题）

| 专题文档 | 覆盖生态 | 已支持 | 规划 / 升级中 | 核心特征 |
|---|---|---:|---|---|
| [rime.md](rime.md) | Rime（小狼毫 / 鼠须管 / 中州韵 / 同文 / 仓） | 5 | — | YAML 头 + Tab 正文、UserDb 衰减墓碑、WASM 反编译 |
| [microsoft.md](microsoft.md) | Windows 微软五笔 / 微软拼音 | 3 | `mspy_udl` 导出 | 魔数区分 `.lex`/`.dat`、倒序优先级、`1..9` 坑位 |
| [sogou.md](sogou.md) | 搜狗拼音 | 4 | — | `.scel` 三分区 + 魔改 MD5、`code,rank=word` 短语 |
| [baidu.md](baidu.md) | 百度拼音（PC / 手机） | 6 | `bcd` 导出 | 声韵母双字节表、变体 Base64 备份、`.def` 首字母索引 |
| [qq.md](qq.md) | QQ 拼音 | 3 | `qqdy` | `.qcel` 同构 `.scel`、zlib `.qpyd`、`code=rank,word` 短语 |
| [linux-fcitx.md](linux-fcitx.md) | Linux Fcitx4 / Fcitx5 / LibIME | 2 | `libimebin`、[#436](https://github.com/studyzy/imewlconverter/issues/436) 权重 | 对数浮点权重、`lve/nve`、无 BOM、Zstd Trie |
| [mobile-apple.md](mobile-apple.md) | Gboard / Apple / 谷歌 / 落格 | 3 | `gboardbin`、`logcg` | 逐条 `locale`、XML plist 去重、落格倒序权重 |
| [shape-tables.md](shape-tables.md) | 形码工具（多多 / 极点 / 小小 / 冰凌） | 5 | — | 同码同行合并 vs 单行词码、`[DATA]` 方案头 |
| [legacy-pinyin.md](legacy-pinyin.md) | 经典与小众拼音（加加 / 紫光 / 卡饭） | 4 | — | 等号语法、分页 `.uwl`、卡饭备份 `.dict` |
| [generic.md](generic.md) | 通用交换与自定义模板 | 4 | — | 纯词表、RFC CSV、JSON、可视化行模板 |
| [emerging.md](emerging.md) | 新兴输入法调研（豆包 / 微信 / 水杉 / 手心 / 讯飞） | 0 | `doubao`、`wetype` 等 | `usr.dat` 变长容器、LevelDB 目录/ZIP、闭环评估 |

> 合计精确对应 [`src/lib/formats/registry.ts`](../../src/lib/formats/registry.ts) 中已注册的 **39 种格式**（`rime_phrase` 为 `custom_text` 内置预置模板）。

## 跨生态核心差异速查（最易踩坑的 3 个维度）

### 1. 排序与权重方向（切忌直接透传原始数值）

| 权重机制 | 含义 | 代表格式 | 典型数值示例 |
|---|---|---|---|
| **正序词频**（越大越前） | 上屏次数 / 语料频次 | `scel`、`qcel`、`rime_pinyin`、`google_txt`、`baidu_txt` | `98000` > `54000` > `100` |
| **倒序优先级**（越小越前） | 引擎内部排位权值 | `mswb_lex`、`logcg`（规划） | `mswb_lex`: `3916` 优先于 `60000`；`logcg`: `0` 最高 |
| **候选坑位 `rank`**（1 优先） | 指定词条落在第几位候选 | `msudp`（`1..9`）、`user_phrase`、`qqdy`（规划）、`def`（`=rank`） | `1`（首选）> `2`（次选） |
| **对数浮点得分** | 叠加到语言模型的 log 分数 | `libime`、`libimebin`（规划） | `-6.0 ~ +6.0`（`0.0` 为基准，不能写大整数！） |
| **次数 + 衰减 + 时间** | 动态用户记忆快照 | `rime_userdb`（`c/d/t`）、`wetype`（规划） | `c=12 d=0.85 t=1024`（`c<=0` 为已删除墓碑） |
| **文件行序** | 无权重字段，按行序决定 | `gboard`、`mac_plist`、`jidian`（同行顺位） | 先出现者靠前 |

### 2. `ü` 音节表示规范差异

| 规范 | 写法 | 代表格式 |
|---|---|---|
| **`lue` / `nue`** | `ü` 在 `l/n` 后按官方表写 `u`（或需转换） | `scel`、`qcel`、`mspy_udl`（见 [`dea5ada`](https://github.com/studyzy/imewlconverter/commit/dea5ada)）、`gboardbin`（见 [`4499eaf`](https://github.com/studyzy/imewlconverter/commit/4499eaf)） |
| **`lve` / `nve`** | 统一用 `v` 区分 `u` 与 `ü` | `libime`、`sogou_bak` / `sgpybin`、`rime_pinyin`（常见方案） |

### 3. 常见同名/易混扩展名辨析

| 扩展名 | 实际可能对应的不同格式 | 准确区分方法（`sniff` 依据） |
|---|---|---|
| `.dat` | `msudp`（微软短语） vs `mspy_udl`（微软自学习） vs `doubao`（豆包 `usr.dat`） | 看魔数：`mschxudp` 为短语；`0x2400` 定长 60B 槽位为自学习；64B 头 `DictIdUser=12001` 为豆包 |
| `.lex` | `mswb_lex`（微软五笔） vs `msudp`（部分微软拼音短语也叫 `ChsPinyinUDP.lex`） | 看前 8B：`imscwubi` 为五笔词典，`mschxudp` 为自定义短语 |
| `.bin` | `sogou_bak`（搜狗备份） vs `baidu_bak`（百度加密备份） vs `.table.bin`（Rime） | 看魔数：`SGPU` 为搜狗 v3；`Rime::Table/` 为 Rime；自定义 Base64 行为百度备份 |
| `.mb` | `jidian_mb`（极点） vs `fcitx4_mb`（Fcitx4） | 看头字节与体积：极点数据区固定在 `0x1B620` 之后；Fcitx4 头部结构与前缀明显不同 |
| `.ini` / `.txt` | `user_phrase`（搜狗 `码,位=词`） vs `qqdy`（QQ `码=位,词`） | 看 `=` 与 `,` 相对顺序（搜狗逗号在前，QQ 等号在前） |

## 新增 / 维护格式检查清单

1. **契约先行**：先在 [`src/lib/formats/specs.ts`](../../src/lib/formats/specs.ts) 补全 `FormatSpec`（范式、编码规则、排序机制、默认编码/换行、逻辑分区、只读原因）。
2. **确认权重方向与 `ü` 规范**：严格对照上表，避免直接透传不兼容词频或音节表越界。
3. **补齐测试**：在 [`tests/formats.test.ts`](../../tests/formats.test.ts) 增加导入/导出 Round-Trip 或真实样本回归断言。
4. **同步文档**：在对应生态 `.md` 中补全「一眼对比表、真实样例、易混点、可点击上游链接」。

## 核心上游参考仓库

- [studyzy/imewlconverter（深蓝词库转换）](https://github.com/studyzy/imewlconverter) · [官方 Wiki](https://github.com/studyzy/imewlconverter/wiki) · [Issues](https://github.com/studyzy/imewlconverter/issues)
- [nopdan/rose（蔷薇词库转换）](https://github.com/nopdan/rose)
- [aardio/wubi-lex（五笔词库助手）](https://github.com/aardio/wubi-lex)
- [rime/librime（Rime 输入法引擎）](https://github.com/rime/librime)
- [fcitx/libime（Fcitx5 词库引擎）](https://github.com/fcitx/libime)
