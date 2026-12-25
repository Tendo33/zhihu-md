/**
 * Settings page parts that work the same in every to-Markdown extension: the sidebar tabs, "Restore defaults"
 * and saving a text field the user never clicked out of.
 * Source of truth: to-md-mcp/shared/ (npm run sync:shared).
 */

/** Addresses used before the tabs were regrouped; bookmarks and older links still open the right tab */
const OLD_TABS = { general: 'page', export: 'save', mcp: 'advanced' };

const TEXT = {
  zh: {
    title: '恢复默认设置',
    desc: '把格式、页面和高级选项改回刚安装时的样子。保存去处、API Key、配对密钥和导出记录都会保留。',
    button: '恢复默认',
    ask: '恢复默认设置？',
    cancel: '取消',
    done: '已恢复默认设置',
  },
  en: {
    title: 'Restore default settings',
    desc: 'Puts the format, page and advanced options back to how they were after installing. Where notes go, API keys, the pairing key and your export history are kept.',
    button: 'Restore defaults',
    ask: 'Restore default settings?',
    cancel: 'Cancel',
    done: 'Defaults restored',
  },
};

/**
 * Tabs are `.nav-item[data-tab]` and `.panel[data-panel]`. The address hash picks one: a tab name, an old tab name,
 * or the id of a field, which is then focused.
 * @param {(name: string) => void} [onShow]
 */
export function createSettingsTabs({ doc = document, onShow = () => {} } = {}) {
  const view = doc.defaultView;
  const tabs = Array.from(doc.querySelectorAll('.nav-item'));
  const names = tabs.map((tab) => tab.dataset.tab);

  function show(name) {
    const target = names.includes(name) ? name : names[0];
    for (const tab of tabs) {
      const active = tab.dataset.tab === target;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.setAttribute('tabindex', active ? '0' : '-1');
      if (active) tab.scrollIntoView?.({ block: 'nearest', inline: 'center' }); // the tab bar scrolls sideways on narrow screens
    }
    for (const panel of doc.querySelectorAll('.panel')) panel.classList.toggle('is-active', panel.dataset.panel === target);
    onShow(target);
  }

  function open(name) {
    show(name);
    try { view.history.replaceState(null, '', `#${name}`); } catch { /* the hash is a convenience */ }
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => open(tab.dataset.tab));
    tab.addEventListener('keydown', (event) => {
      const last = tabs.length - 1;
      const next = {
        ArrowDown: index === last ? 0 : index + 1, ArrowRight: index === last ? 0 : index + 1,
        ArrowUp: index === 0 ? last : index - 1, ArrowLeft: index === 0 ? last : index - 1,
        Home: 0, End: last,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      open(tabs[next].dataset.tab);
      tabs[next].focus();
    });
  });

  function fromHash() {
    const hash = String(view?.location?.hash || '').slice(1);
    if (!hash) return;
    const name = OLD_TABS[hash] || hash;
    const field = names.includes(name) ? null : doc.getElementById(name);
    show(field?.closest('[data-panel]')?.dataset.panel || name);
    if (!field) return;
    field.scrollIntoView?.({ block: 'center' });
    field.focus();
  }
  view?.addEventListener('hashchange', fromHash);
  fromHash();
  return { show };
}

const TEXT_FIELD = 'input:not([type="checkbox"]):not([type="radio"]), textarea';

/**
 * Text fields save on `change`, which browsers skip when the tab is closed while the cursor is still in the field.
 * Fire it for them: right after a paste (an API key is complete by then), and when the page is hidden or closed.
 */
export function saveFieldsOnLeave(doc = document) {
  let unsaved = null;
  const commit = () => {
    const field = unsaved;
    unsaved = null;
    field?.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
  };
  doc.addEventListener('input', (event) => {
    if (!event.target.matches?.(TEXT_FIELD)) return;
    unsaved = event.target;
    // A space at either end means more is coming ("My " before "Vault"); saving would trim it out of the field
    if (event.inputType === 'insertFromPaste' && unsaved.value === unsaved.value.trim()) commit();
  });
  doc.addEventListener('change', (event) => { if (event.target === unsaved) unsaved = null; }, true);
  doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'hidden') commit(); });
}

/**
 * The "Restore defaults" card. Call render() again after a language change.
 * @param {object} deps
 * @param {() => Element} deps.root
 * @param {() => string} deps.lang
 * @param {() => Promise<void>} deps.reset puts the options back; must leave the save destination, keys and history alone
 * @param {(text: string) => void} deps.onDone
 */
