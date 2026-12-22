(() => {
  const { MODES, t } = globalThis.ForceLightShared;

  function localizeStaticElements() {
    const uiLang = chrome?.i18n?.getUILanguage?.();
    if (uiLang) {
      document.documentElement.lang = uiLang;
    }
    for (const el of document.querySelectorAll('[data-i18n]')) {
      el.textContent = t(el.dataset.i18n);
    }
    for (const el of document.querySelectorAll('[data-i18n-title]')) {
      el.title = t(el.dataset.i18nTitle);
    }
    for (const el of document.querySelectorAll('[data-i18n-aria]')) {
      el.setAttribute('aria-label', t(el.dataset.i18nAria));
    }
  }

  const els = {
    siteLabel: document.getElementById('siteLabel'),
    siteSub: document.getElementById('siteSub'),
    siteToggle: document.getElementById('siteToggle'),
    unsupportedNote: document.getElementById('unsupportedNote'),
    siteControls: document.getElementById('siteControls'),
    modeBypassBtn: document.getElementById('modeBypassBtn'),
    modeDeepBtn: document.getElementById('modeDeepBtn'),
    statusPill: document.getElementById('statusPill'),
    tempToggleBtn: document.getElementById('tempToggleBtn'),
    deepReloadHint: document.getElementById('deepReloadHint'),
    siteCount: document.getElementById('siteCount'),
    clearAllBtn: document.getElementById('clearAllBtn'),
    siteList: document.getElementById('siteList'),
    defaultModeSelect: document.getElementById('defaultModeSelect')
  };

  let ctx = {
    tabId: null,
    url: '',
    state: null,
    sites: {},
    defaultMode: MODES.BYPASS
  };

  function send(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, (resp) => resolve(resp));
    });
  }

  function renderCurrentSite() {
    const { state } = ctx;
    if (!state || !state.supported) {
      els.siteLabel.textContent = t('unsupportedTitle');
      els.siteSub.textContent = ctx.url || '';
      els.siteToggle.checked = false;
      els.siteToggle.disabled = true;
      els.siteControls.classList.add('hidden');
      els.unsupportedNote.classList.remove('hidden');
      els.unsupportedNote.textContent = state?.reason || t('unsupportedFallback');
      return;
    }

    const { siteInfo, mode, source } = state;
    els.siteLabel.textContent = siteInfo.label;
    els.siteSub.textContent = siteInfo.isFile ? t('localHtmlFile') : siteInfo.subtitle;
    els.siteToggle.disabled = false;
    els.siteControls.classList.remove('hidden');
    els.unsupportedNote.classList.add('hidden');

    const active = mode !== MODES.OFF;
    els.siteToggle.checked = active;
    els.siteToggle.dataset.mode = mode;

    els.modeBypassBtn.classList.toggle('active', mode === MODES.BYPASS);
    els.modeDeepBtn.classList.toggle('active', mode === MODES.DEEP);
    els.deepReloadHint.classList.toggle('hidden', mode !== MODES.DEEP);

    els.statusPill.className = 'status-pill';
    if (mode === MODES.BYPASS) {
      els.statusPill.classList.add('bypass');
      els.statusPill.textContent = source === 'tab' ? t('statusTempBypass') : t('statusSiteBypass');
    } else if (mode === MODES.DEEP) {
      els.statusPill.classList.add('deep');
      els.statusPill.textContent = source === 'tab' ? t('statusTempDeep') : t('statusSiteDeep');
    } else {
      els.statusPill.textContent = source === 'tab' ? t('statusTempOff') : t('statusOff');
    }

    if (source === 'tab') {
      els.tempToggleBtn.textContent = t('btnCancelTemp');
    } else {
      els.tempToggleBtn.textContent = active ? t('btnTempOff') : t('btnTempOn');
    }
  }

  function renderSiteList() {
    const entries = Object.entries(ctx.sites || {}).sort(
      (a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0)
    );

    els.siteCount.textContent = String(entries.length);
    els.clearAllBtn.classList.toggle('hidden', entries.length === 0);
    els.siteList.innerHTML = '';

    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-list';
      empty.textContent = t('emptyList');
      els.siteList.appendChild(empty);
      return;
    }

    for (const [siteKey, info] of entries) {
      const item = document.createElement('div');
      item.className = 'site-item';

      const name = document.createElement('span');
      name.className = 'site-item-name';
      name.textContent = info.label || siteKey;
      name.title = siteKey;

      const actions = document.createElement('div');
      actions.className = 'site-item-actions';

      const chip = document.createElement('button');
      chip.type = 'button';
      const isDeep = info.mode === MODES.DEEP;
      chip.className = `mode-chip ${isDeep ? 'deep' : 'bypass'}`;
      chip.textContent = isDeep ? t('chipDeep') : t('chipBypass');
      chip.title = t('chipSwitchTitle');
      chip.addEventListener('click', async () => {
        const nextMode = isDeep ? MODES.BYPASS : MODES.DEEP;
        await send({
          type: 'SET_SITE_MODE',
          siteKey,
          label: info.label || siteKey,
          isFile: Boolean(info.isFile),
          mode: nextMode
        });
        await refresh();
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'remove-btn';
      removeBtn.textContent = '×';
      removeBtn.title = t('removeSiteTitle');
      removeBtn.addEventListener('click', async () => {
        await send({
          type: 'SET_SITE_MODE',
          siteKey,
          mode: MODES.OFF
        });
        await refresh();
      });

      actions.appendChild(chip);
      actions.appendChild(removeBtn);
      item.appendChild(name);
      item.appendChild(actions);
      els.siteList.appendChild(item);
    }
  }

  function renderAll() {
    els.defaultModeSelect.value = ctx.defaultMode;
    renderCurrentSite();
    renderSiteList();
  }

  async function refresh() {
    const data = await send({ type: 'POPUP_INIT' });
    if (data) {
      ctx = data;
      renderAll();
    }
  }

  async function setCurrentSiteMode(mode) {
    if (!ctx.state?.supported) return;
    const { siteInfo } = ctx.state;
    await send({
      type: 'SET_SITE_MODE',
      siteKey: siteInfo.siteKey,
      label: siteInfo.label,
      isFile: siteInfo.isFile,
      mode,
      tabId: ctx.tabId
    });
    await refresh();
  }

  els.siteToggle.addEventListener('change', async () => {
    if (els.siteToggle.checked) {
      await setCurrentSiteMode(ctx.defaultMode || MODES.BYPASS);
    } else {
      await setCurrentSiteMode(MODES.OFF);
    }
  });

  els.modeBypassBtn.addEventListener('click', async () => {
    await setCurrentSiteMode(MODES.BYPASS);
  });

  els.modeDeepBtn.addEventListener('click', async () => {
    await setCurrentSiteMode(MODES.DEEP);
  });

  els.tempToggleBtn.addEventListener('click', async () => {
    if (!ctx.state?.supported || ctx.tabId === null) return;
    const { source, mode } = ctx.state;
    if (source === 'tab') {
      await send({ type: 'SET_TAB_TEMP_MODE', tabId: ctx.tabId, mode: null });
    } else {
      const next = mode === MODES.OFF ? (ctx.defaultMode || MODES.BYPASS) : MODES.OFF;
      await send({ type: 'SET_TAB_TEMP_MODE', tabId: ctx.tabId, mode: next });
    }
    await refresh();
  });

  els.clearAllBtn.addEventListener('click', async () => {
    await send({ type: 'CLEAR_ALL_SITES' });
    await refresh();
  });

  els.defaultModeSelect.addEventListener('change', async () => {
    await send({ type: 'SET_DEFAULT_MODE', mode: els.defaultModeSelect.value });
    await refresh();
  });

  localizeStaticElements();
  refresh();
})();
