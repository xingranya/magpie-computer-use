import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  normalizeSettings, readSettings, writePermissionStatus, takePendingPane,
  SETTING_DEFAULTS, STATUS_KEY, pluginsPath,
} from '../src/settings.mjs';

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mcu-settings-'));

/** 造一份含本插件条目的 plugins.json。 */
function seed(directory, options) {
  fs.writeFileSync(pluginsPath(directory), JSON.stringify({
    plugins: [
      { spec: 'github:someone/other-plugin', autoUpdate: 'on' },
      { spec: 'github:xingranya/magpie-computer-use', autoUpdate: 'on', options },
    ],
  }, null, 2));
}

const readRaw = directory => JSON.parse(fs.readFileSync(pluginsPath(directory), 'utf8'));
const entryOptions = directory => readRaw(directory).plugins.find(p => p.spec.endsWith('magpie-computer-use')).options;

test('未提供的字段回落到默认值，非法字段不抛错', () => {
  assert.deepEqual(normalizeSettings(undefined), SETTING_DEFAULTS);
  assert.deepEqual(normalizeSettings({}), SETTING_DEFAULTS);
  assert.deepEqual(normalizeSettings({ idleTimeoutMs: 'abc', toolSurface: 'nope' }), SETTING_DEFAULTS);
});

test('网关开关只接受布尔值，字符串 "false" 不会被当成 true', () => {
  assert.equal(normalizeSettings({ gatewayApproval: false }).gatewayApproval, false);
  assert.equal(normalizeSettings({ gatewayApproval: 'false' }).gatewayApproval, SETTING_DEFAULTS.gatewayApproval);
});

test('超时接受 0 与非负数，请求超时为 0 时回落到默认值', () => {
  assert.equal(normalizeSettings({ idleTimeoutMs: 0 }).idleTimeoutMs, 0);
  assert.equal(normalizeSettings({ idleTimeoutMs: 5000 }).idleTimeoutMs, 5000);
  assert.equal(normalizeSettings({ requestTimeoutMs: 0 }).requestTimeoutMs, SETTING_DEFAULTS.requestTimeoutMs);
  assert.equal(normalizeSettings({ requestTimeoutMs: -5 }).requestTimeoutMs, SETTING_DEFAULTS.requestTimeoutMs);
});

test('surface 只接受 native 与 javascript', () => {
  assert.equal(normalizeSettings({ toolSurface: 'javascript' }).toolSurface, 'javascript');
  assert.equal(normalizeSettings({ toolSurface: 'shell' }).toolSurface, SETTING_DEFAULTS.toolSurface);
});

test('清单缺失时返回默认值且不报错', () => {
  const directory = tempDir();
  const { settings, error } = readSettings(directory);
  assert.deepEqual(settings, SETTING_DEFAULTS);
  assert.equal(error, undefined);
});

test('清单损坏时返回默认值并给出原因', () => {
  const directory = tempDir();
  fs.writeFileSync(pluginsPath(directory), '{ not json');
  const { settings, error } = readSettings(directory);
  assert.deepEqual(settings, SETTING_DEFAULTS);
  assert.match(error, /无法读取 magpie 插件清单/);
});

test('从 plugins.json 的条目 options 读回设置', () => {
  const directory = tempDir();
  seed(directory, { gatewayApproval: false, idleTimeoutMs: 1000 });
  const { settings } = readSettings(directory);
  assert.equal(settings.gatewayApproval, false);
  assert.equal(settings.idleTimeoutMs, 1000);
  // 未写的字段用默认值补齐
  assert.equal(settings.requestTimeoutMs, SETTING_DEFAULTS.requestTimeoutMs);
});

test('写权限状态不影响用户设置，也不碰其他插件条目', () => {
  const directory = tempDir();
  seed(directory, { gatewayApproval: false, idleTimeoutMs: 1000 });
  writePermissionStatus(directory, { accessibility: false, screenCapture: true, host: '/x/node' });

  const options = entryOptions(directory);
  assert.equal(options.gatewayApproval, false, '用户设置必须原样保留');
  assert.equal(options.idleTimeoutMs, 1000);
  assert.equal(options[STATUS_KEY].accessibility, false);
  assert.equal(options[STATUS_KEY].screenCapture, true);

  const other = readRaw(directory).plugins.find(p => p.spec === 'github:someone/other-plugin');
  assert.deepEqual(other, { spec: 'github:someone/other-plugin', autoUpdate: 'on' });
});

test('权限状态能被读回，供设置页展示', () => {
  const directory = tempDir();
  seed(directory, {});
  writePermissionStatus(directory, { accessibility: true, screenCapture: false, host: '/x/node' });
  const { status } = readSettings(directory);
  assert.equal(status.accessibility, true);
  assert.equal(status.screenCapture, false);
});

test('插件条目不存在时不写入，返回原因', () => {
  const directory = tempDir();
  fs.writeFileSync(pluginsPath(directory), JSON.stringify({ plugins: [] }));
  const result = writePermissionStatus(directory, { accessibility: true });
  assert.equal(result.written, false);
  assert.match(result.reason, /条目不存在/);
});

test('设置页留下的意图读走即清空，只生效一次', () => {
  const directory = tempDir();
  seed(directory, { gatewayApproval: true, _pendingPane: 'accessibility' });
  assert.equal(takePendingPane(directory), 'accessibility');
  assert.equal(takePendingPane(directory), undefined, '第二次不应再返回');
  // 清掉意图后用户设置仍在
  assert.equal(entryOptions(directory).gatewayApproval, true);
  assert.equal('_pendingPane' in entryOptions(directory), false);
});

test('没有意图时返回 undefined 且不改文件', () => {
  const directory = tempDir();
  seed(directory, { gatewayApproval: false });
  const before = fs.readFileSync(pluginsPath(directory), 'utf8');
  assert.equal(takePendingPane(directory), undefined);
  assert.equal(fs.readFileSync(pluginsPath(directory), 'utf8'), before);
});
