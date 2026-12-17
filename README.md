# dictx

面向桌面与现代浏览器的极简**在线输入法词库转换工具**。  
**100% 浏览器本地 Web Worker 处理**，词库文件永不上传服务器，零后端依赖，可直接静态部署至 Cloudflare Pages / GitHub Pages / Vercel。

## 核心能力

- **48 种主流与小众输入法格式引擎**：支持搜狗（`.scel` 三分区读写与元数据回写 / 备份 v2&v3 / 文本）、QQ（`.qcel` / `.qpyd` / 文本 / 自定义短语 `.ini`）、百度（`.bdict` / 手机 `.bcd` 双向读写 / 加密备份 / `.def` / 文本）、微软（五笔 `.lex` 26 字母偏移索引与倒序优先级 / 自定义短语 `.dat` / 自学习 `ChsPinyinUDL.dat` 双向读写）、豆包用户词库 `usr.dat`、微信输入法 LevelDB（支持直接拖入账户文件夹或 `.zip` 双向读写 Windows/macOS 双变体）、紫光 `.uwl`、卡饭备份、Gboard `.zip`（逐条语言标签与连写拼音识别）与底层 `user_dict_3_3` 解析、Apple `.plist`、落格 / 水杉 / 手心 / 讯飞、Fcitx5 LibIME 文本与二进制 `.dict`（Cedar DATrie + Zstd 双向直出、对数权重 + 转义）、极点/Fcitx4 `.mb`、小小、多多、冰凌、Rime `.dict.yaml` / `.userdb.txt` 双向读写与原生 WASM `.table.bin` 反编译、CSV、JSON 及可视化自定义纯文本模板。
- **格式联动重编码（克制且精准）**：自动感知「导入源编码形态 → 目标格式契约」的兼容性并一键修复，聚焦 **保留原码 / 全拼（补全缺失・还原连拼切分・覆盖重注）/ 双拼（内置主流 + 可视化自定义双拼，支持整句与 4 码定长）/ 五笔形码（86・98・新世纪・自定义单字表，4 码 ABCC/AABC）**，分隔符与 `ü` 风格默认跟随目标格式。
- **三标签极简工作台 & Excel 风格原地编辑**：
  - **转换**：首屏直达词库来源（支持 6 种多源角色与分区开关）、可搜索分组格式选择器、导出前 Preflight 体检（点击定位异常行 + 一键桥接修复）与导出下载。
  - **清洗**：3 组有序流水线（去重与文本规范 / 快捷过滤胶囊、字集与正则 / 复合排序与词频批处理），实时显示每阶段漏斗筛除数。
  - **重编码**：独立展开格式联动状态卡与精准分段控件；右侧虚拟滚动表格支持无翻页浏览十万级词库、双击单元格原地编辑（含多行短语浮层）、`Ctrl+Z` 撤销、质量分析条与实时导出预览。

## 文档与格式规范

- **架构说明**：[`docs/PLAN.md`](docs/PLAN.md)
- **词库格式规范与维护知识库（按输入法生态分组，含协议细节与上游参考）**：[`docs/formats/README.md`](docs/formats/README.md)

## 本地开发与验证

```sh
pnpm install
pnpm dev            # 本地开发预览
pnpm test           # 运行 Vitest 契约矩阵、25 份真实样本与 13 生态测试套件
pnpm verify:interop # 运行第三方双参考实现（imewlconverter + rose）交叉验真
pnpm check          # 运行 svelte-check 类型与模板检查
pnpm lint           # 运行 Biome 格式与代码检查
pnpm build          # 静态预渲染生产构建（输出至 build/）
```

## 静态部署参考

- **Build command**：`pnpm build`
- **Build output directory**：`build`
- 静态响应头配置见 [`static/_headers`](static/_headers)。
