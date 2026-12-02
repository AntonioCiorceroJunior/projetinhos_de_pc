(() => {
  'use strict';

  const DEFAULT_SETTINGS = {
    containTurns: false,
    isolateSidebar: false,
    reduceAnimations: false,
    stabilizeScroll: false,
    slimCodeBlocks: false,
    realtimeHud: false
  };

  const RECOMMENDED_PRESET = {
    containTurns: true,
    isolateSidebar: true,
    reduceAnimations: true,
    stabilizeScroll: true,
    slimCodeBlocks: true,
    realtimeHud: false
  };

  const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS);

  const siteStatusEl = document.getElementById('site-status');
  const siteStatusTextEl = document.getElementById('site-status-text');
  const saveNoteEl = document.getElementById('save-note');
  const perfPresetBtn = document.getElementById('btn-perf-preset');
  const resetBtn = document.getElementById('btn-reset-default');

  const checkboxes = {};
  for (const key of SETTING_KEYS) {
    checkboxes[key] = document.getElementById(`toggle-${key}`);
  }

  function renderSettings(settings) {
    for (const key of SETTING_KEYS) {
      if (checkboxes[key]) {
        checkboxes[key].checked = Boolean(settings[key]);
      }
    }
  }

  function flashSaved(msg) {
    if (!saveNoteEl) return;
    saveNoteEl.textContent = msg;
    window.setTimeout(() => {
      saveNoteEl.textContent = '100% local · Apenas CSS/HUD em chatgpt.com';
    }, 1500);
  }

  function saveSettings(partialOrFull, note) {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
      return;
    }
    chrome.storage.local.set(partialOrFull, () => {
      if (!chrome.runtime?.lastError && note) {
        flashSaved(note);
      }
    });
  }

  function checkActiveTab() {
    if (!siteStatusEl || !siteStatusTextEl) return;
    if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.tabs.query) {
      siteStatusEl.className = 'status-bar off-site';
      siteStatusTextEl.textContent = 'Status da aba indisponível neste contexto';
      return;
    }

    try {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (chrome.runtime?.lastError) {
          siteStatusEl.className = 'status-bar off-site';
          siteStatusTextEl.textContent = 'Aba ativa: fora de chatgpt.com';
          return;
        }
        const activeTab = Array.isArray(tabs) ? tabs[0] : null;
        const url = activeTab && typeof activeTab.url === 'string' ? activeTab.url : '';
        if (url.startsWith('https://chatgpt.com/')) {
          siteStatusEl.className = 'status-bar on-site';
          siteStatusTextEl.textContent = 'Aba ativa: chatgpt.com (proteção pronta)';
        } else {
          siteStatusEl.className = 'status-bar off-site';
          siteStatusTextEl.textContent = 'Aba ativa: fora de chatgpt.com';
        }
      });
    } catch (_) {
      siteStatusEl.className = 'status-bar off-site';
      siteStatusTextEl.textContent = 'Aba ativa: fora de chatgpt.com';
    }
  }

  function init() {
    checkActiveTab();

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(DEFAULT_SETTINGS, (items) => {
        if (chrome.runtime?.lastError) {
          renderSettings(DEFAULT_SETTINGS);
        } else {
          renderSettings(items || DEFAULT_SETTINGS);
        }
        document.documentElement.dataset.popupReady = '1';
      });

      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;
        for (const key of SETTING_KEYS) {
          if (Object.prototype.hasOwnProperty.call(changes, key) && checkboxes[key]) {
            checkboxes[key].checked = Boolean(changes[key].newValue);
          }
        }
      });
    } else {
      renderSettings(DEFAULT_SETTINGS);
      document.documentElement.dataset.popupReady = '1';
    }

    for (const key of SETTING_KEYS) {
      const el = checkboxes[key];
      if (!el) continue;
      el.addEventListener('change', () => {
        saveSettings({ [key]: el.checked }, 'Configuração salva');
      });
    }

    if (perfPresetBtn) {
      perfPresetBtn.addEventListener('click', () => {
        renderSettings(RECOMMENDED_PRESET);
        saveSettings(RECOMMENDED_PRESET, 'Modo Performance ativado');
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        renderSettings(DEFAULT_SETTINGS);
        saveSettings(DEFAULT_SETTINGS, 'Padrão restaurado (tudo OFF)');
      });
    }
  }

  init();
})();
