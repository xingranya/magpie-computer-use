/**
 * 设置页：读 magpie.options，改完写回。
 *
 * 页面在 sandbox 里运行，没有网络、不能执行命令，所以它不自己探测权限；
 * 权限状态由 MCP 启动时写入 options._permissionStatus，页面只负责展示。
 * 「打开设置」也走 options：页面写下 pendingPane，MCP 下次启动时打开对应系统设置页。
 */
const DEFAULTS = Object.freeze({
  gatewayApproval: true,
  idleTimeoutMs: 300000,
  requestTimeoutMs: 120000,
  toolSurface: 'native',
});

const STATUS_KEY = '_permissionStatus';
const PANE_KEY = '_pendingPane';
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

/** 把 true/false/未知渲染成徽标，并同步左侧圆点颜色。 */
function renderPerm(id, value) {
  const row = $(`perm-${id}`);
  const badge = row.querySelector('.badge');
  const granted = value === true;
  const unknown = value === null || value === undefined;
  row.dataset.state = unknown ? 'unknown' : granted ? 'granted' : 'missing';
  badge.textContent = unknown ? '未检测' : granted ? '已授权' : '未授权';
}

function renderStatus(status) {
  if (!status || typeof status !== 'object') {
    $('perm-status').textContent = '尚未检测。重新连接该 MCP 后，这里会显示上次启动时读到的状态。';
    $('perm-host').textContent = '';
    renderPerm('accessibility', null);
    renderPerm('screenCapture', null);
    return;
  }
  renderPerm('accessibility', status.accessibility);
  renderPerm('screenCapture', status.screenCapture);
  $('perm-host').textContent = status.host
    ? `需要在「系统设置 → 隐私与安全性」里为这个可执行文件勾选：${status.host}`
    : '';
  const missing = [];
  if (status.accessibility === false) missing.push('辅助功能');
  if (status.screenCapture === false) missing.push('屏幕录制');
  if (status.error) {
    $('perm-status').textContent = `上次检测失败：${status.error}`;
  } else if (missing.length) {
    $('perm-status').textContent =
      `上次启动时缺少：${missing.join('、')}。点下面的按钮会在下次连接该 MCP 时打开对应设置页；` +
      `勾选后需要重连 MCP（或重启 magpie）才会重新读取。`;
  } else {
    $('perm-status').textContent = `上次启动时两项权限齐全（检测于 ${status.checkedAt ?? '未知时间'}）。`;
  }
}

async function main() {
  await magpie.ready;

  let current = await magpie.options.get();
  paint(normalize(current));
  renderStatus(current?.[STATUS_KEY]);

  $('save').addEventListener('click', async () => {
    const next = collect();
    if (next.requestTimeoutMs <= 0) {
      say('单次调用上限必须大于 0。', true);
      return;
    }
    try {
      current = await magpie.options.set({ ...current, ...next });
      paint(normalize(current));
      say('已保存。重连该 MCP 后生效。');
    } catch (error) {
      say(`保存失败：${error?.message ?? error}`, true);
    }
  });

  $('reset').addEventListener('click', async () => {
    try {
      current = await magpie.options.set({ ...current, ...DEFAULTS });
      paint(normalize(current));
      say('已恢复默认值。');
    } catch (error) {
      say(`恢复失败：${error?.message ?? error}`, true);
    }
  });

  for (const button of document.querySelectorAll('[data-pane]')) {
    button.addEventListener('click', async () => {
      const pane = button.dataset.pane;
      try {
        current = await magpie.options.set({ ...current, [PANE_KEY]: pane });
        say('已记录。下次连接该 MCP 时会打开对应设置页。');
      } catch (error) {
        say(`记录失败：${error?.message ?? error}`, true);
      }
    });
  }

  $('recheck').addEventListener('click', async () => {
    try {
      current = await magpie.options.set({ ...current, [PANE_KEY]: 'recheck' });
      say('已标记。重连该 MCP 后会重新检测权限并刷新这里的显示。');
    } catch (error) {
      say(`标记失败：${error?.message ?? error}`, true);
    }
  });
}

main().catch(error => say(`设置页加载失败：${error?.message ?? error}`, true));
