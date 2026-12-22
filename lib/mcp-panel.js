/**
 * Status and pairing panel for the "Agent / MCP" settings page, shared by the to-Markdown extensions.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 *
 * Holds its own zh / en wording because all three extensions must say the same thing here; the
 * rest of each settings page keeps using that extension's locale files.
 */

const TEXT = {
  zh: {
    connected: '已连接本机服务',
    vault: '直存目录：{dir}',
    connecting: '正在连接本机服务…',
    disabled: '未启用',
    disabledDesc: '只和本机 127.0.0.1 通信，不需要额外的浏览器权限',
    unreachable: '没有连上本机服务',
    unreachableDesc: '在终端运行 npx -y to-md-mcp daemon，或确认 AI 客户端已经启动 to-md。端口 {port}。',
    disconnected: '和本机服务断开了，正在重连',
    mismatch: '服务在运行，但密钥不一致',
    missing: '服务在运行，还没有配对',
    approveIn: '打开「{names}」的设置 › Agent / MCP，核对代码后点「允许」。不用复制密钥。',
    pasteFirst: '把 npx to-md-mcp init 给出的密钥粘贴到下面。连上一个扩展后，其他扩展只需在那里点「允许」。',
    pasteOrAsk: '把服务端的密钥粘贴到下面，或重新申请配对。',
    code: '配对代码',
    paste: '粘贴密钥',
    ask: '重新申请',
    peersTitle: '有扩展请求连接',
    peersHint: '代码和对方设置页上显示的一致，再点「允许」。',
    allow: '允许',
    allowAll: '全部允许',
    decline: '拒绝',
    listSep: '」或「',
  },
  en: {
    connected: 'Connected to the local service',
    vault: 'Vault: {dir}',
    connecting: 'Connecting to the local service…',
    disabled: 'Off',
    disabledDesc: 'Talks to 127.0.0.1 on this computer only. No extra browser permissions',
    unreachable: 'Can’t reach the local service',
    unreachableDesc: 'Run npx -y to-md-mcp daemon in a terminal, or check that your AI client has started to-md. Port {port}.',
    disconnected: 'Lost the local service. Reconnecting',
    mismatch: 'The service is running, but the pairing key doesn’t match',
    missing: 'The service is running, but this extension isn’t paired yet',
    approveIn: 'Open Settings › Agent / MCP in {names}, check the code, and select Allow. No key to copy.',
    pasteFirst: 'Paste the key from npx to-md-mcp init below. Once one extension is connected, the others only need you to select Allow there.',
    pasteOrAsk: 'Paste the server’s key below, or ask to pair again.',
    code: 'Pairing code',
    paste: 'Paste key',
    ask: 'Ask again',
    peersTitle: 'An extension wants to connect',
    peersHint: 'Allow it only if the code matches the one on its settings page.',
    allow: 'Allow',
    allowAll: 'Allow all',
    decline: 'Decline',
    listSep: ' or ',
  },
};

const textFor = (lang) => (String(lang || '').toLowerCase().startsWith('zh') ? TEXT.zh : TEXT.en);
const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

