# 变更记录

## 0.5.1

- **新增设置页**（`magpie.page`）：网关代批、单次调用上限、空闲回收、surface 四项可在 magpie 窗口里改，写入 `plugins/magpie-computer-use/options.json`，MCP 通过 `--config-dir` 读回。新增 `src/settings.mjs` 作为唯一收敛点，非法值回落默认值而不报错。
- 资源库登记条目改为 `mcp --gateway --config-dir <magpie 配置目录>`；`acceptedDefinition` 同时兼容旧的 `mcp`、`mcp --gateway`、`mcp --config <snapshot>` 形态，保留用户的 Agent 选择与自定义字段。
- `scripts/check.mjs` 允许声明设置页（设置页是 magpie 官方能力），并改为校验页面文件与 `files` 包含 `page`。
- 新增 `tests/settings.test.mjs`（共 66 项测试全通过）。

- **修复无审批界面的宿主里 Computer Use 永久不可用**：`bridge.mjs` 原先把「客户端不支持 elicitation」一律判 `cancel`，导致 DSH 等宿主每次授权应用都返回 `not approved`。现改为先判网关代批、再判取消，并把 `dsh`、`deepseek`、`codex` 等无审批 UI 的客户端纳入代批名单。
- **修复网关判定被 signal 早退吞掉**：MCP 请求普遍携带 signal，原顺序下 `signal.aborted` 先返回 `cancel`，使 `--gateway` 在真实调用中失效。判定顺序调整为：宿主守卫 → 网关代批 → 关闭/取消。
- **资源库登记默认带 `--gateway`**：`libraryMcpDefinition` 生成 `mcp --gateway`，新装用户开箱即用，无需手改 `library.json`。同时把旧的 `mcp`、`mcp --config <snapshot>` 形态继续视为本插件登记，保留用户的 Agent 选择、禁用工具与自定义字段。
- **修复空闲超时被静默关闭**：`cli.mjs` 原用 `Number(env ?? 0)`，环境变量未设置时得到 `0`，等于永久禁用空闲回收，MCP 进程常驻。新增 `resolveIdleTimeout`：未设置或空白回落默认值，显式 `0` 才表示不退出，非法值给出可定位报错。
- **修复 `cleanup.mjs` 直接执行时的裸崩溃**：缺参数时原抛 `SyntaxError: JSON Parse error`，现给出中文提示并以退出码 2 结束。
- 补齐 `--gateway` 的 `--help` 说明，并在网关未识别时向 stderr 输出可操作的提示。
- 新增 `tests/gateway-approval.test.mjs` 与 `tests/idle-timeout.test.mjs`（56 项测试全通过）。

## 0.5.0

- 将插件类型声明为 `magpie.kind: "middleware"`（中间件）。

- 添加窗口与光标图标，按 `magpie.icon` 规范内嵌，重排 README 与安装说明。
- 补齐卸载后的 MCP 自动清理：精确认领条目、安装记录宽限确认、独立监视、分发账本重试、重装竞争恢复；普通退出与停用不删除。

- 修复 npm/Bun 提升安装依赖后误报缺失的问题，依赖检查改用标准模块解析。
- 补齐 npm 发布元数据、magpie 搜索关键词、仓库链接与按包名安装说明。

- 删除独立设置页及路径、Chrome、超时选项；每次 MCP 启动自动发现完整本机 Codex，支持运行中应用、标准目录、Spotlight 和重命名应用，执行前保留官方身份及深签名校验。
- 由原始运行时沿用与桌面 Always-allowed apps 共用的持久应用批准；新应用询问仍走原始 elicitation，不读取登录凭据或转借其他会话临时授权。
- 沿用原生 Sky 模块与正常继承的连接环境，不扫描其他 session pipe。内部 MCP 预算仅负责本连接管理，不承诺与 Codex 所有行为一致。
- 新资源库条目不使用选项快照；旧精确 `mcp --config` 格式仅作兼容，不读取旧文件，保留已有 Agent 选择。
- 浏览器按原始组件可用性启用对应服务，保持默认十操作工具。新版验证与 0.4 历史结果分开记录。

## 0.4.0（历史开发版本，未发布）

- magpie 扩展加载后自动登记资源库 MCP，用户选择 Agent；当时包含独立设置页和私有选项快照。
- 提供十操作工具，保留官方原始运行时、授权、图片和清理；修复原始 REPL 跨 cell 目标丢失问题。
- 在指定 magpie、Claude Code 和自有 AppKit fixture 完成历史验收，滚动方向有未查明限制。

详细版本与测试边界见 [验证记录](docs/VERIFICATION.md)。
