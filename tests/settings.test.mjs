import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeSettings, readSettings, writeSettings, SETTING_DEFAULTS, settingsPath } from '../src/settings.mjs';

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mcu-settings-'));

test('未提供的字段回落到默认值，非法字段不抛错', () => {
  assert.deepEqual(normalizeSettings(undefined), SETTING_DEFAULTS);
  assert.deepEqual(normalizeSettings({}), SETTING_DEFAULTS);
  assert.deepEqual(normalizeSettings({ idleTimeoutMs: 'abc', toolSurface: 'nope' }), SETTING_DEFAULTS);
});

test('网关开关只接受布尔值，字符串 "false" 不会被当成 true', () => {
  assert.equal(normalizeSettings({ gatewayApproval: false }).gatewayApproval, false);
  assert.equal(normalizeSettings({ gatewayApproval: true }).gatewayApproval, true);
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

test('设置文件缺失时返回默认值且不报错', () => {
  const directory = tempDir();
  const { settings, error } = readSettings(directory);
  assert.deepEqual(settings, SETTING_DEFAULTS);
  assert.equal(error, undefined);
});

test('设置文件损坏时返回默认值并给出原因', () => {
  const directory = tempDir();
  const file = settingsPath(directory);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{ not json');
  const { settings, error } = readSettings(directory);
  assert.deepEqual(settings, SETTING_DEFAULTS);
  assert.match(error, /无法读取插件设置/);
});

test('写入只落合法字段，读回一致', () => {
  const directory = tempDir();
  const { file } = writeSettings(directory, { gatewayApproval: false, idleTimeoutMs: 0, junk: 'drop me' });
  const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(onDisk.gatewayApproval, false);
  assert.equal(onDisk.idleTimeoutMs, 0);
  assert.equal('junk' in onDisk, false);
  assert.deepEqual(readSettings(directory).settings, normalizeSettings({ gatewayApproval: false, idleTimeoutMs: 0 }));
});
