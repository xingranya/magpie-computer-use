/**
 * 权限自检与引导。
 *
 * Computer Use 需要两项系统授权，缺任何一项都会「工具调通但界面不动」：
 * - 辅助功能（Accessibility）：滚动、点击、按键，读取应用内部界面结构。
 * - 屏幕录制（Screen Capture）：截图。
 *
 * ## 为什么不用 swiftc 子进程探测
 *
 * TCC 的授权绑定在**发起调用的进程**上。用 `swiftc` 编译一个探针再执行，
 * 测到的是那个探针自己的身份，与真正执行 Computer Use 的进程无关——本机实测
 * 子进程读到的结果和宿主进程相反。所以这里直接在宿主进程内调用系统 API。
 *
 * ## 为什么 bun 上可能永远是 false
 *
 * macOS 对**裸可执行文件**（不是 .app bundle）的 TCC 支持不可靠：本机
 * `/Users/…/magpie-bun` 在系统设置里已勾选、TCC 库里也是 `auth_value=2`，
 * 但进程内 `AXIsProcessTrusted()` 仍返回 false。对照本机能正常工作的 CUA 组件
 * （`com.openai.sky.CUAService`、`com.trycua.driver`、`dev.zcode.cua-helper`、
 * `com.deepseek.harness.computer-use`）全部是独立签名的 bundle。
 *
 * 所以本模块除了如实报告状态，还会给出「该给谁授权」的可操作建议，
 * 而不是让用户对着一个永远勾不亮的条目反复尝试。
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** 系统设置里两个授权页的深链。 */
export const SETTINGS_URLS = Object.freeze({
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  screenCapture: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
});

const APPLICATION_SERVICES = '/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices';
const CORE_GRAPHICS = '/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics';

/**
 * 在**当前进程**内读取权限。返回 true / false；读不到时返回 null（不谎报）。
 *
 * Bun 用 bun:ffi，Node 用 process.binding 不可靠，因此 Node 下退回读取
 * 已授权列表并比对自身路径——只能判断「TCC 里记了」，不能判断「运行时生效」，
 * 这种情况返回 null 并在 note 里说明。
 */
export async function readPermissionInProcess() {
  const result = { accessibility: null, screenCapture: null, note: undefined, method: 'none' };

  // Bun：直接 FFI 调用，读到的是本进程的真实状态。
  // 用动态 import 而不是全局 Bun：ESM 下没有全局 Bun，只有 bun:ffi 能拿到。
  if (typeof process.versions.bun === 'string') {
    let ffi;
    try {
      ffi = await import('bun:ffi');
    } catch (error) {
      result.note = `无法加载 bun:ffi：${String(error?.message ?? error).slice(0, 160)}`;
      return result;
    }
    const load = (lib, symbol) => {
      const handle = ffi.dlopen(lib, { [symbol]: { args: [], returns: ffi.FFIType.bool } });
      return Boolean(handle.symbols[symbol]());
    };
    try {
      result.accessibility = load(APPLICATION_SERVICES, 'AXIsProcessTrusted');
      result.method = 'bun:ffi';
    } catch (error) {
      result.note = `无法在进程内读取辅助功能状态：${String(error?.message ?? error).slice(0, 160)}`;
    }
    try {
      result.screenCapture = load(CORE_GRAPHICS, 'CGPreflightScreenCaptureAccess');
      result.method = 'bun:ffi';
    } catch (error) {
      result.note = `${result.note ? `${result.note}；` : ''}无法在进程内读取屏幕录制状态：${String(error?.message ?? error).slice(0, 160)}`;
    }
    return result;
  }

  // Node：没有稳定的 FFI，只能查 TCC 库里的登记情况。
  try {
    const out = execFileSync('sqlite3', [
      '/Library/Application Support/com.apple.TCC/TCC.db',
      "SELECT client FROM access WHERE service='kTCCServiceAccessibility';",
    ], { encoding: 'utf8', timeout: 8000 });
    const self = fs.realpathSync(process.execPath);
    const listed = out.split('\n').some(line => line.trim() && (line.trim() === self || line.trim() === process.execPath));
    result.note = listed
      ? 'TCC 中已登记本可执行文件，但 Node 下无法确认运行时是否生效；以 Bun 启动的 MCP 为准。'
      : '本可执行文件未出现在 TCC 的辅助功能列表里。';
    result.method = 'tcc-db';
  } catch {
    result.note = '无法读取 TCC 库（需要完全磁盘访问权限），也无法在进程内调用系统 API。';
  }
  return result;
}

let cached;

/** 探测权限；结果缓存在进程内。权限变更需要新进程才会重新读取。 */
export async function probePermissions({ force = false } = {}) {
  if (cached && !force) return cached;
  if (process.platform !== 'darwin') {
    cached = { platform: process.platform, supported: false, accessibility: null, screenCapture: null, host: process.execPath, note: '仅 macOS 需要这两项授权' };
    return cached;
  }
  const inProcess = await readPermissionInProcess();
  cached = {
    platform: 'darwin',
    supported: true,
    accessibility: inProcess.accessibility,
    screenCapture: inProcess.screenCapture,
    host: process.execPath,
    method: inProcess.method,
    note: inProcess.note,
  };
  return cached;
}

/** 权限是否齐全；任何一项不是明确的 true 都算未就绪，避免把不确定当成已授权。 */
export function permissionsReady(info) {
  return info.accessibility === true && info.screenCapture === true;
}

/**
 * 判断当前宿主是不是裸可执行文件。裸二进制在 macOS 上的 TCC授权可能永不生效，
 * 需要换成 bundle 形式才能稳定拿到辅助权限。
 */
export function hostIsBareExecutable() {
  const exe = process.execPath;
  return !/\.app\/Contents\/MacOS\//.test(exe);
}

/** 打开系统设置里对应的授权页。只打开页面，不代替用户点开关。 */
export function openSettingsPane(which, { run = execFileSync } = {}) {
  const url = SETTINGS_URLS[which];
  if (!url) throw new Error(`未知的授权页：${which}`);
  run('open', [url], { stdio: 'ignore' });
  return { opened: which, url };
}

/** 需要用户授予权限的可执行文件路径，用于在页面与日志里写清「给谁授权」。 */
export function hostExecutable() {
  return process.execPath;
}

/** 生成给人看的诊断说明；缺权限时把「为什么勾了还不生效」一并说清。 */
export function describePermissions(info) {
  const missing = [];
  if (info.accessibility !== true) missing.push('辅助功能');
  if (info.screenCapture !== true) missing.push('屏幕录制');
  if (!missing.length) return undefined;

  const lines = [
    `缺少系统授权：${missing.join('、')}。`,
    `请在「系统设置 → 隐私与安全性」里为 ${info.host} 勾选。`,
  ];
  if (hostIsBareExecutable()) {
    lines.push(
      '注意：当前宿主是裸可执行文件（不是 .app bundle）。macOS 对这类二进制的 TCC授权可能不生效——' +
      '本机实测该路径在系统设置里已勾选、TCC 库中也记为允许，但进程内检测仍返回 false。' +
      '本机能正常工作的 CUA 组件（com.openai.sky.CUAService、com.trycua.driver、dev.zcode.cua-helper、' +
      'com.deepseek.harness.computer-use）全部是独立签名的 bundle。若勾选后仍无效，需要以 bundle 形式运行控制端。');
  }
  if (info.note) lines.push(info.note);
  return lines.join(' ');
}
