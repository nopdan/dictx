# dictx 词库格式规范与维护知识库

本目录按**四大稳定象限 / 13 个厂商与生态专题**独立维护 `dictx` 全部 **48 种词库格式**的底层协议、文件样例、易混区分、验真等级与上游参考链接，与源码目录 [`src/lib/formats/`](../../src/lib/formats/) 和测试目录 [`tests/formats/`](../../tests/formats/) 保持 **1:1 严格镜像**。

> 实时渲染的交互式能力矩阵位于应用内 `/formats` 页面，直接由每个格式插件内聚声明的 `meta.spec` 与 `meta.verificationTier` 驱动（入口见 [`src/lib/formats/registry.ts`](../../src/lib/formats/registry.ts)）。

## 验真等级说明（`verificationTier`）

| 等级 | 含义 | 当前数量 | 验收标准 |
|---|---|---:|---|
| **L3 第三方交叉验真** | 经过独立第三方参考实现（[imewlconverter](https://github.com/studyzy/imewlconverter) / [rose](https://github.com/nopdan/rose)）双向或真实样本交叉验证 | **42** | [`scripts/verify-interop.ts`](../../scripts/verify-interop.ts)（`pnpm verify:interop`）71/71 全通过 |
| **L2 真实样本回归** | 已覆盖真实客户端样本文件解析（无外部双向验证器） | **0** | 全部 25 份真实样本均已进一步升级至 **L3** |
| **L1 协议单测** | 依据公开/逆向规范实现并覆盖单元测试与往返断言 | **6** | `doubao_usr`、`logcg_txt`、`words`、`csv`、`json`、`custom_text` |

---

## 按四大象限 × 13 个生态专题导航

### 象限一：系统内置与开源引擎框架（15 种）

| 专题文档 | 源码目录 | 测试套件 | 覆盖格式（ID） | 核心特征 |
|---|---|---|---|---|
| [rime.md](rime.md) | [`rime/`](../../src/lib/formats/rime/) | [`rime.test.ts`](../../tests/formats/rime.test.ts) | `rime_pinyin`、`rime_wubi`、`rime_userdb`、`rime_table_pinyin`、`rime_table_wubi` | YAML 头 + 自定义 `columns`、UserDb 墓碑、WASM 反编译 `.table.bin` |
| [microsoft.md](microsoft.md) | [`microsoft/`](../../src/lib/formats/microsoft/) | [`microsoft.test.ts`](../../tests/formats/microsoft.test.ts) | `ms_wubi_lex`、`ms_udp`、`ms_pinyin_udl` | 魔数区分 `.lex`/`.dat`、倒序 priority、`1..9` 候位、自学习双向 |
| [apple.md](apple.md) | [`apple/`](../../src/lib/formats/apple/) | [`apple.test.ts`](../../tests/formats/apple.test.ts) | `apple_plist` | macOS/iOS/iPadOS iCloud 同步文本替换 XML `.plist`、唯一键去重 |
| [google.md](google.md) | [`google/`](../../src/lib/formats/google/) | [`google.test.ts`](../../tests/formats/google.test.ts) | `gboard_zip`、`gboard_bin`、`google_pinyin_txt` | Gboard `.zip` 逐条 `locale`、DA-TRIE/FPT2 二进制、谷歌拼音文本 |
| [fcitx.md](fcitx.md) | [`fcitx/`](../../src/lib/formats/fcitx/) | [`fcitx.test.ts`](../../tests/formats/fcitx.test.ts) | `fcitx5_libime_txt`、`fcitx5_libime_dict`、`fcitx4_mb` | 对数浮点权重、CedarFloatTrie + Zstd `.dict` 双向直出、Fcitx4 `.mb` |

### 象限二：商业与独立输入法（24 种）

| 专题文档 | 源码目录 | 测试套件 | 覆盖格式（ID） | 核心特征 |
|---|---|---|---|---|
| [sogou.md](sogou.md) | [`sogou/`](../../src/lib/formats/sogou/) | [`sogou.test.ts`](../../tests/formats/sogou.test.ts) | `sogou_scel`、`sogou_bak`、`sogou_txt`、`sogou_phrase` | 标准 413 拼音表（`0x2628` 对齐）+ 魔改 MD5、`code,rank=word` |
| [baidu.md](baidu.md) | [`baidu/`](../../src/lib/formats/baidu/) | [`baidu.test.ts`](../../tests/formats/baidu.test.ts) | `baidu_bdict`、`baidu_bcd`、`baidu_bak`、`baidu_def`、`baidu_txt`、`baidu_table` | 声韵母双字节表、`.bcd` 双向、变体 Base64 备份、`.def` 首字母索引 |
| [qq.md](qq.md) | [`qq/`](../../src/lib/formats/qq/) | [`qq.test.ts`](../../tests/formats/qq.test.ts) | `qq_qcel`、`qq_qpyd`、`qq_txt`、`qq_phrase` | `.qcel` 同构 `.scel`（止于 `zuo`）、zlib `.qpyd`、`code=rank,word` |
| [wetype.md](wetype.md) | [`wetype/`](../../src/lib/formats/wetype/) | [`wetype.test.ts`](../../tests/formats/wetype.test.ts) | `wetype_leveldb` | 纯 TS LevelDB SSTable/WAL + Snappy + CRC32C、Win/macOS 目录直拖 |
| [doubao.md](doubao.md) | [`doubao/`](../../src/lib/formats/doubao/) | [`doubao.test.ts`](../../tests/formats/doubao.test.ts) | `doubao_usr` | `usr.dat` 64B 动态容器、413 音节键、移位异或加解密 |
| [other-imes.md](other-imes.md) | [`other/`](../../src/lib/formats/other/) | [`other.test.ts`](../../tests/formats/other.test.ts) | `logcg_txt`、`metasequoia_txt`、`shouxin_txt`、`ifly_txt`、`jiajia_txt`、`ziguang_uwl`、`kafan_pinyin_bak`、`kafan_wubi_bak` | 落格倒序权重、水杉/手心/讯飞、拼音加加、紫光 `.uwl`、卡饭备份 |

### 象限三：独立形码与码表工具（5 种）

| 专题文档 | 源码目录 | 测试套件 | 覆盖格式（ID） | 核心特征 |
|---|---|---|---|---|
| [shape-tables.md](shape-tables.md) | [`shape/`](../../src/lib/formats/shape/) | [`shape.test.ts`](../../tests/formats/shape.test.ts) | `duoduo_txt`、`jidian_txt`、`jidian_mb`、`xiaoxiao_txt`、`bingling_txt` | 同码同行合并 vs 单行词码、`[DATA]` / `[CODETABLE]` 标记、极点 `.mb` |

### 象限四：通用数据交换与自定义模板（4 种）

| 专题文档 | 源码目录 | 测试套件 | 覆盖格式（ID） | 核心特征 |
|---|---|---|---|---|
| [generic.md](generic.md) | [`generic/`](../../src/lib/formats/generic/) | [`generic.test.ts`](../../tests/formats/generic.test.ts) | `words`、`csv`、`json`、`custom_text` | 纯词表、RFC 4180 CSV、JSON、可视化自定义行模板（含 `rime_phrase` 预置） |

---

## 跨生态核心差异速查（最易踩坑的 3 个维度）

### 1. 排序与权重方向（切忌直接透传原始数值）

| 权重机制 | 含义 | 代表格式 | 典型数值示例 |
|---|---|---|---|
| **正序词频**（越大越前） | 上屏次数 / 语料频次 | `sogou_scel`、`qq_qcel`、`rime_pinyin`、`google_pinyin_txt`、`baidu_txt` | `98000` > `54000` > `100` |
| **倒序优先级**（越小越前） | 引擎内部排位权值 | `ms_wubi_lex`、`logcg_txt` | `ms_wubi_lex`: `3916` 优先于 `60000`；`logcg_txt`: `0` 最高 |
| **候选坑位 `rank`**（1 优先） | 指定词条落在第几位候选 | `ms_udp`（`1..9`）、`sogou_phrase`、`qq_phrase`、`baidu_def`（`=rank`） | `1`（首选）> `2`（次选） |
| **对数浮点得分** | 叠加到语言模型的 log 分数 | `fcitx5_libime_txt`、`fcitx5_libime_dict` | `-6.0 ~ +6.0`（`0.0` 为基准，不能写大整数） |
| **次数 + 衰减 + 时间** | 动态用户记忆快照 | `rime_userdb`（`c/d/t`）、`wetype_leveldb` | `c=12 d=0.85 t=1024`（`c<=0` 为已删除墓碑） |
| **文件行序** | 无权重字段，按行序决定 | `gboard_zip`、`apple_plist`、`jidian_txt`（同行顺位） | 先出现者靠前 |

### 2. `ü` 音节表示规范差异（区分文件原始明文 vs 纯数字索引格式）

> [!IMPORTANT]
> **铁律：`lv` / `nv`（绿、旅、率、女）在所有中文输入法词库中均恒写作 `lv` / `nv`**（绝不可改写成 `lu` / `nu`，否则与「路/怒」冲突）。  
> 生态间真正的分歧**仅在于 `üe` 韵母在 `l / n` 之后写作 `lue / nue` 还是 `lve / nve`**（即「略、掠、虐」）；且必须区分**文件里真实存了明文字符**还是**只存了整数下标（由解析器内嵌表映射）**：

| 类别 | `lv/nv` | `üe` 写法 | 代表格式 | 原始字节 / 引擎源码实证 |
|---|---|---|---|---|
| **明文 / 自带音节表要求 `lue / nue`** | `lv` / `nv` | **`lue` / `nue`** | `sogou_scel`、`qq_qcel`、`baidu_txt`、`gboard_zip`、`rime_table_pinyin` | `sogou_scel.scel` / `qq_qcel.qcel` 文件头 `0x1540` 自带 UTF-16LE 拼音表原始字节为 `187:lue, 190:lv, 231:nue, 234:nv`；<br>`baidu_txt.txt` 原文为 `shu'mou'shao'lue`；`gboard_zip.zip` 原文为 `bilv / cainv / celue / baonue` |
| **引擎规范 / 明文要求 `lve / nve`** | `lv` / `nv` | **`lve` / `nve`** | `fcitx5_libime_txt`、`fcitx5_libime_dict`、`metasequoia_txt`、`rime_pinyin`（视方案） | [fcitx/libime](https://github.com/fcitx/libime) `pinyindata.cpp` 区分 `PinyinFinal::VE` 与 `PinyinFinal::UE`（规范表为 `lve=(L,VE)`、`nve=(N,VE)`）；<br>水杉输入法文本规范使用 `lve/nve`；Rime 雾凇等方案亦常见 `lve/nve` |
| **纯整数索引二进制（底层不区分）** | `lv` / `nv` | 统一产出 **`lue` / `nue`**（导出双向兼容） | `ms_pinyin_udl`、`sogou_bak`、`kafan_pinyin_bak`、`baidu_bdict`、`baidu_bcd`、`doubao_usr`、`ziguang_uwl`、`gboard_bin` | 文件内仅存整数下标或 `(声母, 韵母)` 编号，**不含拼音字符**；历史工具间之所以读出 `lve` 或 `lue` 仅取决于各解析器内嵌表写法（如 `rose` 写 `lve` 而 `imewlconverter` 写 `lue`）。`dictx` 统一解码为 `lue/nue`，且导出均双向接受 `lve/nve` 与 `lue/nue`（对齐 [`dea5ada`](https://github.com/studyzy/imewlconverter/commit/dea5ada)） |

### 3. 常见同名 / 易混扩展名辨析

| 扩展名 | 实际可能对应的不同格式 | 准确区分方法（`sniff` 依据） |
|---|---|---|
| `.dat` | `ms_udp`（微软短语） vs `ms_pinyin_udl`（微软自学习） vs `doubao_usr`（豆包 `usr.dat`） | 看魔数：`mschxudp` 为短语；`0x2400` 定长 60B 槽位为自学习；64B 头 `DictIdUser=12001` 为豆包 |
| `.lex` | `ms_wubi_lex`（微软五笔） vs `ms_udp`（部分微软拼音短语也叫 `ChsPinyinUDP.lex`） | 看前 8B：`imscwubi` 为五笔词典，`mschxudp` 为自定义短语 |
| `.bin` | `sogou_bak`（搜狗备份） vs `baidu_bak`（百度加密备份） vs `.table.bin`（Rime） | 看魔数：`SGPU` 为搜狗 v3；`Rime::Table/` 为 Rime；变体 Base64 行为百度备份 |
| `.mb` | `jidian_mb`（极点） vs `fcitx4_mb`（Fcitx4） | 看头字节与体积：极点数据区固定在 `0x1B620` 之后；Fcitx4 头部结构与前缀明显不同 |
| `.zip` | `gboard_zip`（Gboard 个人字典） vs `wetype_leveldb`（微信输入法 LevelDB 包） | 扫描 ZIP 局部文件头条目名：含 `CURRENT`/`MANIFEST-`/`.ldb`/`.log` 归 `wetype_leveldb`，含 `dictionary.txt` 归 `gboard_zip` |
| `.ini` / `.txt` | `sogou_phrase`（搜狗 `码,位=词`） vs `qq_phrase`（QQ `码=位,词`） | 看 `=` 与 `,` 相对顺序（搜狗逗号在前，QQ 等号在前） |

---

## 新增 / 维护格式检查清单

1. **就地内聚契约**：在 `src/lib/formats/<ecosystem>/<format>.ts` 中完成插件实现，并在 `meta.spec` 与 `meta.verificationTier` 中如实声明范式、编码规则、默认编码/换行与验真等级；在 [`src/lib/formats/registry.ts`](../../src/lib/formats/registry.ts) 注册。
2. **确认物理编码与换行**：纯文本导出统一调用 `encodeTextLines(lines, options, plugin.meta.spec.ioDefaults)`，确保直接调用 `plugin.export()` 与结构化导出 `exportFormatDocument()` 编码行为完全一致。
3. **补齐测试与契约矩阵**：在对应 [`tests/formats/<ecosystem>.test.ts`](../../tests/formats/) 增加往返或真实样本回归测试，并确认 [`tests/formats/contract.test.ts`](../../tests/formats/contract.test.ts) 的 48 格式不变量与 25 样本嗅探互斥矩阵全绿。
4. **运行第三方交叉验真**：若存在外部参考实现，接入 [`scripts/verify-interop.ts`](../../scripts/verify-interop.ts) 并运行 `pnpm verify:interop` 通过后升级为 `L3`。
5. **同步生态文档**：在对应 `docs/formats/<ecosystem>.md` 更新对比表、样例、坑点与可点击上游链接。

## 核心上游参考仓库

- [studyzy/imewlconverter（深蓝词库转换）](https://github.com/studyzy/imewlconverter) · [官方 Wiki](https://github.com/studyzy/imewlconverter/wiki) · [Issues](https://github.com/studyzy/imewlconverter/issues)
- [nopdan/rose（蔷薇词库转换）](https://github.com/nopdan/rose)
- [aardio/wubi-lex（五笔词库助手）](https://github.com/aardio/wubi-lex)
- [rime/librime（Rime 输入法引擎）](https://github.com/rime/librime)
- [fcitx/libime（Fcitx5 词库引擎）](https://github.com/fcitx/libime)
