import { isPrivateDomain, clearAllRecords } from '/js/common.js';

const domainListEl = document.getElementById('domainList');
const emptyState = document.getElementById('emptyState');
const totalCountEl = document.getElementById('totalCount');
const clearBtn = document.getElementById('clearBtn');

const addDomainBtn = document.getElementById('addDomainBtn');
const dialogOverlay = document.getElementById('dialogOverlay');
const newDomainInput = document.getElementById('newDomainInput');
const dialogCancelBtn = document.getElementById('dialogCancelBtn');
const dialogConfirmBtn = document.getElementById('dialogConfirmBtn');

// 当前所有记录与私密域名配置
let allRecords = [];
let privateDomains = [];
// 按 hostname 分组的缓存
let groups = new Map();
// 当前展开的域名（key 可能是 hostname，也可能是配置字符串）
const expanded = new Set();

// ========== 工具函数 ==========
function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/[&<>"']/g, (m) => {
    if (m === '&') return '&amp;';
    if (m === '<') return '&lt;';
    if (m === '>') return '&gt;';
    if (m === '"') return '&quot;';
    return '&#39;';
  });
}

// 只允许 http/https，避免 javascript: 等危险协议
function safeHref(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' || u.protocol === 'https:') return url;
  } catch (e) {
    // 无效 URL，忽略
  }
  return '#';
}

function getFaviconUrl(url) {
  return chrome.runtime.getURL(
    '/_favicon/?pageUrl=' + encodeURIComponent(url) + '&size=32'
  );
}

function formatTime(timestamp) {
  const date = new Date(timestamp);
  return `${date.toLocaleDateString()} ${date.toLocaleTimeString()}`;
}

function getDomain(url) {
  try {
    return new URL(url).hostname;
  } catch (e) {
    return url;
  }
}

function groupByDomain(records) {
  const map = new Map();
  records.forEach((record) => {
    const domain = getDomain(record.url);
    if (!map.has(domain)) map.set(domain, []);
    map.get(domain).push(record);
  });
  return map;
}

// ========== 渲染 ==========
function buildItems() {
  const items = [];
  groups.forEach((records, host) => {
    items.push({ key: host, label: host, records });
  });

  // 配置里有，但没有任何浏览记录匹配到的域名 → 单独显示（0 条）
  const hostnamesFromRecords = new Set(groups.keys());
  privateDomains.forEach((cfg) => {
    if (!cfg.startsWith('*.') && hostnamesFromRecords.has(cfg)) return;
    for (const h of hostnamesFromRecords) {
      if (isPrivateDomain('https://' + h, [cfg])) return;
    }
    items.push({ key: cfg, label: cfg, records: [] });
  });

  // 有记录的在前（按数量降序），0 记录的在后（按名字序）
  items.sort((a, b) => {
    if (a.records.length === 0 && b.records.length > 0) return 1;
    if (b.records.length === 0 && a.records.length > 0) return -1;
    if (a.records.length !== b.records.length) return b.records.length - a.records.length;
    return a.label.localeCompare(b.label);
  });

  return items;
}

function renderRecords(listEl, records) {
  if (records.length === 0) {
    const li = document.createElement('li');
    li.className = 'record';
    li.innerHTML = '<div class="record-url">该域名暂无浏览记录</div>';
    listEl.appendChild(li);
    return;
  }

  const fragment = document.createDocumentFragment();
  records.forEach((record) => {
    const li = document.createElement('li');
    li.className = 'record';
    const title = record.title || record.url;
    li.innerHTML = `
      <div class="record-title">
        <img class="record-favicon" src="${getFaviconUrl(record.url)}" alt="">
        <a href="${escapeHtml(safeHref(record.url))}" target="_blank" rel="noreferrer">${escapeHtml(title)}</a>
      </div>
      <div class="record-url" title="${escapeHtml(record.url)}">${escapeHtml(record.url)}</div>
      <div class="record-time">${formatTime(record.visitTime)}</div>
    `;
    fragment.appendChild(li);
  });
  listEl.appendChild(fragment);
}

function createDomainItem(item) {
  const li = document.createElement('li');
  li.className = 'domain';
  if (expanded.has(item.key)) li.classList.add('expanded');

  const row = document.createElement('div');
  row.className = 'domain-row';
  row.innerHTML = `
    <span class="chevron">▶</span>
    <span class="domain-name" title="${escapeHtml(item.label)}">${escapeHtml(item.label)}</span>
    <span class="domain-count">${item.records.length}</span>
    <button class="del-domain-btn" title="删除该域名及浏览记录">✕</button>
  `;

  const recordList = document.createElement('ul');
  recordList.className = 'record-list' + (expanded.has(item.key) ? '' : ' hidden');
  if (expanded.has(item.key)) {
    renderRecords(recordList, item.records);
    recordList.dataset.rendered = '1';
  }

  row.addEventListener('click', (e) => {
    if (e.target.closest('.del-domain-btn')) return;
    toggleItem(item, li, recordList);
  });

  const delBtn = row.querySelector('.del-domain-btn');
  delBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    handleDeleteDomain(item.key);
  });

  li.appendChild(row);
  li.appendChild(recordList);
  return li;
}

