// 设置项：是否删除浏览器原生历史
// true  = 删除原生记录，只保留扩展副本
// false = 只复制，保留原生记录
const STORAGE_KEY = 'deleteBrowserHistory';

const radios = document.querySelectorAll('input[name="historyMode"]');
const statusEl = document.getElementById('status');

let statusTimer = null;

function showStatus(text) {
  statusEl.textContent = text;
  if (statusTimer) clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    statusEl.textContent = '';
  }, 1500);
}

async function loadSetting() {
  const result = await chrome.storage.local.get([STORAGE_KEY]);
  const enabled = result[STORAGE_KEY] === true;
  const value = enabled ? 'delete' : 'copy';
  const target = document.querySelector(
    `input[name="historyMode"][value="${value}"]`
  );
  if (target) target.checked = true;
}

async function saveSetting(value) {
  await chrome.storage.local.set({ [STORAGE_KEY]: value === 'delete' });
  showStatus('已保存');
}

radios.forEach((radio) => {
  radio.addEventListener('change', () => {
    if (radio.checked) saveSetting(radio.value);
  });
});

loadSetting();