/** One-line title and explanation for a status from createMcpConnection().getStatus(). */
export function mcpStatusText(status, lang) {
  const t = textFor(lang);
  const port = status?.port || '';
  switch (status?.state) {
  case 'connected':
    return {
      title: t.connected,
      desc: `ws://127.0.0.1:${port}${status.vaultEnabled && status.vaultDirName ? ` · ${fill(t.vault, { dir: status.vaultDirName })}` : ''}`,
    };
  case 'connecting':
    return { title: t.connecting, desc: `ws://127.0.0.1:${port}` };
  case 'error': {
    const { errorCode, pairing } = status;
    if (errorCode === 'token_mismatch' || errorCode === 'token_missing') {
      let desc = t.pasteOrAsk;
      if (pairing?.approvers?.length) desc = fill(t.approveIn, { names: pairing.approvers.join(t.listSep) });
      else if (pairing) desc = t.pasteFirst;
      return { title: errorCode === 'token_missing' ? t.missing : t.mismatch, desc };
    }
    if (errorCode === 'disconnected') return { title: t.disconnected, desc: `ws://127.0.0.1:${port}` };
    return { title: t.unreachable, desc: fill(t.unreachableDesc, { port }) };
  }
  default:
    return { title: t.disabled, desc: t.disabledDesc };
  }
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(doc, label, onClick, primary = false) {
  const node = el(doc, 'button', `btn btn-xs ${primary ? 'btn-primary' : 'btn-secondary'}`, label);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

/** "482913" → "482 913": easier to compare across two windows. */
const spaced = (code) => String(code).replace(/^(\d{3})(\d{3})$/, '$1 $2');

/**
 * Render the pairing block: our own code while waiting, or the extensions waiting for us.
 * Rebuilds only when something changed, so polling never steals focus.
 */
export function renderMcpPairing(root, status, lang, { onDecide, onAsk, onPaste }) {
  if (!root) return;
  const tokenProblem = status?.errorCode === 'token_mismatch' || status?.errorCode === 'token_missing';
  const peers = status?.state === 'connected' ? status.peers || [] : [];
  const key = JSON.stringify([lang, tokenProblem, status?.pairing || null, peers]);
  if (root.dataset.key === key) return;
  root.dataset.key = key;
  root.replaceChildren();
  root.classList.toggle('hidden', !tokenProblem && peers.length === 0);
  const doc = root.ownerDocument;
  const t = textFor(lang);

  if (tokenProblem) {
    const row = el(doc, 'div', 'mcp-pair-row');
    if (status.pairing) {
      row.append(el(doc, 'span', 'mcp-pair-label', t.code), el(doc, 'code', 'mcp-pair-code', spaced(status.pairing.code)));
    }
    const actions = el(doc, 'div', 'mcp-pair-actions');
    if (!status.pairing) actions.append(button(doc, t.ask, onAsk, true));
    actions.append(button(doc, t.paste, onPaste, !status.pairing?.approvers?.length && Boolean(status.pairing)));
    row.append(actions);
    root.append(row);
    return;
  }
  if (peers.length === 0) return;
  const head = el(doc, 'div', 'mcp-pair-head');
  const words = el(doc, 'div');
  words.append(el(doc, 'b', '', t.peersTitle), el(doc, 'span', '', t.peersHint));
  head.append(words);
  if (peers.length > 1) head.append(button(doc, t.allowAll, () => onDecide(peers.map((p) => p.id), true), true));
  root.append(head);
  for (const peer of peers) {
    const row = el(doc, 'div', 'mcp-pair-row');
    row.append(el(doc, 'span', 'mcp-pair-label', peer.name), el(doc, 'code', 'mcp-pair-code', spaced(peer.code)));
    const actions = el(doc, 'div', 'mcp-pair-actions');
    actions.append(
      button(doc, t.allow, () => onDecide([peer.id], true), peers.length === 1),
      button(doc, t.decline, () => onDecide([peer.id], false)),
    );
    row.append(actions);
    root.append(row);
  }
}

/**
 * Keep the panel current while it is on screen.
 * @param {object} deps
 * @param {() => Element|null} deps.root container of the pairing block
 * @param {() => string} deps.lang
 * @param {(action: string, extra?: object) => Promise<any>} deps.send message to the background; resolves to { status }
 * @param {(status: object) => void} deps.onStatus update the banner
 * @param {() => void} deps.onPaired the stored token changed; reload the form
 * @param {() => void} deps.focusToken
 * @param {() => boolean} deps.isVisible
 */
export function createMcpPanel({ root, lang, send, onStatus, onPaired, focusToken, isVisible, intervalMs = 1500 }) {
  let last = null;
  let timer = null;

  function show(status) {
    if (!status) return;
    const wasUnpaired = last?.errorCode === 'token_mismatch' || last?.errorCode === 'token_missing';
    last = status;
    onStatus(status);
    renderMcpPairing(root(), status, lang(), {
      onDecide: (ids, approve) => request('mcpDecidePairing', { ids, approve }),
      onAsk: () => request('mcpReconnect'),
      onPaste: focusToken,
    });
    if (wasUnpaired && status.state === 'connected') onPaired();
  }

  async function request(action, extra) {
    try {
      const res = await send(action, extra);
      show(res?.status);
    } catch { /* background restarting; the next poll catches up */ }
  }

  function refresh() {
    clearTimeout(timer);
    timer = setTimeout(refresh, intervalMs);
    timer?.unref?.();
    return isVisible() ? request('mcpGetStatus') : Promise.resolve();
  }

  return { refresh, reconnect: () => request('mcpReconnect'), rerender: () => show(last) };
}
