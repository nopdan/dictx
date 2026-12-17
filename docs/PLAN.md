# dictx 架构说明

`dictx` 是一个 **100% 浏览器本地运行、零后端依赖**的现代输入法词库转换工具（Svelte 5 + SvelteKit + Vite 8 + Tailwind CSS v4 + Web Worker + WASM），以「一步转换、格式感知、按需清洗与重编码」为设计原则。

## 核心架构分层

1. **格式引擎与契约层 (`src/lib/formats/`)**
   - 格式协议文档与社区资料归档见 [`docs/formats/README.md`](formats/README.md)（按输入法生态分 11 份独立专题维护）。
   - `specs.ts`：为全部 39 种输入法/通用格式声明自描述 `FormatSpec`（引擎范式 `slm_pinyin / table_code / phrase_trigger / user_memory / generic`、编码形态与分隔符、排序权重机制、默认物理编码与换行、逻辑分区及只读技术说明）。
   - `types.ts` & `registry.ts`：统一结构化文档包 `DictDocument`（词条 + `DictDocMeta` 文档元数据 + `sectionStats` 多分区计数 + 解析提示），支持无损 Round-Trip。
   - 按输入法真实规范实现的读写器：微软五笔 `.lex`（26 字母字节偏移索引 + 倒序 `priority`）、搜狗/QQ `.scel`/`.qcel`（三分区读写 + 元数据 + 魔改 MD5）、Rime `.dict.yaml`（任意 YAML `columns` 解析与词频尺度缩放）与 `.userdb.txt`（双向读写与墓碑恢复）、极点/小小/多多/冰凌、Gboard（逐条 `locale` 与连写拼音识别）、微软 `msudp`、Apple `.plist`、百度 `.def`/`.bdict`、WASM Rime `.table.bin` 反编译等。

2. **转换管线与格式联动层 (`src/lib/core/`)**
   - `format-link.ts`：结合 `FormatSpec` 与词源实际词条抽样识别的 `detectedCodeKind`，评估「源格式 → 目标格式」编码兼容性，驱动一键桥接推荐及默认分隔符/`ü` 跟随目标格式。
   - `convert.ts`：统一多源转换管线，支持 6 种源角色（`merge` 合并 / `subtract` 排除 / `freq_ref` 词频基准 / `pinyin_ref` 读音参考 / `char_table` 单字码表 / `charset` 字集白名单）、无损锁存原读音列 `cols.py`、带阶段漏斗统计 `stageDrops` 的过滤清洗、复合排序，以及聚焦的 **全拼 / 双拼（整句 & 4码）/ 五笔形码（4码）** 重编码。
   - `bridge.ts`：跨范式智能桥接（词字对齐 DP + `pinyin-pro` 还原无分隔连写拼音，保留原多音字读法）。
   - `preflight.ts`：导出前全量体检引擎（跨范式拦截、表外音节、码长/字符非法、重码超限、多行短语/动态宏识别）与码表质量分析 `computeQualityMetrics`。
   - `compose.ts` / `map-table.ts` / `ops.ts`：底层拼码组合器、自定义双拼键位编译器与集合/去重/排序算子。

3. **Worker 常驻执行与三标签工作台 (`src/lib/worker/` & `src/routes/`)**
   - `dict.worker.ts`：所有文件解析、编码形态抽样识别、过滤清洗、重编码、Preflight 体检与导出序列化均在独立 Web Worker 完成，主线程仅接收轻量诊断摘要与按需虚拟切片。
   - `+page.svelte` / `ConvertPanel.svelte` / `CleanTab.svelte` / `ReencodeTab.svelte` / `FormatPicker.svelte` / `SegmentedControl.svelte` / `VirtualDictTable.svelte` / `ShuangpinEditorModal.svelte`：统一现代样式的三标签工作台、可搜索分组格式选择器、Excel 风格虚拟表格（含多行短语浮层编辑、异常行一键定位与修复）、生效规则胶囊条与自定义双拼编辑器。
   - `/formats`：由 `FormatSpec` 自动驱动的 39 种格式引擎能力矩阵页。
