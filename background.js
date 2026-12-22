importScripts('shared.js');

const {
  STORAGE_KEYS,
  MODES,
  t,
  getSiteInfo,
  siteKeyToMatchPattern,
  normalizeMode
} = globalThis.ForceLightShared;

const DYNAMIC_SCRIPT_IDS = {
  BYPASS_EARLY: 'force-light-bypass-early',
  DEEP_MATCHMEDIA: 'force-light-deep-matchmedia'
};

async function getSites() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.SITES);
  return data[STORAGE_KEYS.SITES] || {};
}

async function saveSites(sites) {
  await chrome.storage.local.set({ [STORAGE_KEYS.SITES]: sites });
  await syncDynamicScripts(sites);
}

async function getDefaultMode() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.DEFAULT_MODE);
  const mode = normalizeMode(data[STORAGE_KEYS.DEFAULT_MODE]);
  return mode === MODES.OFF ? MODES.BYPASS : mode;
}

async function setDefaultMode(mode) {
  const normalized = mode === MODES.DEEP ? MODES.DEEP : MODES.BYPASS;
  await chrome.storage.local.set({ [STORAGE_KEYS.DEFAULT_MODE]: normalized });
  return normalized;
}

async function getTabOverrides() {
  const data = await chrome.storage.session.get(STORAGE_KEYS.TAB_OVERRIDES);
  return data[STORAGE_KEYS.TAB_OVERRIDES] || {};
}

async function setTabOverride(tabId, mode) {
  const overrides = await getTabOverrides();
  if (!mode || mode === null) {
    delete overrides[String(tabId)];
  } else {
    overrides[String(tabId)] = normalizeMode(mode);
  }
  await chrome.storage.session.set({ [STORAGE_KEYS.TAB_OVERRIDES]: overrides });
}

async function syncDynamicScripts(sitesInput) {
  const sites = sitesInput || (await getSites());
  const bypassMatches = new Set();
  const deepMatches = new Set();

  for (const [siteKey, entry] of Object.entries(sites)) {
    const mode = normalizeMode(entry?.mode);
    if (mode === MODES.OFF) continue;
    const pattern = siteKeyToMatchPattern(siteKey);
    if (!pattern) continue;
    bypassMatches.add(pattern);
    if (mode === MODES.DEEP) {
      deepMatches.add(pattern);
    }
  }

  try {
    await chrome.scripting.unregisterContentScripts({
      ids: [DYNAMIC_SCRIPT_IDS.BYPASS_EARLY, DYNAMIC_SCRIPT_IDS.DEEP_MATCHMEDIA]
    });
  } catch {
    // Ignore when not yet registered.
  }

  const toRegister = [];
  if (bypassMatches.size > 0) {
    toRegister.push({
      id: DYNAMIC_SCRIPT_IDS.BYPASS_EARLY,
      matches: Array.from(bypassMatches),
      js: ['bypass-early.js'],
      runAt: 'document_start',
      allFrames: true,
      persistAcrossSessions: true
    });
  }
  if (deepMatches.size > 0) {
    toRegister.push({
      id: DYNAMIC_SCRIPT_IDS.DEEP_MATCHMEDIA,
      matches: Array.from(deepMatches),
      js: ['matchmedia-hook.js'],
      runAt: 'document_start',
      allFrames: true,
      world: 'MAIN',
      persistAcrossSessions: true
    });
  }

  if (toRegister.length > 0) {
    try {
      await chrome.scripting.registerContentScripts(toRegister);
    } catch (err) {
      console.warn('[Force Light] registerContentScripts failed:', err);
    }
  }
}

async function getEffectiveState(tabId, url) {
  const info = getSiteInfo(url);
  if (!info.supported) {
    return {
      supported: false,
      reason: info.reason,
      mode: MODES.OFF,
      source: 'none',
      siteInfo: info
    };
  }

  const [sites, overrides] = await Promise.all([getSites(), getTabOverrides()]);
  const tabKey = tabId !== undefined && tabId !== null ? String(tabId) : null;

  if (tabKey && Object.prototype.hasOwnProperty.call(overrides, tabKey)) {
    return {
      supported: true,
      mode: normalizeMode(overrides[tabKey]),
      source: 'tab',
      siteMode: normalizeMode(sites[info.siteKey]?.mode),
      siteInfo: info
    };
  }

  const siteMode = normalizeMode(sites[info.siteKey]?.mode);
  return {
    supported: true,
    mode: siteMode,
    source: siteMode === MODES.OFF ? 'none' : 'site',
    siteMode,
    siteInfo: info
  };
}

async function updateBadge(tabId, mode) {
  if (tabId === undefined || tabId === null) return;
  try {
    if (mode === MODES.DEEP) {
      await chrome.action.setBadgeText({ tabId, text: 'L+' });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#2563EB' });
      await chrome.action.setBadgeTextColor({ tabId, color: '#FFFFFF' });
    } else if (mode === MODES.BYPASS) {
      await chrome.action.setBadgeText({ tabId, text: 'L' });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#D97706' });
      await chrome.action.setBadgeTextColor({ tabId, color: '#FFFFFF' });
    } else {
      await chrome.action.setBadgeText({ tabId, text: '' });
    }
  } catch {
    // Tab may have been closed.
  }
}

