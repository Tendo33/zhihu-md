// 在 linkedom 里打开一个扩展页面或网页，配一份假的 chrome；文字用真实的 _locales 条目
import fs from 'node:fs';
import { parseHTML } from 'linkedom';

export const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
export const wait = (ms = 0) => new Promise((resolve) => { setTimeout(resolve, ms); });
export const flush = async (times = 30) => { for (let i = 0; i < times; i++) await new Promise((r) => { setImmediate(r); }); };
export const CJK = /[\p{Script=Han}，。：；、「」（）]/u;

const locales = { zh: JSON.parse(read('_locales/zh_CN/messages.json')), en: JSON.parse(read('_locales/en/messages.json')) };
/** 按 chrome.i18n 的规则渲染：命名占位符 → $n → 值 */
export const getMessageFrom = (lang) => (key, subs = []) => {
  const entry = locales[lang][key];
  if (!entry) return '';
  return entry.message.replace(/\$(\w+)\$/g, (_, name) => (entry.placeholders?.[name.toLowerCase()]?.content || '').replace(/\$(\d)/g, (__, i) => subs[i - 1] ?? ''));
};

export function storageArea(data = {}, name = 'local', listeners = []) {
  const tell = (keys, values) => listeners.forEach((f) => f(Object.fromEntries(keys.map((k) => [k, { newValue: values[k] }])), name));
  const pick = (keys) => {
    if (keys == null) return { ...data };
    if (typeof keys === 'string') return keys in data ? { [keys]: data[keys] } : {};
    if (Array.isArray(keys)) return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]]));
    return Object.fromEntries(Object.entries(keys).map(([k, fallback]) => [k, k in data ? data[k] : fallback]));
  };
  return {
    data,
    writes: [],
    async get(keys, done) { return done ? done(pick(keys)) : pick(keys); },
    async set(values, done) { Object.assign(data, values); this.writes.push(values); tell(Object.keys(values), values); done?.(); },
    async remove(keys) { for (const k of [keys].flat()) delete data[k]; tell([keys].flat(), {}); },
  };
}

export function openPage(html, { url = 'https://zhuanlan.zhihu.com/p/1', lang = 'zh', sync = {}, local = {}, chrome = {}, userAgent = 'Mozilla/5.0 Chrome/130' } = {}) {
  const { window, document } = parseHTML(html.replace(/<script[^>]*><\/script>/g, ''));
  const at = new URL(url);
  Object.defineProperty(window, 'location', { configurable: true, value: { href: at.href, hash: at.hash, search: at.search, hostname: at.hostname, pathname: at.pathname } });
  Object.defineProperty(window, 'history', { configurable: true, value: { replaceState: (_s, _t, to) => { window.location.hash = to; } } });
  Object.assign(window, { matchMedia: () => ({ matches: false, addEventListener() {} }), close: () => {}, innerWidth: 1280, innerHeight: 800, visualViewport: undefined });
  const element = window.HTMLElement.prototype;
  element.scrollIntoView = () => {};
  element.focus ||= () => {};
  element.showModal = function showModal() { this.setAttribute('open', ''); };
  element.close = function close(value) { this.returnValue = value; this.dispatchEvent(new window.Event('close')); };
  const nativeMatches = window.Element.prototype.matches; // linkedom 不认识 :hover / :focus-within
  element.matches = function matches(selector) { return /:hover|:focus/.test(selector) ? false : nativeMatches.call(this, selector); };
  const written = [];
  const values = {
    window, document, location: window.location, history: window.history, Event: window.Event, Node: window.Node, HTMLElement: window.HTMLElement,
    matchMedia: window.matchMedia, CSS: { escape: (s) => s },
    getComputedStyle: () => ({ backgroundColor: 'rgb(255, 255, 255)', getPropertyValue: () => '' }),
    MutationObserver: class { observe() {} disconnect() {} }, ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: (fn) => setTimeout(fn, 0), innerWidth: 1280, innerHeight: 800, addEventListener: () => {}, removeEventListener: () => {},
    navigator: { userAgent, onLine: true, language: 'zh-CN', clipboard: { writeText: async (text) => { written.push(text); } } },
  };
  for (const [key, value] of Object.entries(values)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const listeners = [];
  const seen = { created: [], shown: [], reloads: 0, asked: [], messages: [], optionsOpened: 0, updated: [] };
  const { tabs, runtime, ...rest } = chrome;
  globalThis.chrome = {
    i18n: { getMessage: getMessageFrom(lang), getUILanguage: () => (lang === 'zh' ? 'zh-CN' : 'en') },
    commands: { getAll: async () => [{ name: 'export-page', shortcut: 'Alt+Shift+K' }] },
    downloads: { show: (id) => seen.shown.push(id) },
    ...rest,
    tabs: {
      query: async () => [{ id: 1, url, title: 'T', status: 'complete' }], get: async () => ({ id: 1, url, status: 'complete' }),
      create: async (o) => { seen.created.push(o.url); }, update: async (...a) => { seen.updated.push(a); }, reload: async () => { seen.reloads += 1; },
      onUpdated: { addListener: (f) => { seen.onUpdated = f; }, removeListener() {} }, ...tabs,
    },
    runtime: {
      id: 'x', lastError: null, getManifest: () => ({ version: '1.0' }), getURL: (p) => `chrome-extension://x/${p}`, openOptionsPage: () => { seen.optionsOpened += 1; },
      sendMessage: async () => ({}), onMessage: { addListener(f) { seen.onMessage = f; }, removeListener() {} }, ...runtime,
    },
    storage: {
      sync: storageArea(sync, 'sync', listeners), local: storageArea(local, 'local', listeners), session: storageArea({}, 'session', listeners),
      onChanged: { addListener: (f) => listeners.push(f), removeListener: (f) => { listeners.splice(listeners.indexOf(f), 1); } },
    },
  };
  const $ = (id) => document.getElementById(id);
  return {
    window, document, $, seen, written,
    sync: globalThis.chrome.storage.sync, local: globalThis.chrome.storage.local,
    click: async (id) => { const el = typeof id === 'string' ? $(id) : id; if (!el) throw new Error(`没有 #${id}`); el.dispatchEvent(new window.Event('click', { bubbles: true })); await flush(); },
    text: (id) => ($(id) && !$(id).closest('[hidden]') ? $(id).textContent : null),
  };
}

/** 一条条跑，报出是哪一条没过 */
export async function test(name, run) {
  try { await run(); } catch (error) { console.error(`✗ ${name}`); throw error; }
}
