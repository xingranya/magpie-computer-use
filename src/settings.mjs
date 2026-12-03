/**
 * 插件设置的读写层。
 *
 * 设置存在 magpie 的 plugins.json 里本插件条目的 options 字段——这是设置页
 * 通过 magpie.options.get/set 真正读写的同一处。MCP 由 Agent 启动，靠
 * --config-dir 拿到配置目录后在这里读回，页面上的开关才会影响运行时。
 */
import fs from 'node:fs';
import path from 'node:path';

export const PLUGIN_NAME = 'magpie-computer-use';

/** 设置的默认值；页面展示与运行时回落都以这里为准。 */
export const SETTING_DEFAULTS = Object.freeze({
  /** 无审批界面的宿主里由网关代批应用授权。 */
  gatewayApproval: true,
  /** 空闲多少毫秒后回收 MCP 连接；0 表示不自动退出。 */
  idleTimeoutMs: 300000,
  /** 单次工具调用的等待上限。 */
  requestTimeoutMs: 120000,
  /** 工具接口：native 为十个原生工具，javascript 为 cua_repl 代码执行。 */
  toolSurface: 'native',
});

/** 只由运行时写入、供设置页展示的诊断字段，不参与 normalize。 */
export const STATUS_KEY = '_permissionStatus';

const TOOL_SURFACES = Object.freeze(['native', 'javascript']);

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 把任意来源的设置收敛成合法值。任何非法项都回落到默认值而不是抛错，
 * 因为设置页存的是用户手改的 JSON，一个坏字段不该让整个 MCP 起不来。
 */
export function normalizeSettings(raw) {
  const input = isPlainObject(raw) ? raw : {};
  const out = { ...SETTING_DEFAULTS };

  if (typeof input.gatewayApproval === 'boolean') out.gatewayApproval = input.gatewayApproval;

  for (const key of ['idleTimeoutMs', 'requestTimeoutMs']) {
    const value = Number(input[key]);
    if (Number.isFinite(value) && value >= 0) out[key] = Math.trunc(value);
  }
  // 请求超时必须为正，否则每次调用都会立刻超时。
  if (out.requestTimeoutMs <= 0) out.requestTimeoutMs = SETTING_DEFAULTS.requestTimeoutMs;

  if (TOOL_SURFACES.includes(input.toolSurface)) out.toolSurface = input.toolSurface;

  return out;
}

export function pluginsPath(directory) {
  return path.join(directory, 'plugins.json');
}

/** 在 plugins.json 里找到本插件条目的下标；找不到返回 -1。 */
function findEntry(plugins, pluginName) {
  const list = Array.isArray(plugins) ? plugins : [];
  // 条目用 spec 或 name 标识，两者都认，避免不同 magpie 版本的写法差异。
  return list.findIndex(entry => {
    if (!isPlainObject(entry)) return false;
    const spec = String(entry.spec ?? '');
    const name = String(entry.name ?? entry.id ?? '');
    return spec.endsWith(`/${pluginName}`) || spec === pluginName || name === pluginName;
  });
}

function readPlugins(directory) {
  try {
    const value = JSON.parse(fs.readFileSync(pluginsPath(directory), 'utf8'));
    return isPlainObject(value) && Array.isArray(value.plugins) ? value : { plugins: [] };
  } catch (error) {
    if (error.code === 'ENOENT') return { plugins: [] };
    throw new Error(`无法读取 magpie 插件清单：${error.message}`);
  }
}

/** 读取设置；清单缺失、条目缺失或 options 损坏时回落到默认值。 */
export function readSettings(directory) {
  const file = pluginsPath(directory);
  try {
    const data = readPlugins(directory);
    const index = findEntry(data.plugins, PLUGIN_NAME);
    const raw = index >= 0 ? data.plugins[index]?.options : undefined;
    return { settings: normalizeSettings(raw), status: isPlainObject(raw) ? raw[STATUS_KEY] : undefined, file, error: undefined };
  } catch (error) {
    return { settings: { ...SETTING_DEFAULTS }, status: undefined, file, error: error.message };
  }
}

/** 读走并清空设置页留下的意图，避免每次启动都重复打开系统设置。 */
export function takePendingPane(directory) {
  const file = pluginsPath(directory);
  try {
    const data = readPlugins(directory);
    const index = findEntry(data.plugins, PLUGIN_NAME);
    if (index < 0) return undefined;
    const entry = data.plugins[index];
    if (!isPlainObject(entry.options) || entry.options._pendingPane === undefined) return undefined;
    const pending = entry.options._pendingPane;
    delete entry.options._pendingPane;
    fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
    return pending;
  } catch {
    return undefined;
  }
}

/**
 * 只写运行时的权限诊断，不动用户设置。
 * 设置页据此显示「上次启动时检测到什么」，避免页面自己去探测（页面在沙箱里，做不到）。
 */
export function writePermissionStatus(directory, status) {
  const file = pluginsPath(directory);
  const data = readPlugins(directory);
  const index = findEntry(data.plugins, PLUGIN_NAME);
  if (index < 0) return { written: false, reason: '插件条目不存在，跳过写入诊断状态' };
  const entry = data.plugins[index];
  entry.options = { ...(isPlainObject(entry.options) ? entry.options : {}), [STATUS_KEY]: status };
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  return { written: true, file };
}
