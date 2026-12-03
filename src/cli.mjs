/**
 * 工作流入口 ②：Agent 根据资源库配置执行 bin/magpie-computer-use.mjs mcp，进入 main()。
 * 主路径：loadOptions 自动发现 → requireRuntime 预检 → runBridge 接收工具调用。
 */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { loadOptions, status, runtimePaths } from './config.mjs';
import { prepareRuntime, verifyOfficialApp } from './bootstrap.mjs';
import { readSettings, writePermissionStatus, takePendingPane, SETTING_DEFAULTS } from './settings.mjs';
import { probePermissions, permissionsReady, hostExecutable, openSettingsPane } from './permissions.mjs';

/**
 * MCP 由 Agent 启动，自己找不到 magpie 配置目录：登记条目用 --config-dir 传进来，
 * 环境变量 MAGPIE_COMPUTER_USE_CONFIG_DIR 作为后备。都没有时返回 undefined，
 * 设置层随即回落到默认值——不传设置也要能正常启动。
 */
function magpieDirectory(argValue, env = process.env) {
  for (const value of [argValue, env.MAGPIE_COMPUTER_USE_CONFIG_DIR]) {
    if (typeof value === 'string' && path.isAbsolute(value)) return value;
  }
  return undefined;
}

export function parseArgs(argv) {
  const args = [...argv];
  const command = args.shift() || 'help';
  const values = {};
  while (args.length) {
    const flag = args.shift();
    if (['--json', '--help', '-h', '--gateway'].includes(flag)) { values[flag.replace(/^--?/, '')] = true; continue; }
    if (!['--config', '--app', '--surface', '--config-dir'].includes(flag)) throw new Error(`未知参数：${flag}`);
    if (!args.length || args[0].startsWith('--')) throw new Error(`${flag} 缺少值。`);
    // --config-dir → configDir，避免带连字符的键名在后续代码里变成 args['config-dir']。
    values[flag.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = args.shift();
  }
  return { command, ...values };
}
export function assertRuntimeEnvironment(env = process.env) {
  if (env.LCU_ALLOW_AGENT_HOST_APPROVAL === '1') throw new Error('请移除 LCU_ALLOW_AGENT_HOST_APPROVAL=1；本插件不允许控制承载 Agent 的应用。');
  if (['off', 'disabled'].includes(env.LCU_NODE_REPL_SANDBOX?.toLowerCase())) throw new Error('本插件不启用关闭运行时沙箱的选项。');
}
async function requireRuntime(options) {
  const info = status(options);
  if (!info.supportedPlatform) throw new Error('此版本支持 Apple Silicon macOS。');
  if (!info.runtimePrepared) throw new Error('缺少本机 Codex 的完整 Computer Use 运行时，请更新官方桌面应用后重连 MCP。');
  if (!info.dependenciesInstalled) throw new Error('插件依赖不完整：请在 magpie 的扩展页面重新安装或更新本插件。');
  // 校验必须在当前可信 launcher 中完成，不能先执行候选包内的 Node 再让它自验。
  const { inspectRuntime } = await import('./gateway/entry.mjs');
  inspectRuntime(options.appPath);
  return runtimePaths(options);
}
// CLI 仅供 magpie 生成的 MCP 条目和开发诊断使用；用户从扩展页面安装。
const help = `magpie Computer Use · 内部入口与开发诊断\n\n请从 magpie“扩展”添加插件，MCP 会自动加入资源库。\n\n  mcp                    启动资源库条目调用的 stdio MCP\n  prepare                校验官方运行时\n  status [--json]        只读环境信息\n  doctor [--json]        原始运行时只读发现\n\n  --gateway              允许在无审批界面的宿主里由网关代批应用授权\n                         （等价的 MAGPIE_COMPUTER_USE_GATEWAY=1）\n  --app /Applications/ChatGPT.app  仅开发诊断临时覆盖应用路径\n  --surface native|javascript   内部工具接口（默认十工具）\n`;

/**
 * 读取空闲超时。未设置或非法时回落到默认值；显式 0 才表示「不自动退出」。
 * 旧实现用 `Number(env ?? 0)`，未设置时得到 0，等于悄悄关掉了空闲回收，MCP 进程会常驻。
 */
export function resolveIdleTimeout(env = process.env, fallback) {
  const raw = env.MAGPIE_COMPUTER_USE_IDLE_TIMEOUT;
  if (raw === undefined || String(raw).trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error('MAGPIE_COMPUTER_USE_IDLE_TIMEOUT 必须是非负毫秒数；留空则使用默认值。');
  }
  return value;
}
export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help || args.h || ['help', '--help', '-h'].includes(args.command)) { process.stdout.write(help); return; }
  // --config 仅兼容 0.4 资源库 argv，不再读取其文件或沿用其中的覆盖设置。
  // 正常 mcp 入口走自动发现；--app 只给开发诊断临时指定完整官方应用。
  const loaded = loadOptions(args.app ? { options: { appPath: args.app } } : {});
  if (args.surface && !['native', 'javascript'].includes(args.surface)) throw new Error('--surface 必须是 native 或 javascript。');
  const options = loaded;
  if (args.command === 'status') {
    process.stdout.write(JSON.stringify({ ...status(options), permissions: probePermissions() }, null, 2) + '\n');
    return;
  }
  if (args.command === 'prepare') {
    assertRuntimeEnvironment();
    const info = await prepareRuntime(options, { onProgress: message => process.stderr.write(`${message}\n`) });
    process.stdout.write(JSON.stringify(info, null, 2) + '\n'); return;
  }
  // 这是资源库实际启动的主分支；其余命令是只读诊断或运行时检查。
  if (args.command === 'mcp') {
    assertRuntimeEnvironment();
    const paths = await requireRuntime(options);
    // 设置页保存的选项优先于默认值；命令行与合法的环境变量再覆盖一层。
    const directory = magpieDirectory(args.configDir);
    const { settings, status: previousStatus, error: settingsError } = directory
      ? readSettings(directory)
      : { settings: { ...SETTING_DEFAULTS }, status: undefined, error: undefined };
    if (settingsError) process.stderr.write(`${settingsError}\n`);

    // 权限缺失时工具能调通但界面不会动：先检测、写回状态供设置页展示，再明确告警。
    const perm = probePermissions();
    if (!permissionsReady(perm)) {
      const missing = [
        perm.accessibility === true ? null : '辅助功能',
        perm.screenCapture === true ? null : '屏幕录制',
      ].filter(Boolean);
      process.stderr.write(
        `[magpie-computer-use] 缺少系统授权：${missing.join('、')}。` +
        `请在「系统设置 → 隐私与安全性」里为 ${hostExecutable()} 勾选；` +
        `未授权辅助功能时滚动与点击不会生效。\n`);
    }
    if (directory) {
      try {
        writePermissionStatus(directory, {
          accessibility: perm.accessibility,
          screenCapture: perm.screenCapture,
          host: hostExecutable(),
          error: perm.error,
          checkedAt: new Date().toISOString(),
        });
      } catch (error) {
        process.stderr.write(`[magpie-computer-use] 无法写回权限状态：${error.message}\n`);
      }
      // 设置页只能写下意图，实际打开系统设置这一步在这里做；读走即清空，只生效一次。
      const pending = takePendingPane(directory);
      if (['accessibility', 'screenCapture'].includes(pending)) {
        try { openSettingsPane(pending); } catch { /* 打不开不影响启动 */ }
      }
    }
    // paths 已经过当前可信 launcher 的签名预检，桥接层此后才允许启动候选包内的 Node。
    const { runBridge } = await import('./bridge.mjs');
    const idleTimeoutMs = resolveIdleTimeout(process.env, settings.idleTimeoutMs);
    const bridge = await runBridge({
      toolSurface: args.surface || settings.toolSurface,
      runtimeCommand: paths.runtimeCommand,
      clientModulePath: paths.clientModulePath,
      requestTimeoutMs: settings.requestTimeoutMs,
      idleTimeoutMs,
      // --gateway 或设置页开关任一开启都生效。
      gateway: Boolean(args.gateway) || settings.gatewayApproval,
    });
    // 保持 stdio MCP 进程存活，直到 Agent 断开、取消、空闲或收到退出信号。
    await bridge.closed; return;
  }
  if (args.command === 'doctor') {
    assertRuntimeEnvironment();
    const paths = await requireRuntime(options);
    await verifyOfficialApp(options.appPath);
    const { inspectRuntime } = await import('./gateway/entry.mjs');
    const runtime = await inspectRuntime(options.appPath);
    const { createCuaClient } = await import('../vendor/lcu-client/client.mjs');
    const client = createCuaClient({ command: paths.runtimeCommand, onElicitation: async () => ({ action: 'cancel' }) });
    const sessionId = `magpie-doctor-${randomUUID()}`;
    const turnId = `${sessionId}-check`;
    try {
      await client.connect();
      const result = await client.call('js', { code: 'const apps = await cua.listApps({emit: false}); nodeRepl.write({nativeAppService: true, appCount: apps.length});', timeout_ms: 20000 }, { sessionId, turnId });
      if (result.isError) throw new Error(result.content?.filter(block => block.type === 'text').map(block => block.text).join('\n') || '原生应用发现失败');
      const text = result.content?.filter(block => block.type === 'text').map(block => block.text).join('\n') || '';
      if (!/nativeAppService: true/.test(text)) throw new Error('原生应用发现未返回预期结果');
      const info = { ...status(options), originalAppSignatureVerified: true, runtime,
        runtimeTransportTools: client.publicTools().map(tool => tool.name), publicTools: (await import('./native-tools.mjs')).NATIVE_TOOLS.map(tool => tool.name), nativeDiscovery: { passed: true, appCount: Number(/appCount:\s*(\d+)/.exec(text)?.[1]) },
        appControlAttempted: false, permissionPromptsAutomaticallyApproved: 0 };
      await client.turnEnded({ sessionId, turnId, event: 'Stop' });
      process.stdout.write(JSON.stringify(info, null, 2) + '\n');
    } finally { await client.close(); }
    return;
  }
  throw new Error(`未知命令：${args.command}；用 --help 查看。`);
}
