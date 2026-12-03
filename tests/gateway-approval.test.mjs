import test from 'node:test';
import assert from 'node:assert/strict';
import { isGatewayClient } from '../src/bridge.mjs';

test('网关判定：显式参数、环境变量、客户端自报名任一成立', () => {
  assert.equal(isGatewayClient({ gateway: true, clientName: '', env: {} }), true);
  assert.equal(isGatewayClient({ gateway: false, clientName: '', env: { MAGPIE_COMPUTER_USE_GATEWAY: '1' } }), true);
  assert.equal(isGatewayClient({ gateway: false, clientName: '', env: { MAGPIE_COMPUTER_USE_GATEWAY: 'true' } }), true);
  assert.equal(isGatewayClient({ gateway: false, clientName: 'dsh', env: {} }), true, 'DSH 必须被识别');
  assert.equal(isGatewayClient({ gateway: false, clientName: 'magpie-hub', env: {} }), true);
  assert.equal(isGatewayClient({ gateway: false, clientName: 'some-unknown-client', env: {} }), false);
});

test('网关判定不会因为环境变量写 0/false 就放行', () => {
  for (const off of ['0', 'false', '', 'no', 'off']) {
    assert.equal(isGatewayClient({ gateway: false, clientName: 'unknown', env: { MAGPIE_COMPUTER_USE_GATEWAY: off } }), false);
  }
});