async function pushModeToTab(tabId, mode) {
  await updateBadge(tabId, mode);
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'APPLY_MODE', mode });
  } catch {
    // Content script may not be ready or tab is restricted.
  }
}

async function applySiteChangeToMatchingTabs(siteKey, mode) {
  const [tabs, overrides] = await Promise.all([
    chrome.tabs.query({}),
    getTabOverrides()
  ]);

  for (const tab of tabs) {
    if (!tab.id || !tab.url) continue;
    if (Object.prototype.hasOwnProperty.call(overrides, String(tab.id))) continue;
    const info = getSiteInfo(tab.url);
    if (info.supported && info.siteKey === siteKey) {
      await pushModeToTab(tab.id, mode);
    }
  }
}

async function toggleSiteForTab(tab) {
  if (!tab || !tab.id || !tab.url) return;
  const info = getSiteInfo(tab.url);
  if (!info.supported) return;

  const sites = await getSites();
  const existing = normalizeMode(sites[info.siteKey]?.mode);
  await setTabOverride(tab.id, null);

  if (existing !== MODES.OFF) {
    delete sites[info.siteKey];
    await saveSites(sites);
    await applySiteChangeToMatchingTabs(info.siteKey, MODES.OFF);
  } else {
    const defaultMode = await getDefaultMode();
    sites[info.siteKey] = {
      mode: defaultMode,
      label: info.label,
      isFile: Boolean(info.isFile),
      updatedAt: Date.now()
    };
    await saveSites(sites);
    await applySiteChangeToMatchingTabs(info.siteKey, defaultMode);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get(STORAGE_KEYS.DEFAULT_MODE);
  if (!data[STORAGE_KEYS.DEFAULT_MODE]) {
    await chrome.storage.local.set({ [STORAGE_KEYS.DEFAULT_MODE]: MODES.BYPASS });
  }
  await syncDynamicScripts();
});

chrome.runtime.onStartup.addListener(async () => {
  await syncDynamicScripts();
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  await setTabOverride(tabId, null);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!tab.url) return;
  if (changeInfo.status === 'loading' || changeInfo.status === 'complete' || changeInfo.url) {
    const state = await getEffectiveState(tabId, tab.url);
    await updateBadge(tabId, state.mode);
  }
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url) return;
    const state = await getEffectiveState(tabId, tab.url);
    await updateBadge(tabId, state.mode);
  } catch {
    // Ignore closed tabs.
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-site') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await toggleSiteForTab(tab);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  (async () => {
    if (msg.type === 'GET_EFFECTIVE_MODE') {
      const tabId = sender.tab ? sender.tab.id : msg.tabId;
      const url = msg.url || sender.tab?.url;
      const state = await getEffectiveState(tabId, url);
      if (tabId !== undefined && tabId !== null) {
        await updateBadge(tabId, state.mode);
      }
      sendResponse(state);
      return;
    }

    if (msg.type === 'POPUP_INIT') {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const [sites, defaultMode] = await Promise.all([getSites(), getDefaultMode()]);
      const state = tab
        ? await getEffectiveState(tab.id, tab.url)
        : { supported: false, reason: t('errNoActiveTab'), mode: MODES.OFF, source: 'none' };
      sendResponse({
        tabId: tab?.id ?? null,
        url: tab?.url ?? '',
        state,
        sites,
        defaultMode
      });
      return;
    }

    if (msg.type === 'SET_SITE_MODE') {
      const { siteKey, label, isFile, mode, tabId } = msg;
      const nextMode = normalizeMode(mode);
      const sites = await getSites();

      if (tabId !== undefined && tabId !== null) {
        await setTabOverride(tabId, null);
      }

      if (nextMode === MODES.OFF) {
        delete sites[siteKey];
      } else {
        sites[siteKey] = {
          mode: nextMode,
          label: label || siteKey,
          isFile: Boolean(isFile),
          updatedAt: Date.now()
        };
      }

      await saveSites(sites);
      await applySiteChangeToMatchingTabs(siteKey, nextMode);
      sendResponse({ ok: true, sites });
      return;
    }

    if (msg.type === 'SET_TAB_TEMP_MODE') {
      const { tabId, mode } = msg;
      if (tabId === undefined || tabId === null) {
        sendResponse({ ok: false });
        return;
      }
      if (mode === null) {
        await setTabOverride(tabId, null);
        const tab = await chrome.tabs.get(tabId);
        const state = await getEffectiveState(tabId, tab.url);
        await pushModeToTab(tabId, state.mode);
        sendResponse({ ok: true, mode: state.mode });
        return;
      }
      const nextMode = normalizeMode(mode);
      await setTabOverride(tabId, nextMode);
      await pushModeToTab(tabId, nextMode);
      sendResponse({ ok: true, mode: nextMode });
      return;
    }

    if (msg.type === 'SET_DEFAULT_MODE') {
      const updated = await setDefaultMode(msg.mode);
      sendResponse({ ok: true, defaultMode: updated });
      return;
    }

    if (msg.type === 'CLEAR_ALL_SITES') {
      const prevSites = await getSites();
      await saveSites({});
      for (const siteKey of Object.keys(prevSites)) {
        await applySiteChangeToMatchingTabs(siteKey, MODES.OFF);
      }
      sendResponse({ ok: true, sites: {} });
      return;
    }

    sendResponse({ ok: false, error: 'unknown_message' });
  })();

  return true;
});