function toggleItem(item, li, recordList) {
  if (expanded.has(item.key)) {
    expanded.delete(item.key);
    li.classList.remove('expanded');
    recordList.classList.add('hidden');
    return;
  }

  expanded.add(item.key);
  li.classList.add('expanded');
  recordList.classList.remove('hidden');

  // 懒渲染：首次展开时才生成记录节点
  if (!recordList.dataset.rendered) {
    renderRecords(recordList, item.records);
    recordList.dataset.rendered = '1';
  }
}

function render() {
  groups = groupByDomain(allRecords);
  const items = buildItems();

  domainListEl.innerHTML = '';
  const fragment = document.createDocumentFragment();
  items.forEach((item) => fragment.appendChild(createDomainItem(item)));
  domainListEl.appendChild(fragment);

  totalCountEl.textContent = allRecords.length;
  emptyState.classList.toggle('hidden', items.length > 0);
}

// ========== 数据操作 ==========
async function load() {
  const result = await chrome.storage.local.get(['records', 'privateDomains']);
  allRecords = result.records || [];
  privateDomains = result.privateDomains || [];
  render();
}

async function handleDeleteDomain(key) {
  const isHost = groups.has(key);
  const isCfg = privateDomains.includes(key);

  let count = 0;
  if (isHost) count = groups.get(key).length;
  else if (isCfg) count = allRecords.filter((r) => isPrivateDomain(r.url, [key])).length;

  const msg = `确定删除「${key}」吗？\n将同时删除 ${count} 条私密浏览记录，并从私密域名配置中移除。`;
  if (!confirm(msg)) return;

  // 1. 清理浏览记录
  let remaining;
  if (isHost) {
    remaining = allRecords.filter((r) => getDomain(r.url) !== key);
  } else if (isCfg) {
    remaining = allRecords.filter((r) => !isPrivateDomain(r.url, [key]));
  } else {
    remaining = allRecords;
  }

  // 2. 清理私密域名配置
  let updatedDomains;
  if (isCfg) {
    updatedDomains = privateDomains.filter((c) => c !== key);
  } else if (isHost) {
    updatedDomains = privateDomains.filter((cfg) => {
      const cleanCfg = cfg.replace(/^www\./, '');
      const cleanHost = key.replace(/^www\./, '');
      if (cleanCfg === cleanHost) return false;
      if (isPrivateDomain('https://' + key, [cfg])) return false;
      return true;
    });
  } else {
    updatedDomains = privateDomains;
  }

  await chrome.storage.local.set({ records: remaining, privateDomains: updatedDomains });
  expanded.delete(key);
  await load();
}

// ========== 新增域名对话框 ==========
function openDialog() {
  newDomainInput.value = '';
  dialogOverlay.classList.remove('hidden');
  setTimeout(() => newDomainInput.focus(), 50);
}

function closeDialog() {
  dialogOverlay.classList.add('hidden');
}

async function handleAddDomain() {
  const raw = newDomainInput.value.trim();
  if (!raw) return;

  let cleaned = raw.toLowerCase();
  cleaned = cleaned.replace(/^https?:\/\//, '');
  cleaned = cleaned.split('/')[0];
  if (!cleaned) {
    alert('请输入有效的域名');
    return;
  }
  if (privateDomains.includes(cleaned)) {
    alert('该域名已存在于私密配置中');
    return;
  }

  privateDomains.push(cleaned);
  await chrome.storage.local.set({ privateDomains });
  closeDialog();
  await load();
}

addDomainBtn.addEventListener('click', openDialog);
dialogCancelBtn.addEventListener('click', closeDialog);
dialogConfirmBtn.addEventListener('click', handleAddDomain);
dialogOverlay.addEventListener('click', (e) => {
  if (e.target === dialogOverlay) closeDialog();
});
newDomainInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleAddDomain();
  if (e.key === 'Escape') closeDialog();
});

clearBtn.addEventListener('click', async () => {
  if (!confirm('确定要清空所有私密历史记录吗？')) return;
  await clearAllRecords();
  expanded.clear();
  await load();
});

// 存储变化时自动刷新（例如 background 记录到新访问）
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  if (changes.records || changes.privateDomains) load();
});

load();
