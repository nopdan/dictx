# dictx

<p align="center">
  <strong>面向现代浏览器的极简、专业在线输入法词库转换工具</strong><br />
  100% 浏览器本地 Web Worker 处理 · 48 种输入法词库格式 · 清洗过滤 · 格式联动重编码
</p>

<p align="center">
  <a href="https://github.com/nopdan/dictx/actions/workflows/ci.yml">
    <img src="https://github.com/nopdan/dictx/actions/workflows/ci.yml/badge.svg" alt="CI" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-GPL--3.0--or--later-blue.svg" alt="License: GPL-3.0" />
  </a>
  <a href="docs/formats/README.md">
    <img src="https://img.shields.io/badge/formats-48%20supported%20(42%20L3%20verified)-10b981.svg" alt="48 Formats" />
  </a>
  <img src="https://img.shields.io/badge/privacy-100%25%20local%20%2F%20no%20upload-6366f1.svg" alt="100% Local" />
</p>

---

## 核心特性

- **100% 浏览器本地运行，零隐私风险**：所有二进制解析、压缩/解压（zlib / Zstd / Snappy / LevelDB）、WASM 反编译、过滤清洗与重编码均在本地 Web Worker 中完成，词库文件**永不上传服务器**，支持纯静态部署。
- **48 种输入法与通用词库格式引擎**：覆盖主流拼音、形码、系统内置、跨平台移动端、Linux Fcitx5 与商业客户端备份，其中 **42 种已通过 `imewlconverter` + `rose` 双第三方参考实现 71 项交叉验真（L3）**。
- **格式感知与智能桥接**：每个格式插件内置自描述契约（引擎范式、编码规则、`lue/nue` vs `lve/nve`、权重方向、物理编码与多分区结构），导入时自动抽样检测编码形态，导出前执行全量 Preflight 体检并支持一键定位异常行与桥接修复。
- **克制且精准的重编码**：聚焦 **保留原码 / 全拼（补全缺失・还原连拼切分・覆盖重注）/ 双拼（内置主流方案 + 可视化自定义双拼，支持整句与 4 码定长）/ 五笔形码（86・98・新世纪・自定义单字表，4 码规则）**，分隔符与 `üe` 写法默认自动跟随目标格式（且 `lv/nv` 恒保持 `v`）。
- **三标签极简工作台 & Excel 风格虚拟表格**：
  - **转换**：多源拖拽/粘贴（支持合并、排除、词频参考、读音参考、单字码表、字集白名单 6 种角色及微信 LevelDB 目录直拖）、分组搜索格式选择器与导出下载。
  - **清洗**：去重与繁简转换（OpenCC）、快捷过滤胶囊/字集/正则、复合排序与词频批处理，实时展示每阶段漏斗统计。
  - **表格**：十万级词库无翻页虚拟滚动、双击单元格原地编辑（含多行短语浮层）、`Ctrl+Z` 撤销、码表质量分析条与实时导出预览。

---

## 支持的 48 种词库格式

完整协议细节、真实文件样例、易混扩展名辨析与上游讨论详见 **[格式规范与维护知识库](docs/formats/README.md)**（应用内 `/formats` 页面亦提供实时交互式能力矩阵）。

### 1. 系统内置与开源引擎框架（15 种）

| 生态 | 支持格式（ID） | 核心特性 | 专题文档 |
|---|---|---|---|
| **Rime / 中州韵** | `rime_pinyin`、`rime_wubi`、`rime_userdb`、`rime_table_pinyin`、`rime_table_wubi` | 任意 YAML `columns` 透传、词频缩放、UserDb 墓碑恢复、浏览器 WASM 反编译 `.table.bin` | [rime.md](docs/formats/rime.md) |
| **Microsoft 微软** | `ms_wubi_lex`、`ms_udp`、`ms_pinyin_udl` | 魔数区分 `.lex`/`.dat`、26 字母字节偏移索引与倒序 `priority`、`1..9` 候位、自学习双向读写 | [microsoft.md](docs/formats/microsoft.md) |
| **Apple** | `apple_plist` | macOS / iOS / iPadOS iCloud 文本替换 `.plist`、唯一键去重策略与多行转义 | [apple.md](docs/formats/apple.md) |
| **Google / Gboard** | `gboard_zip`、`gboard_bin`、`google_pinyin_txt` | 逐条 `locale` 保留、连写拼音智能切分、DA-TRIE/FPT2 二进制解析 | [google.md](docs/formats/google.md) |
| **Fcitx / LibIME** | `fcitx5_libime_txt`、`fcitx5_libime_dict`、`fcitx4_mb` | 对数浮点权重换算、CedarFloatTrie + Zstd `.dict` 零命令双向直出、Fcitx4 `.mb` 导入 | [fcitx.md](docs/formats/fcitx.md) |

### 2. 商业与独立输入法（24 种）

