import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveIdleTimeout } from '../src/cli.mjs';

test('未设置空闲超时时回落到默认值，而不是 0（0 会永久禁用回收）', () => {
  assert.equal(resolveIdleTimeout({}, 300000), 300000);
  assert.equal(resolveIdleTimeout({ MAGPIE_COMPUTER_USE_IDLE_TIMEOUT: '' }, 300000), 300000);
  assert.equal(resolveIdleTimeout({ MAGPIE_COMPUTER_USE_IDLE_TIMEOUT: '   ' }, 300000), 300000);
});

test('显式 0 表示不自动退出，正数按毫秒生效', () => {
  assert.equal(resolveIdleTimeout({ MAGPIE_COMPUTER_USE_IDLE_TIMEOUT: '0' }, 300000), 0);
  assert.equal(resolveIdleTimeout({ MAGPIE_COMPUTER_USE_IDLE_TIMEOUT: '5000' }, 300000), 5000);
});

test('非法值给出可定位报错，而不是把 NaN 传给 runBridge', () => {
  for (const bad of ['abc', '-1', 'NaN', 'Infinity']) {
    assert.throws(() => resolveIdleTimeout({ MAGPIE_COMPUTER_USE_IDLE_TIMEOUT: bad }, 300000), /非负毫秒数/);
  }
});
