import test from 'node:test';
import assert from 'node:assert/strict';
import { permissionsReady, hostIsBareExecutable, describePermissions, SETTINGS_URLS } from '../src/permissions.mjs';

test('权限齐全才就绪：任何一项非明确 true 都不算就绪', () => {
  assert.equal(permissionsReady({ accessibility: true, screenCapture: true }), true);
  assert.equal(permissionsReady({ accessibility: false, screenCapture: true }), false);
  assert.equal(permissionsReady({ accessibility: true, screenCapture: false }), false);
  // 未知（null）按未就绪处理，避免把不确定当成已授权
  assert.equal(permissionsReady({ accessibility: null, screenCapture: true }), false);
  assert.equal(permissionsReady({ accessibility: undefined, screenCapture: undefined }), false);
});

test('识别裸可执行文件：这类二进制的 TCC授权可能不生效', () => {
  // 测试进程本身通常不是 .app bundle 里的，函数要能如实判断
  const result = hostIsBareExecutable();
  assert.equal(typeof result, 'boolean');
  assert.equal(result, !/\.app\/Contents\/MacOS\//.test(process.execPath));
});

test('缺权限时说明里给出可执行文件路径与原因', () => {
  const text = describePermissions({
    host: '/Users/x/magpie-bun',
    accessibility: false,
    screenCapture: true,
  });
  assert.match(text, /缺少系统授权：辅助功能/);
  assert.match(text, /\/Users\/x\/magpie-bun/);
  // 屏幕录制已就绪，不该出现在缺失清单里
  assert.doesNotMatch(text, /缺少系统授权：[^。]*屏幕录制/);
});

test('两项都缺时都列出来', () => {
  const text = describePermissions({ host: '/x', accessibility: false, screenCapture: false });
  assert.match(text, /辅助功能、屏幕录制/);
});

test('权限齐全时不产生告警文本', () => {
  assert.equal(describePermissions({ host: '/x', accessibility: true, screenCapture: true }), undefined);
});

test('裸可执行文件会在说明里提示改用 bundle', () => {
  // 构造一个明确是裸二进制的场景：直接检查文案是否包含 bundle 相关提示
  const text = describePermissions({ host: '/Users/x/magpie-bun', accessibility: false, screenCapture: false });
  if (hostIsBareExecutable()) {
    assert.match(text, /裸可执行文件/);
    assert.match(text, /bundle/);
  } else {
    // 测试跑在 bundle 里时不应出现该提示
    assert.doesNotMatch(text, /裸可执行文件/);
  }
});

test('两个授权页深链指向系统设置的对应位置', () => {
  assert.match(SETTINGS_URLS.accessibility, /Privacy_Accessibility$/);
  assert.match(SETTINGS_URLS.screenCapture, /Privacy_ScreenCapture$/);
  for (const url of Object.values(SETTINGS_URLS)) assert.match(url, /^x-apple\.systempreferences:/);
});
