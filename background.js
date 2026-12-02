// 背景脚本 - Service Worker
import { isPrivateDomain, saveHistoryRecord, deleteBrowserHistory } from './js/common.js';

// 点击工具栏图标时直接打开侧边栏（需在 manifest 中移除 default_popup）
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((e) => console.error('设置侧边栏行为失败', e));

// 初始化时从存储加载配置到内存缓存（提高性能）
let privateDomains = [];
// 是否删除浏览器原生历史：true = 删除原生记录只保留副本；false = 仅复制，保留原生记录
let deleteBrowserHistoryEnabled = true;



async function loadSettings() {
  const result = await chrome.storage.local.get(['privateDomains', 'deleteBrowserHistory']);
  console.log("加载配置:", result);
  privateDomains = result.privateDomains || [];
  deleteBrowserHistoryEnabled = result.deleteBrowserHistory === true;
}


// 监听历史访问
chrome.history.onVisited.addListener(async (historyItem) => {
  // 等待初始配置加载完成，避免误判"是否删除原生历史"
  await settingsReady;

  const url = historyItem.url;

  // 先取 history 自带的 title，若为空再做两级兜底
  let title = historyItem.title?.trim();
  //title = title || '无标题';
  const visitTime = historyItem.lastVisitTime || Date.now();

  // 检查是否属于需要管理的私密域名
  if (isPrivateDomain(url, privateDomains)) {
    console.log(`[记录] ${url} | ${title}`);
    if (title) { await saveHistoryRecord({ url, title, visitTime }); }
    // 开启"删除原生历史"时，副本保存后再删除浏览器的这条记录
    if (deleteBrowserHistoryEnabled) {
      await deleteBrowserHistory(url);
    }
  }
});



// 当存储中的配置发生变化时，同步内存缓存
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  if (changes.privateDomains) {
    privateDomains = changes.privateDomains.newValue || [];
  }
  if (changes.deleteBrowserHistory) {
    deleteBrowserHistoryEnabled = changes.deleteBrowserHistory.newValue === true;
  }
});

// 启动时加载配置
const settingsReady = loadSettings();