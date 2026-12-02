// common.js - 可被 background.js 和 popup.js 等共享

/**
 * 检查 URL 是否属于配置的私密域名列表
 * @param {string} url 完整网址
 * @param {Array<string>} domains 配置的域名列表（如 ["example.com", "github.com"]）
 * @returns {boolean}
 */
export function isPrivateDomain(url, domains) {
  if (!domains || domains.length === 0) return false;
  try {
    const hostname = new URL(url).hostname;
    // 移除开头的 www. 以便匹配
    const cleanHostname = hostname.replace(/^www\./, '');
    return domains.some(domain => {
      if (domain.startsWith('*.')) {
        // 支持通配符子域名，如 *.example.com 匹配 a.example.com
        const baseDomain = domain.slice(2);
        return cleanHostname === baseDomain || cleanHostname.endsWith('.' + baseDomain);
      } else {
        return cleanHostname === domain || cleanHostname.endsWith('.' + domain);
      }
    });
  } catch (e) {
    console.error("检查域名失败",e);
    return false;
  }
}

/**
 * 保存一条历史记录到 chrome.storage.local
 * 存储格式：{ records: [{ url, title, visitTime }] }，按时间倒序排列
 * @param {Object} record
 */
export async function saveHistoryRecord(record) {
  const result = await chrome.storage.local.get(['records']);
  let records = result.records || [];
  
  // 添加新记录
  records.unshift(record); // 最新记录放在数组开头
  
  // 可选：限制记录总条数，比如最多 5000 条（避免超过存储限制）
  const MAX_RECORDS = 5000;
  if (records.length > MAX_RECORDS) {
    records = records.slice(0, MAX_RECORDS);
  }
  
  await chrome.storage.local.set({ records });
}

/**
 * 删除浏览器原生的某条历史记录
 * @param {string} url
 */
export async function deleteBrowserHistory(url) {
  // chrome.history.deleteUrl 需要精确的 URL
  await chrome.history.deleteUrl({ url });
  console.log(`删除浏览器历史记录: ${url}`);
}

/**
 * 获取所有存储的私密历史记录
 * @returns {Promise<Array>}
 */
export async function getAllRecords() {
  const result = await chrome.storage.local.get(['records']);
  return result.records || [];
}

/**
 * 清空所有私密历史记录
 */
export async function clearAllRecords() {
  await chrome.storage.local.set({ records: [] });
}