| 生态 | 支持格式（ID） | 核心特性 | 专题文档 |
|---|---|---|---|
| **搜狗输入法** | `sogou_scel`、`sogou_bak`、`sogou_txt`、`sogou_phrase` | `.scel` 三分区（主区/短语/黑名单）+ 魔改 MD5 + Linux-NG 兼容头、v2/v3 备份 | [sogou.md](docs/formats/sogou.md) |
| **百度输入法** | `baidu_bdict`、`baidu_bcd`、`baidu_bak`、`baidu_def`、`baidu_txt`、`baidu_table` | 手机 `.bcd` 双向读写、变体 Base64 备份解密、`.def` 首字母索引方案 | [baidu.md](docs/formats/baidu.md) |
| **QQ 输入法** | `qq_qcel`、`qq_qpyd`、`qq_txt`、`qq_phrase` | `.qcel` 双向读写、zlib `.qpyd` 解析、UTF-16LE 自定义短语 `.ini` | [qq.md](docs/formats/qq.md) |
| **微信输入法（WeType）** | `wetype_leveldb` | 纯 TS LevelDB SSTable/WAL + Snappy + CRC32C、支持 Win/macOS 目录直拖与 `.zip` 双向 | [wetype.md](docs/formats/wetype.md) |
| **豆包输入法** | `doubao_usr` | `usr.dat` 64B 动态扩容容器、413 音节表与移位异或加解密 | [doubao.md](docs/formats/doubao.md) |
| **其他独立输入法** | `logcg_txt`、`metasequoia_txt`、`shouxin_txt`、`ifly_txt`、`jiajia_txt`、`ziguang_uwl`、`kafan_pinyin_bak`、`kafan_wubi_bak` | 落格倒序权重、水杉/手心/讯飞、拼音加加、紫光 `.uwl`、卡饭备份 | [other-imes.md](docs/formats/other-imes.md) |

### 3. 独立形码工具 & 通用数据交换（9 种）

| 类别 | 支持格式（ID） | 核心特性 | 专题文档 |
|---|---|---|---|
| **形码与码表工具** | `duoduo_txt`、`jidian_txt`、`jidian_mb`、`xiaoxiao_txt`、`bingling_txt` | 同码同行合并与顺位、`[DATA]` / `[CODETABLE]` 段头保留、极点 `.mb` 二进制导入 | [shape-tables.md](docs/formats/shape-tables.md) |
| **通用交换与模板** | `words`、`csv`、`json`、`custom_text` | 纯词表、RFC 4180 CSV（Excel 直开）、JSON、可视化行模板构建器（内置 `rime_phrase` 等预置） | [generic.md](docs/formats/generic.md) |

---

## 快速开始

环境要求：Node.js `>= 22`、`pnpm`（项目通过 `packageManager` 声明）。

```sh
git clone https://github.com/nopdan/dictx.git
cd dictx
pnpm install
pnpm dev            # 启动本地开发服务
```

### 常用开发与验证命令

```sh
pnpm lint           # Biome 代码风格与静态检查
pnpm check          # svelte-check TypeScript 与 Svelte 模板诊断
pnpm test           # Vitest 全量单测、25 份真实客户端样本与 48 格式契约矩阵
pnpm build          # SvelteKit 静态预渲染生产构建（输出至 build/）
pnpm preview        # 本地预览 build/ 生产产物
```

### 第三方交叉验真（可选）

如果本机编译了 [imewlconverter](https://github.com/studyzy/imewlconverter) 与 [rose](https://github.com/nopdan/rose)，可通过环境变量指定可执行路径，运行 71 项双参考实现交叉验真：

```sh
IMEWL_CMD=/path/to/ImeWlConverterCmd ROSE_CMD=/path/to/rose pnpm verify:interop
```

---

## 静态部署

`dictx` 是纯静态站点（`@sveltejs/adapter-static`），无需任何后端运行时：

- **GitHub Pages**：已内置 [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml)，在仓库 `Settings → Pages` 将 Source 设为 **GitHub Actions** 即可自动构建部署（自动处理子路径 `BASE_PATH` 与 `.nojekyll`）。
- **Cloudflare Pages / Vercel / Netlify**：
  - **Build command**：`pnpm build`
  - **Build output directory**：`build`
  - 若部署在非根路径子目录（如 `/dictx`），设置环境变量 `BASE_PATH=/dictx` 后执行 `pnpm build`。
  - 静态缓存与安全响应头已预置在 [`static/_headers`](static/_headers)。

---

## 文档导航

- 架构说明：[`docs/PLAN.md`](docs/PLAN.md)
- 格式规范知识库（13 份生态专题）：[`docs/formats/README.md`](docs/formats/README.md)
- 贡献与 AI 协作指南：[`AGENTS.md`](AGENTS.md)

---

## 致谢

本项目在输入法词库格式逆向与协议规范上受益于以下优秀开源项目与社区讨论：

- [nopdan/rose](https://github.com/nopdan/rose) · [nopdan/scel-maker](https://github.com/nopdan/scel-maker)
- [studyzy/imewlconverter](https://github.com/studyzy/imewlconverter)
- [aardio/wubi-lex](https://github.com/aardio/wubi-lex)
- [rime/librime](https://github.com/rime/librime) · [fcitx/libime](https://github.com/fcitx/libime)

## 开源协议

本项目基于 **[GNU General Public License v3.0 or later (GPL-3.0-or-later)](LICENSE)** 开源。
