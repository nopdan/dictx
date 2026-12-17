# AGENTS.md

本文件面向参与 [`nopdan/dictx`](https://github.com/nopdan/dictx) 开发的 AI 编码代理与人类贡献者，约定仓库架构、编码规范、输入法协议红线与验收流程。

## 1. 项目定位与技术栈

- **定位**：100% 浏览器本地运行的零后端在线输入法词库转换工具，坚持「一步转换、格式感知、按需清洗与重编码」。
- **技术栈**：Svelte 5（Runes）+ SvelteKit（`@sveltejs/adapter-static`）+ Vite 8 + Tailwind CSS v4 + TypeScript（`strict` + `noUncheckedIndexedAccess`）+ Vitest + Biome。
- **核心运行时依赖**：`fflate`（ZIP/zlib）、`fzstd`（Zstd 解压）、按需懒加载 `pinyin-pro` 与 `opencc-js`、以及浏览器端 WASM 反编译模块 `static/assets/rime_table_decompiler.wasm`。
- **范围克制**：重编码聚焦 **保留原码 / 全拼 / 双拼（整句与 4 码定长）/ 五笔形码（86・98・新世纪・自定义单字表，4 码）**；不引入后端服务或账号系统。

## 2. 目录结构与 1:1 镜像约定

`dictx` 的 48 种格式在**源码、测试、文档**三个层面保持严格 1:1 镜像（全部采用全小写 `<vendor>_<format>` 蛇形 ID，零历史别名）：

```text
src/
├── app.html                   # 主题防闪烁脚本、SEO/OG 与 PWA 清单（%sveltekit.assets%）
├── routes/
│   ├── +page.svelte           # 三标签极简工作台（转换 / 清洗 / 重编码）与虚拟滚动表格
│   └── formats/+page.svelte   # 由 FormatSpec 实时驱动的 48 种格式能力矩阵页
└── lib/
    ├── core/                  # 转换管线 convert.ts、格式联动 format-link.ts、桥接 bridge.ts、
    │                          # 导出体检 preflight.ts、拼码 compose.ts、映射表 map-table.ts
    ├── formats/
    │   ├── core/              # types.ts（FormatSpec/FormatPlugin）、binary.ts、text.ts、
    │   │                      # codecs/*（scel/bdict/leveldb/snappy/crc32c/cedar-trie/zstd）
    │   ├── registry.ts        # 48 种格式注册表、sniff 嗅探与统一结构化导入导出
    │   └── <ecosystem>/       # 13 个生态目录：rime / microsoft / apple / google / fcitx /
    │                          # sogou / baidu / qq / wetype / doubao / shape / other / generic
    ├── worker/                # dict.worker.ts & client.ts（所有重计算留在 Web Worker）
    ├── library/               # 内置静态数据表按需加载（wubi-cjk / charset-8105 / 双拼方案）
    └── components/            # 工作台 UI 组件
tests/
├── core.test.ts               # 核心管线、双拼、五笔、桥接与 Preflight 单元测试
├── fixtures/                  # 25 份真实客户端词库样本（<format_id>.<ext>）
└── formats/
    ├── contract.test.ts       # 48 格式不变量 + 25×48 嗅探互斥矩阵 + Fuzz + 真实 ü/v/u 回归
    └── <ecosystem>.test.ts    # 13 个生态测试套件
docs/
├── PLAN.md                    # 架构总览
└── formats/                   # 四大稳定象限 × 13 份生态规范文档（与源码 1:1 对应）
scripts/
└── verify-interop.ts          # 本地双第三方交叉验真脚本（imewlconverter + rose）
```

## 3. 常用命令与交付门禁

修改代码后提交前，**必须**确保以下命令全部零错误通过：

```sh
pnpm lint            # Biome 代码规范与格式检查（覆盖 src/、tests/、scripts/）
pnpm check           # svelte-kit sync + svelte-check 类型与模板诊断
pnpm test            # Vitest 全量单测、25 份真实样本与契约矩阵
pnpm build           # SvelteKit 静态预渲染生产构建（输出至 build/）
```

若本机安装了参考工具（`ImeWlConverterCmd.exe` / `rose.exe`，可通过环境变量 `IMEWL_CMD` / `ROSE_CMD` 指定路径），修改格式编解码器后还应运行：

```sh
pnpm verify:interop  # 第三方双参考实现 71 项交叉验真
```

## 4. 新增或修改词库格式检查清单

1. **就地内聚契约**：在 `src/lib/formats/<ecosystem>/<format>.ts` 内完成插件并在 `meta.spec` 中准确声明 `paradigm`、`codeSpec`、`orderSpec`、`wordSpec`、`ioDefaults`、`sections`、`capabilities` 与 `verificationTier`（`L3` / `L2` / `L1`）；随后在 `src/lib/formats/registry.ts` 注册。
2. **统一文本编码输出**：纯文本导出统一调用 `encodeTextLines(lines, options, plugin.meta.spec.ioDefaults)`，确保直接调用 `plugin.export()` 与 `exportFormatDocument()` 行为完全一致。
3. **补齐测试**：在对应 `tests/formats/<ecosystem>.test.ts` 添加往返或真实样本回归测试，并确认 `tests/formats/contract.test.ts` 的契约不变量与 25×48 嗅探互斥矩阵全部通过。
4. **同步文档**：更新 `docs/formats/<ecosystem>.md` 与 `docs/formats/README.md`，所有外部引用必须使用可点击的完整链接，禁止出现裸 issue/commit 编号或本机磁盘路径。

## 5. 输入法协议与工程红线（务必遵守）

- **`lv / nv` 与 `lue / nue` ↔ `lve / nve`**：
  - `lv` / `nv` 在**所有中文输入法词库中恒保持 `v`**，绝对禁止把 `lv/nv` 替换成 `lu/nu`（否则与「路/怒」撞车）。
  - `codeSpec.umlaut`（`'u' | 'v'`）仅区分 `üe` 韵母：`lue/nue`（搜狗/QQ/百度文本/Gboard）vs `lve/nve`（Fcitx5 LibIME `PinyinFinal::VE` / 水杉 / 部分 Rime 方案）。
  - 纯整数索引二进制格式（`ms_pinyin_udl`、`sogou_bak`、`kafan_pinyin_bak`、`baidu_bdict/bcd`、`doubao_usr`、`ziguang_uwl`、`gboard_bin`）底层不存明文拼音，导入统一解为 `lue/nue`，导出必须**双向兼容** `lve/nve` 与 `lue/nue`。
- **SCEL / QCEL 协议要点**：
  - `0x1540` 拼音表必须严格写出 **413 项**并止于 `zuo`，保证主词区起始于 `0x2628`（切勿追加 `A..Z`/`0..9`）。
  - `sogou_scel` 导出文件头使用 `44 43 53 01`（官方词库头，兼容搜狗 Linux-NG 与 Windows，参见 `nopdan/scel-maker#1`）；`qq_qcel` 保持 `D2 6D 53 01`。
- **排序与权重语义**：禁止在不同范式间直接透传原始数值——正序词频（越大越前）、倒序 priority（`ms_wubi_lex` / `logcg_txt`，越小越前）、候选位 `rank`（`ms_udp` `1..9` / 短语格式）、LibIME 对数浮点权重（`-6..+6`）、Rime UserDb `c/d/t` 墓碑（`c <= 0`）必须按各自契约转换。
- **内嵌拼音与声韵母表**：统一写成紧凑的空格/逗号拼接字符串 `.split(' ')`（参考 `DOUBAO_SYLLABLES`），不要写成数百行单元素数组；不同二进制协议的音节下标彼此独立，禁止盲目合并导致下标错位。
- **Web Worker 与 Svelte 5 边界**：
  - 所有大文件解析、清洗、重编码、导出必须在 `dict.worker.ts` 中运行。
  - 发送给 Worker 的参数必须先做纯对象快照（避免把 Svelte 5 `$state` Proxy 直接传入 `postMessage` 触发 `DataCloneError: #<Object> could not be cloned`）。
- **静态子路径兼容**：访问 `static/assets/*` 必须通过 `src/lib/assets.ts` 的 `resolveStaticAssetUrl()`（基于构建期注入的 `__APP_BASE__` 与 Worker `/_app/` 前缀兜底，严禁直接拼接 `import.meta.env.BASE_URL`——SvelteKit 生产构建会将其编译为 `./`，导致 Worker 相对路径 404），站内链接使用 `$app/paths` 的 `resolve`。
- **Node 原生运行脚本**：`scripts/` 下的 `.ts` 脚本会由 `node` 直接执行（strip-only 模式），源码模块不要使用 TypeScript 参数属性（如 `constructor(private x: T)`）或 `enum` 等需要编译擦除之外语法转换的特性。
