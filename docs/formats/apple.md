# Apple 系统文本替换格式规范

覆盖 macOS / iOS / iPadOS / visionOS 全平台共享的系统原生「文本替换（Text Replacement）」`.plist` 词库格式（1 种格式）。

## 格式总览

| 格式 ID | 名称 | 扩展名 | 形态 | 编码 / 分隔符 | 排序权重机制 | 导入 / 导出 | 验真等级 |
|---|---|---|---|---|---|:-:|:-:|
| `apple_plist` | Apple 文本替换 | `.plist` | XML | 短语触发码（唯一键） | 文件行序（同码会覆盖） | ✅ / ✅ | **L3** |

---

## Apple 文本替换（`apple_plist`）

- **源码**：[`src/lib/formats/apple/plist.ts`](../../src/lib/formats/apple/plist.ts)
- **测试**：[`tests/formats/apple.test.ts`](../../tests/formats/apple.test.ts)
- **默认物理编码**：UTF-8（无 BOM）/ LF
- **客户端路径**：macOS「系统设置 → 键盘 → 文本替换」，直接将 `.plist` 拖入列表即可批量导入，并自动通过 iCloud 同步至 iPhone / iPad。

### 文件样例

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<array>
  <dict>
    <key>phrase</key>
    <string>中国</string>
    <key>shortcut</key>
    <string>zg</string>
  </dict>
</array>
</plist>
```

### 关键坑点与实现细节

1. **不支持重复 `shortcut`（唯一键限制）**：
   - 在 Apple 系统文本替换列表中，相同触发码的后项会静默覆盖前项。
   - [`src/lib/core/preflight.ts`](../../src/lib/core/preflight.ts) 会在导出前自动检测并提示重复触发码；导出支持 `keepMaxFreq`（默认去重保留高频/靠前）、`keepFirst`、`keepAll` 三档策略。
2. **多行短语与 XML 转义**：
   - 原生支持含换行符的多行短语，导入导出均严格处理 `&`、`<`、`>`、`"`、`'` 实体转义与 CDATA 兼容。
3. **第三方交叉验真（L3）**：
   - 已通过 `pnpm verify:interop` 验证 `dictx` 导出 `.plist` 可被 [imewlconverter `plist`](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/MacPlist) 100% 无损读回。

---

## 参考资料

- [studyzy/imewlconverter Wiki · MacPlist](https://github.com/studyzy/imewlconverter/wiki/MacPlist)
- [studyzy/imewlconverter · `MacPlist/` 实现](https://github.com/studyzy/imewlconverter/tree/master/src/ImeWlConverter.Formats/MacPlist)
- [Apple 官方文档 · 在 Mac 上替换文稿中的文本和标点](https://support.apple.com/zh-cn/guide/mac-help/mh35735/mac)
