// 弹窗的文字在模块加载时就取好了，所以先读到用户选的界面语言，再加载弹窗
import { loadLocale } from '../lib/locale.js';

loadLocale().then(() => import('./popup.js'));
