/**
 * Quick-toggle bar and save-target controller for the Zhihu-MD popup.
 * Manages per-page toggle visibility, chrome.storage.sync persistence & live sync,
 * MCP status pill, and primary save destination resolution (folder → MCP → Obsidian).
 */
import { uiLanguage as uiLang } from '../lib/locale.js';
import { applyThemePreference } from '../lib/export-options.js';
import { mcpStatusText } from '../lib/mcp-panel.js';
import { saveButtonText, saveTarget, wantsImages } from '../lib/save-panel.js';
import { setVaultFirst } from './popup-view.js';

const IMAGE_CAPABLE_TYPES = new Set(['column', 'answer', 'question', 'pin', 'collection', 'column-list']);
const COMMENT_CAPABLE_TYPES = new Set(['column', 'answer', 'pin']);
export const SPLIT_CAPABLE_TYPES = new Set(['collection', 'column-list']);

export function createQuickBar({
  quickBar,
  quickImagesBtn,
  quickCommentsBtn,
  quickObsidianBtn,
  quickSplitBtn,
  quickIncrementalBtn,
  exportBtn,
  vaultBtn,
  mcpPill,
  onTargetChanged = () => {},
  onIncrementalChanged = () => {},
}) {
  let target = { kind: '', name: '' };
  let obsidian = { vault: '', folder: '' };
  let savedImages;

  function renderImagesToggle() {
    if (!quickImagesBtn) return;
    quickImagesBtn.setAttribute('aria-pressed', String(wantsImages(savedImages, target)));
  }

  function renderTarget() {
    vaultBtn.classList.toggle('hidden', !target.kind);
    vaultBtn.title = saveButtonText(uiLang(), target).title;
    setVaultFirst(Boolean(target.kind), { exportBtn, vaultBtn });
    onTargetChanged(target);
    renderImagesToggle();
  }

  function syncVisibility(type) {
    if (!quickBar) return;
    if (quickImagesBtn) quickImagesBtn.classList.toggle('hidden', !IMAGE_CAPABLE_TYPES.has(type));
    if (quickCommentsBtn) quickCommentsBtn.classList.toggle('hidden', !COMMENT_CAPABLE_TYPES.has(type));
    const showSplit = SPLIT_CAPABLE_TYPES.has(type);
    if (quickSplitBtn) quickSplitBtn.classList.toggle('hidden', !showSplit);
    if (quickIncrementalBtn) quickIncrementalBtn.classList.toggle('hidden', !showSplit);
    quickBar.classList.toggle('hidden', !type);
  }

  /** 查清楚保存到哪里：笔记文件夹 → 本地服务 → Obsidian；都没有就只有「导出」 */
  async function loadTarget() {
    const { obsidianVault, obsidianFolder } = await chrome.storage.sync.get({ obsidianVault: '', obsidianFolder: '' }) || {};
    obsidian = { vault: obsidianVault, folder: obsidianFolder };
    let mcpStatus = null;
    try {
      mcpStatus = (await chrome.runtime.sendMessage({ action: 'mcpGetStatus' }))?.status || null;
    } catch { /* 后台还没起来 */ }
    mcpPill.dataset.state = mcpStatus?.state || 'disabled';
    mcpPill.classList.toggle('hidden', mcpPill.dataset.state === 'disabled');
    const label = `MCP · ${mcpStatusText(mcpStatus, uiLang()).title}`;
    mcpPill.title = label;
    mcpPill.setAttribute('aria-label', label);
    target = await saveTarget({ mcpStatus, obsidianVault });
    renderTarget();
  }

  function syncToggles() {
    if (!chrome.storage?.sync?.get) return;
    try {
      chrome.storage.sync.get({
        downloadImages: null,
        includeComments: false,
        splitCollectionExport: false,
        incrementalSync: false,
        frontMatterStyle: 'standard',
        themePreference: 'auto',
      }, (s) => {
        savedImages = s.downloadImages;
        renderImagesToggle();
        if (quickCommentsBtn) quickCommentsBtn.setAttribute('aria-pressed', s.includeComments ? 'true' : 'false');
        if (quickSplitBtn) quickSplitBtn.setAttribute('aria-pressed', s.splitCollectionExport ? 'true' : 'false');
        if (quickIncrementalBtn) quickIncrementalBtn.setAttribute('aria-pressed', s.incrementalSync ? 'true' : 'false');
        onIncrementalChanged(Boolean(s.incrementalSync));
        if (quickObsidianBtn) quickObsidianBtn.setAttribute('aria-pressed', s.frontMatterStyle === 'obsidian' ? 'true' : 'false');
        applyThemePreference(s.themePreference);
      });
    } catch { /* mock env */ }
  }

  function bindToggle(btn, key) {
    if (!btn) return;
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', next ? 'true' : 'false');
      if (chrome.storage?.sync?.set) chrome.storage.sync.set({ [key]: next });
    });
  }

  function bind() {
    quickImagesBtn?.addEventListener('click', () => {
      savedImages = !wantsImages(savedImages, target);
      renderImagesToggle();
      chrome.storage.sync.set({ downloadImages: savedImages });
    });
    bindToggle(quickCommentsBtn, 'includeComments');
    bindToggle(quickSplitBtn, 'splitCollectionExport');
    bindToggle(quickIncrementalBtn, 'incrementalSync');
    quickIncrementalBtn?.addEventListener('click', () => onIncrementalChanged(quickIncrementalBtn.getAttribute('aria-pressed') === 'true'));
    if (quickObsidianBtn) {
      quickObsidianBtn.addEventListener('click', () => {
        const next = quickObsidianBtn.getAttribute('aria-pressed') !== 'true';
        quickObsidianBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
        if (chrome.storage?.sync?.set) chrome.storage.sync.set({ frontMatterStyle: next ? 'obsidian' : 'standard' });
      });
    }
    if (chrome.storage?.onChanged?.addListener) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'sync') return;
        if (changes.themePreference) applyThemePreference(changes.themePreference.newValue);
        if (changes.frontMatterStyle && quickObsidianBtn) {
          quickObsidianBtn.setAttribute('aria-pressed', changes.frontMatterStyle.newValue === 'obsidian' ? 'true' : 'false');
        }
        if (changes.downloadImages) {
          savedImages = changes.downloadImages.newValue;
          renderImagesToggle();
        }
        if (changes.obsidianVault || changes.obsidianFolder) loadTarget().catch(() => {});
        if (changes.includeComments && quickCommentsBtn) {
          quickCommentsBtn.setAttribute('aria-pressed', changes.includeComments.newValue ? 'true' : 'false');
        }
        if (changes.splitCollectionExport && quickSplitBtn) {
          quickSplitBtn.setAttribute('aria-pressed', changes.splitCollectionExport.newValue ? 'true' : 'false');
        }
        if (changes.incrementalSync) {
          if (quickIncrementalBtn) {
            quickIncrementalBtn.setAttribute('aria-pressed', changes.incrementalSync.newValue ? 'true' : 'false');
          }
          onIncrementalChanged(Boolean(changes.incrementalSync.newValue));
        }
      });
    }
  }

  return {
    getTarget: () => target,
    getObsidian: () => obsidian,
    unlockTarget() { target.locked = false; },
    syncVisibility,
    loadTarget,
    syncToggles,
    bind,
  };
}