export function createResetCard({ root, lang, reset, onDone }) {
  function render() {
    const host = root();
    const doc = host.ownerDocument;
    const t = String(lang() || '').toLowerCase().startsWith('zh') ? TEXT.zh : TEXT.en;
    const node = (tag, className, text) => Object.assign(doc.createElement(tag), { className, ...(text ? { textContent: text } : {}) });
    const button = (className, text) => Object.assign(node('button', `btn ${className}`, text), { type: 'button' });

    const dialog = node('dialog', 'confirm');
    const title = Object.assign(node('h2', '', t.ask), { id: 'reset-ask' });
    const desc = Object.assign(node('p', '', t.desc), { id: 'reset-ask-desc' });
    dialog.setAttribute('aria-labelledby', title.id);
    dialog.setAttribute('aria-describedby', desc.id);
    const cancel = button('btn-secondary', t.cancel);
    const ok = button('btn-primary', t.button);
    cancel.addEventListener('click', () => dialog.close());
    ok.addEventListener('click', async () => {
      dialog.close();
      await reset();
      onDone(t.done);
    });
    const buttons = node('div', 'confirm-acts');
    buttons.append(cancel, ok);
    dialog.append(title, desc, buttons);

    const start = Object.assign(button('btn-secondary btn-xs', t.button), { id: 'reset-settings' });
    start.addEventListener('click', () => dialog.showModal());
    const row = node('div', 'option-item');
    const content = node('div', 'option-content');
    content.append(node('div', 'option-label', t.title), node('div', 'option-desc', t.desc));
    row.append(content, start);
    host.replaceChildren(row, dialog);
  }
  return { render };
}

const segmentedIndicators = new WeakMap();

/**
 * Keep the sliding indicator (`--seg-x`, `--seg-w`) aligned with the checked radio in every `.segmented` control.
 * Idempotent per document; returns `sync` (with `.dispose()`) so callers can re-measure after programmatic
 * value restores or language switches.
 * @param {Document} [doc]
 * @returns {(() => void) & { dispose: () => void }}
 */
export function initSegmentedIndicators(doc = globalThis.document) {
  const groups = doc?.querySelectorAll ? Array.from(doc.querySelectorAll('.segmented')) : [];
  if (doc && segmentedIndicators.has(doc)) {
    const cached = segmentedIndicators.get(doc);
    if (
      cached.groups.length === groups.length &&
      cached.groups.every((g, idx) => g === groups[idx] && g.isConnected !== false)
    ) {
      return cached.sync;
    }
    cached.sync.dispose();
  }
  let disposed = false;
  const syncGroup = (group) => {
    if (disposed) return;
    const checked = group.querySelector('input:checked');
    const label = checked && checked.closest('label');
    if (!label || !label.offsetWidth) return;
    group.style.setProperty('--seg-x', `${label.offsetLeft}px`);
    group.style.setProperty('--seg-w', `${label.offsetWidth}px`);
    group.classList.add('has-indicator');
  };
  const sync = () => {
    if (disposed || !doc?.querySelectorAll) return;
    doc.querySelectorAll('.segmented').forEach(syncGroup);
  };
  if (!groups.length) {
    sync.dispose = () => { disposed = true; };
    return sync;
  }
  const view = doc.defaultView;
  const observer = typeof ResizeObserver === 'function'
    ? new ResizeObserver((entries) => {
      for (const entry of entries) syncGroup(entry.target);
    })
    : null;
  const listeners = groups.map((group) => {
    const onChange = () => syncGroup(group);
    group.addEventListener('change', onChange);
    observer?.observe(group);
    return [group, onChange];
  });
  sync();
  if (doc.fonts?.ready) Promise.resolve(doc.fonts.ready).then(sync, () => {});
  view?.addEventListener?.('resize', sync);
  const initTimer = setTimeout(sync, 0);
  initTimer?.unref?.();
  sync.dispose = () => {
    disposed = true;
    clearTimeout(initTimer);
    observer?.disconnect();
    for (const [group, onChange] of listeners) group.removeEventListener('change', onChange);
    view?.removeEventListener?.('resize', sync);
    if (doc) segmentedIndicators.delete(doc);
  };
  if (doc) segmentedIndicators.set(doc, { sync, groups });
  return sync;
}
