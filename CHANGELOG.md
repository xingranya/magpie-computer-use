# 变更记录

## 0.6.0

- **新增权限自检与引导**：新增 `src/permissions.mjs`，在**宿主进程内**用 `bun:ffi` 调用 `AXIsProcessTrusted` 与 `CGPreflightScreenCaptureAccess` 读取真实权限状态。
- **修正探测方式**：最初版本用 `swiftc` 编译探针再执行，测到的是探针自己的 TCC 身份，与真正执行 Computer Use 的进程无关——本机实测子进程结果与宿主相反。TCC 的授权绑定在发起调用的进程上，必须进程内检测。ESM 下没有全局 `Bun`，改用 `await import('bun:ffi')`；Node 下无稳定 FFI，退回查 TCC 登记并明确标注「无法确认运行时是否生效」，不谎报。
- **诊断出裸可执行文件的 TCC 限制**：本机 `/Users/…/magpie-bun` 在系统设置里已勾选、TCC 库中为 `auth_value=2`，但进程内检测仍为 false。对照本机能正常工作的 CUA 组件（`com.openai.sky.CUAService`、`com.trycua.driver`、`dev.zcode.cua-helper`、`com.deepseek.harness.computer-use`）全部是独立签名的 .app bundle。`describePermissions` 因此会在宿主是裸二进制时直接说明这一点，而不是让用户对着一个勾不亮的条目反复尝试。
- **修掉「工具调通但界面不动」的静默失败**：缺辅助功能时，滚动、点击、按键全部被系统丢弃，AX 树只到窗口外框，WebView 内容读不到，而工具调用却返回成功。现在 MCP 启动时检测并在 stderr 明确告警，同时把状态写回设置供页面展示。
- **设置页新增「系统授权」区**：两项权限各自显示状态点与徽标（已授权 / 未授权 / 未检测），并写明需要勾选哪个可执行文件。「打开设置」按钮把意图写进 options，MCP 下次启动时用深链打开对应系统设置页，读走即清空，只生效一次。
- **设置存储改到正确位置**：设置页通过 `magpie.options` 读写的是 magpie 的 `plugins.json` 里本插件条目的 `options`，不是插件目录下的私有 `options.json`。`src/settings.mjs` 改为读写前者，页面改动才真正传到运行时；写权限诊断时只动 `_permissionStatus` 一个键，保留用户的全部设置与其他插件条目。
- 设置页在 sandbox 里运行（无网络、不能执行命令），因此不自己探测权限，只展示 MCP 写回的状态——这符合 magpie 页面能力的边界。
- 版本号升至 0.6.0；测试 71 项全通过（`tests/settings.test.mjs` 按新的存储位置重写，新增权限状态与意图消费的用例）。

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
