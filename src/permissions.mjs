/**
 * 权限自检与引导。
 *
 * Computer Use 需要两项系统授权，缺任何一项都会表现为「工具调用成功但界面没动」：
 * - 辅助功能（Accessibility）：滚动、点击、按键。缺它时 AX 树只到窗口外框，WebView 内容读不到。
 * - 屏幕录制（Screen Capture）：截图。
 *
 * 这里只做检测和引导，不尝试绕过 TCC。授权只能由用户在系统设置里给出。
 */
import { execFileSync } from 'node:child_process';
import os from 'node:os';

/** 系统设置里两个授权页的深链。 */
export const SETTINGS_URLS = Object.freeze({
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  screenCapture: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
});

/**
 * 用一个最小的 Swift 探针读取真实权限状态。
 * 不用 osascript 判「UI elements enabled」：那读的是终端类应用自己的授权，不是本进程的。
 */
const PROBE_SOURCE = `
import Foundation
import ApplicationServices
import CoreGraphics
var ax = AXIsProcessTrusted()
var sc = false
if #available(macOS 10.15, *) { sc = CGPreflightScreenCaptureAccess() }
print("AX=\\(ax ? 1 : 0)")
print("SC=\\(sc ? 1 : 0)")
`;

let cached;

/**
 * 探测权限。结果缓存在进程内，因为权限在进程生命周期里不会变；
 * 用户在系统设置里改完后需要重连 MCP（新进程）才会重新读取。
 */
export function probePermissions({ force = false, run = execFileSync } = {}) {
  if (cached && !force) return cached;
  if (process.platform !== 'darwin') {
    cached = { platform: process.platform, supported: false, accessibility: null, screenCapture: null, error: '仅 macOS 需要这两项授权' };
    return cached;
  }
  const dir = os.tmpdir();
  const src = `${dir}/mcu-perm-probe.swift`;
  const bin = `${dir}/mcu-perm-probe`;
  try {
    run('tee', [src], { input: PROBE_SOURCE });
    run('swiftc', ['-O', src, '-o', bin], { stdio: 'pipe', timeout: 60_000 });
    const out = run(bin, [], { encoding: 'utf8', timeout: 20_000 });
    const accessibility = /AX=1/.test(out);
    const screenCapture = /SC=1/.test(out);
    cached = { platform: 'darwin', supported: true, accessibility, screenCapture, error: undefined };
  } catch (error) {
    // 探针编译失败（未装命令行工具）时不谎报：返回未知，让页面提示手动核对。
    cached = {
      platform: 'darwin', supported: true, accessibility: null, screenCapture: null,
      error: `无法读取权限状态：${String(error?.message ?? error).slice(0, 200)}`,
    };
  }
  return cached;
}

/** 权限是否齐全；未知按「未就绪」处理，避免把不确定当成已授权。 */
export function permissionsReady(info = probePermissions()) {
  return info.accessibility === true && info.screenCapture === true;
}

/** 打开系统设置里对应的授权页。只打开页面，不代替用户点开关。 */
export function openSettingsPane(which, { run = execFileSync } = {}) {
  const url = SETTINGS_URLS[which];
  if (!url) throw new Error(`未知的授权页：${which}`);
  run('open', [url], { stdio: 'ignore' });
  return { opened: which, url };
}

/** 需要用户授予权限的那个可执行文件，用于在页面上写清「给谁授权」。 */
export function hostExecutable() {
  return process.execPath;
}
