/**
 * 插件设置的读写层。设置页（page/）通过 magpie.options 保存，MCP 启动时在这里读取，
 * 使页面上的开关真正影响运行时，而不是只存在 plugins.json 里给人看。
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

/** plugins.json 里本插件的选项文件位置，与 library.mjs 的快照路径保持同一目录约定。 */
export function settingsPath(directory) {
  return path.join(directory, 'plugins', PLUGIN_NAME, 'options.json');
}

/** 读取设置；文件不存在或内容损坏时回落到默认值，并保留原因供诊断使用。 */
export function readSettings(directory) {
  const file = settingsPath(directory);
  try {
    return { settings: normalizeSettings(JSON.parse(fs.readFileSync(file, 'utf8'))), file, error: undefined };
  } catch (error) {
    return {
      settings: { ...SETTING_DEFAULTS },
      file,
      error: error.code === 'ENOENT' ? undefined : `无法读取插件设置，已使用默认值：${error.message}`,
    };
  }
}

/** 把设置写回磁盘；只写合法字段，避免把页面的临时状态带进配置文件。 */
export function writeSettings(directory, raw) {
  const file = settingsPath(directory);
  const settings = normalizeSettings(raw);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`);
  return { settings, file };
}
