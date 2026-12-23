# v0.11.2 · 模型用量统计

模型选择筛选相互独立：工具栏模型筛选不再联动下方用量统计与请求次数大卡。

## 修复

- 工具栏「请选择模型」筛选仅作用于「消耗概览」与「月度用量」。
- 「用量统计」面板的数据始终基于全部模型计算，仅由自身的「单模型 Token 消耗」下拉选择当前模型，不受工具栏筛选影响。
- 「请求次数」面板的数据始终基于全部模型计算，仅由自身的「单模型请求次数」下拉选择当前模型，不受工具栏筛选或用量统计选择影响。
- 工具栏、用量统计、请求次数三个模型状态分别保存，各自独立切换；切换任一下拉不会改变其他面板的模型选择或统计结果。

## 验证

- `npm run check`、`npm run smoke` 通过。
- 使用演示数据预览验证：工具栏选中单个模型时，消耗概览按该模型汇总，而用量统计与请求次数图例仍包含全部模型。

## 安装 / Install

下载 `qoder-token-usage-0.11.2.zip`，在 Qoder CN 的扩展 / 插件管理中以本地插件 ZIP 导入并启用，然后重载插件或重启 Qoder。
Download `qoder-token-usage-0.11.2.zip` and import it in Qoder CN's Extensions / Plugins manager, then reload plugins or restart Qoder.
