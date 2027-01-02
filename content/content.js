/**
 * Content script entry point for Zhihu-md extension.
 */

import { createLogger } from '../lib/logger.js';
import { STOP_READING, reading, stopReading } from '../lib/cancel.js';
import { SELECTED } from '../lib/passage.js';
import { createInitScheduler } from '../lib/init-scheduler.js';
import { ArticleExporter } from './modules/exporters/article.js';
import { QuestionExporter } from './modules/exporters/question.js';
import { FeedExporter } from './modules/exporters/feed.js';
import { HotExporter } from './modules/exporters/hot.js';
import { PinExporter } from './modules/exporters/pin.js';
import { CollectionExporter } from './modules/exporters/collection.js';
import { FloatingBall } from './modules/floating-ball.js';
import { loadLocale, uiLanguage } from '../lib/locale.js';
import { PageDetector } from './modules/detector.js';

const Logger = createLogger('[Zhihu-MD Content]');

Logger.info('Content script 开始加载...', window.location.href);

if (window.__zhihuMdInjected) {
  Logger.warn('脚本已经注入过，跳过重复注入');
} else {
  window.__zhihuMdInjected = true;

  // 选过界面语言时，先读到对应的文字再画悬浮球（悬浮球本来就晚 500 毫秒出现）
  loadLocale({ onChange: () => FloatingBall.ui?.setLang(uiLanguage()) });

  const scheduleFloatingBallInit = createInitScheduler({
    init: () => FloatingBall.init(),
    minInterval: 800,
    defaultDelay: 500
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    Logger.info('收到消息:', message);

    if (message.action === 'getArticleInfo') {
      const pageType = PageDetector.detectPageType();
      if (pageType === 'pin') {
        sendResponse(PinExporter.getPinInfo());
      } else if (pageType === 'collection' || pageType === 'column-list') {
        sendResponse(CollectionExporter.getInfo(pageType));
      } else if (pageType === 'question') {
        sendResponse(QuestionExporter.getInfo());
      } else {
        sendResponse(ArticleExporter.getArticleInfo());
      }
    } else if (message.action === 'collectionPage') {
      CollectionExporter.fetchPage(PageDetector.detectPageType(), message)
        .catch((error) => {
          // 不回话的话后台会一直等
          Logger.error('取列表的一页时出错:', error);
          return { success: false, reason: 'list_api' };
        })
        .then(sendResponse);
    } else if (message.action === 'exportMarkdown') {
      const downloadImages = message.downloadImages || false;
      const overrides = message.options && typeof message.options === 'object' ? message.options : {};
      const pageType = PageDetector.detectPageType();

      const report = (progress) => { chrome.runtime.sendMessage({ action: 'exportProgress', progress })?.catch?.(() => {}); };

      reading(message.read, async (signal) => {
        let result;
        if (pageType === 'question') {
          result = await QuestionExporter.exportMultipleAnswers(downloadImages, overrides, report, signal);
        } else if (pageType === 'pin') {
          result = await PinExporter.exportPin(downloadImages, overrides);
        } else if (pageType === 'collection' || pageType === 'column-list') {
          result = await CollectionExporter.exportCollection(pageType, overrides, report);
        } else if (pageType === 'home' || pageType === 'follow') {
          result = await FeedExporter.exportFeedItems(pageType, report);
        } else if (pageType === 'hot') {
          result = await HotExporter.exportHotList();
        } else {
          result = await ArticleExporter.exportMarkdown(downloadImages, overrides);
        }
        Logger.info('返回导出结果:', result.success ? '成功' : '失败');
        sendResponse(result);
      });
    } else if (message.action === STOP_READING) {
      stopReading(message.read);
      sendResponse({ success: true });
    } else if (message.action === 'exportStep') {
      FloatingBall.showReading(message.progress);
      sendResponse({ success: true });
    } else if (message.action === 'exportSaving') {
      FloatingBall.showSaving();
      sendResponse({ success: true });
    } else if (message.action === 'triggerExport') {
      // 快捷键 Alt+Shift+K（Round 3）
      if (!PageDetector.isValidArticlePage()) {
        sendResponse({ success: false, reason: 'unsupported' });
        return true;
      }
      FloatingBall.save();
      sendResponse({ success: true });
    } else if (message.action === 'contextCopy' || message.action === 'copySelection') {
      // Round 3 C-3：右键菜单
      if (message.action === 'copySelection') FloatingBall.copySelection();
      else if (PageDetector.isValidArticlePage()) FloatingBall.copyPage();
      else { sendResponse({ success: false, reason: 'unsupported' }); return true; }
      sendResponse({ success: true });
    } else if (message.action === 'askSelection') {
      sendResponse({ success: FloatingBall.askSelection(message.text) });
    } else if (message.action === SELECTED) { // 弹窗问：页面上选中了什么
      FloatingBall.mount().hear(message, sendResponse);
    } else if (message.action === 'routeChanged') {
      Logger.info('路由改变，重新检查悬浮球状态...');
      FloatingBall.ui?.leavePage();
      scheduleFloatingBallInit(800);
    } else {
      Logger.warn('未知的消息类型:', message.action);
    }

    return true;
  });

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace === 'sync' && changes.showFloatingBall) {
        FloatingBall.setWanted(changes.showFloatingBall.newValue !== false);
      }
    });
  }

  // 单页应用换了内容、而没有等到路由通知时的补救
  const observer = new MutationObserver(() => {
    if (chrome.runtime?.id && PageDetector.isValidArticlePage() && !FloatingBall.ui?.host.isConnected) scheduleFloatingBallInit(800);
  });
  if (document.body) observer.observe(document.body, { childList: true });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => scheduleFloatingBallInit(500));
  } else {
    scheduleFloatingBallInit(500);
  }

  Logger.info('Content script 初始化完成!');
}
