# 豆包输入法（Doubao）生态格式规范

覆盖字节跳动豆包输入法桌面端个人用户词库二进制文件 `usr.dat`（1 种格式）。

## 格式总览

| 格式 ID | 名称 | 扩展名 | 形态 | 底层技术 | 导入 / 导出 | 验真等级 |
|---|---|---|---|---|:-:|:-:|-|
| `doubao_usr` | 豆包输入法用户词库 | `.dat`（`usr.dat`） | 二进制 | 64B 动态头 + 413 音节表 + 移位异或 | ✅ / ✅ | **L1** |

---

## 豆包输入法用户词库（`doubao_usr`）

- **源码**：[`src/lib/formats/doubao/usr.ts`](../../src/lib/formats/doubao/usr.ts)
- **测试**：[`tests/formats/doubao.test.ts`](../../tests/formats/doubao.test.ts)
- **与微软 `.dat` 的区分**：同样为 `.dat` 后缀，但 `doubao_usr` 头部 `DictIdUser = 12001`、64B 动态区段布局与微软短语 `mschxudp`（`ms_udp`）及微软自学习 `55 AA 88 81`（`ms_pinyin_udl`）完全不同，`sniff()` 按魔数与结构头精确区分。

### 二进制协议要点

1. **64 字节动态文件头**：记录扩展区 / 槽表 / 值区的偏移与长度，含 `DictIdUser = 12001`、`BuildDate = 20230630`；导入按 header 实际偏移读取以兼容不同版本容器。
2. **动态扩容（无 2500 条硬上限）**：默认最小容器参数 `DefaultExtSize = 140`、`DefaultSlotCount = 2500`、`DefaultDataCapacity = 80000`；`0x1C` 处 `word_cap = slotCount * 4`，导出按词条实际数量自动扩容。
3. **音节表与密文编码**：
   - 键编码为 `36 + OimeEngine 413 音节表下标`（含 `m` / `n`，支持 `lue/nue`）。
   - 值区为「拼音 + UTF-16LE 词面」经 `rotl8 / rotl16` 移位异或加解密。
4. **验真说明（L1）**：当前依据社区逆向规范完成纯 TypeScript 双向实现与单元测试往返校验；待 `imewlconverter` 正式合并 `feat/doubao-user-dict` 分支或获取官方客户端真实样本后，将补充 `tests/fixtures/doubao_usr.dat` 并升级至 L3。

---

## 参考资料与社区讨论

- [studyzy/imewlconverter#438（豆包/微信输入法词库社区讨论）](https://github.com/studyzy/imewlconverter/issues/438)
- [studyzy/imewlconverter · `feat/doubao-user-dict` (`b7ef436`)](https://github.com/studyzy/imewlconverter/commit/b7ef4367599ae6b96e97b791b0873e36c4bed113)
- [taxueseek/ime-lexicon（豆包个人词库底层逆向与工具）](https://github.com/taxueseek/ime-lexicon)
