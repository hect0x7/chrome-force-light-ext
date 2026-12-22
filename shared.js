(() => {
  const STORAGE_KEYS = {
    SITES: 'forceLightSites',
    DEFAULT_MODE: 'forceLightDefaultMode',
    TAB_OVERRIDES: 'forceLightTabOverrides'
  };

  const MODES = {
    OFF: 'off',
    BYPASS: 'bypass',
    DEEP: 'deep'
  };

  const UNSUPPORTED_PROTOCOLS = new Set([
    'chrome:',
    'chrome-extension:',
    'edge:',
    'about:',
    'devtools:',
    'view-source:',
    'data:',
    'blob:'
  ]);

  function t(key, substitutions) {
    try {
      const msg = chrome?.i18n?.getMessage(key, substitutions);
      if (msg) return msg;
    } catch {
      // Fallback to key when i18n is unavailable.
    }
    return key;
  }

  function getSiteInfo(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') {
      return { supported: false, reason: t('errInvalidUrl') };
    }
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return { supported: false, reason: t('errParseUrl') };
    }

    if (UNSUPPORTED_PROTOCOLS.has(parsed.protocol)) {
      return { supported: false, reason: t('errBuiltinPage') };
    }

    if (
      parsed.hostname === 'chromewebstore.google.com' ||
      parsed.hostname === 'chrome.google.com' && parsed.pathname.startsWith('/webstore')
    ) {
      return { supported: false, reason: t('errWebStore') };
    }

    if (parsed.protocol === 'file:') {
      const normalized = `${parsed.protocol}//${parsed.pathname}`;
      const segments = decodeURIComponent(parsed.pathname).split('/').filter(Boolean);
      const label = segments.length ? segments[segments.length - 1] : t('localHtmlFile');
      return {
        supported: true,
        isFile: true,
        siteKey: normalized,
        label,
        subtitle: decodeURIComponent(parsed.pathname),
        matchPattern: null
      };
    }

    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      const host = parsed.hostname.toLowerCase();
      return {
        supported: true,
        isFile: false,
        siteKey: host,
        label: host,
        subtitle: parsed.origin,
        matchPattern: `*://${host}/*`
      };
    }

    return { supported: false, reason: t('errProtocol', [parsed.protocol]) };
  }

  function siteKeyToMatchPattern(siteKey) {
    if (!siteKey || typeof siteKey !== 'string') return null;
    if (siteKey.startsWith('file://')) return null;
    if (/^[a-z0-9.-]+$/i.test(siteKey)) {
      return `*://${siteKey.toLowerCase()}/*`;
    }
    return null;
  }

  function normalizeMode(mode) {
    if (mode === MODES.DEEP || mode === MODES.BYPASS || mode === MODES.OFF) {
      return mode;
    }
    return MODES.OFF;
  }

  globalThis.ForceLightShared = {
    STORAGE_KEYS,
    MODES,
    t,
    getSiteInfo,
    siteKeyToMatchPattern,
    normalizeMode
  };
})();
