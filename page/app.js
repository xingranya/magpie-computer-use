/**
 * 设置页：读 magpie.options，改完写回。所有字段在写入前按同一份默认值收敛，
 * 与运行时 src/settings.mjs 的 normalizeSettings 保持一致，避免页面存进去的值被 MCP 悄悄改掉。
 */
const DEFAULTS = Object.freeze({
  gatewayApproval: true,
  idleTimeoutMs: 300000,
  requestTimeoutMs: 120000,
  toolSurface: 'native',
});

const SURFACES = ['native', 'javascript'];

const $ = id => document.getElementById(id);
const fields = {
  gatewayApproval: $('gatewayApproval'),
  idleTimeoutMs: $('idleTimeoutMs'),
  requestTimeoutMs: $('requestTimeoutMs'),
  toolSurface: $('toolSurface'),
};

function normalize(raw) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = { ...DEFAULTS };
  if (typeof input.gatewayApproval === 'boolean') out.gatewayApproval = input.gatewayApproval;
  for (const key of ['idleTimeoutMs', 'requestTimeoutMs']) {
    const value = Number(input[key]);
    if (Number.isFinite(value) && value >= 0) out[key] = Math.trunc(value);
  }
  if (out.requestTimeoutMs <= 0) out.requestTimeoutMs = DEFAULTS.requestTimeoutMs;
  if (SURFACES.includes(input.toolSurface)) out.toolSurface = input.toolSurface;
  return out;
}

function paint(settings) {
  fields.gatewayApproval.checked = settings.gatewayApproval;
  fields.idleTimeoutMs.value = String(settings.idleTimeoutMs);
  fields.requestTimeoutMs.value = String(settings.requestTimeoutMs);
  fields.toolSurface.value = settings.toolSurface;
}

function collect() {
  return normalize({
    gatewayApproval: fields.gatewayApproval.checked,
    idleTimeoutMs: fields.idleTimeoutMs.value,
    requestTimeoutMs: fields.requestTimeoutMs.value,
    toolSurface: fields.toolSurface.value,
  });
}

function say(message, isError = false) {
  const el = $('status');
  el.textContent = message;
  el.classList.toggle('error', isError);
}

async function main() {
  await magpie.ready;
  paint(normalize(await magpie.options.get()));

  $('save').addEventListener('click', async () => {
    const next = collect();
    if (next.requestTimeoutMs <= 0) {
      say('单次调用上限必须大于 0。', true);
      return;
    }
    try {
      paint(normalize(await magpie.options.set(next)));
      say('已保存。重连该 MCP 后生效。');
    } catch (error) {
      say(`保存失败：${error?.message ?? error}`, true);
    }
  });

  $('reset').addEventListener('click', async () => {
    try {
      paint(normalize(await magpie.options.set({ ...DEFAULTS })));
      say('已恢复默认值。');
    } catch (error) {
      say(`恢复失败：${error?.message ?? error}`, true);
    }
  });
}

main().catch(error => say(`设置页加载失败：${error?.message ?? error}`, true));
