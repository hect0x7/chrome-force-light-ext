(() => {
  const shared = globalThis.ForceLightShared;
  if (!shared) return;

  const { STORAGE_KEYS, MODES, getSiteInfo, normalizeMode } = shared;

  const STYLE_ID = '__force_light_style__';
  const EARLY_STYLE_ID = '__force_light_early_style__';
  const META_ATTR = 'data-force-light-managed';
  const DARK_RE = /\(\s*prefers-color-scheme\s*:\s*dark\s*\)/gi;
  const LIGHT_RE = /\(\s*prefers-color-scheme\s*:\s*light\s*\)/gi;
  const ANY_SCHEME_RE = /prefers-color-scheme\s*:\s*(dark|light)/i;

  let currentMode = MODES.OFF;
  let headObserver = null;
  let deepSweepTimer = null;

  const savedMetas = new Map();
  const savedMediaAttrs = new Map();
  const savedCssMediaRules = new Map();

  function removeEarlyStyle() {
    const early = document.getElementById(EARLY_STYLE_ID);
    if (early) early.remove();
  }

  function ensureLightStyle() {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = ':root, html { color-scheme: only light !important; }';
      (document.head || document.documentElement).appendChild(style);
    }
    removeEarlyStyle();
  }

  function removeLightStyle() {
    const style = document.getElementById(STYLE_ID);
    if (style) style.remove();
    removeEarlyStyle();
  }

  function ensureColorSchemeMeta() {
    const head = document.head || document.documentElement;
    if (!head) return;

    const existingMetas = document.querySelectorAll('meta[name="color-scheme" i]');
    for (const meta of existingMetas) {
      if (meta.hasAttribute(META_ATTR)) continue;
      if (!savedMetas.has(meta)) {
        savedMetas.set(meta, meta.getAttribute('content'));
      }
      if (meta.getAttribute('content') !== 'only light') {
        meta.setAttribute('content', 'only light');
      }
    }

    let managed = head.querySelector(`meta[${META_ATTR}]`);
    if (!managed) {
      managed = document.createElement('meta');
      managed.name = 'color-scheme';
      managed.content = 'only light';
      managed.setAttribute(META_ATTR, '1');
      head.appendChild(managed);
    } else if (head.lastElementChild !== managed) {
      head.appendChild(managed);
    }
  }

  function restoreColorSchemeMeta() {
    for (const meta of document.querySelectorAll(`meta[${META_ATTR}]`)) {
      meta.remove();
    }
    for (const [meta, originalContent] of savedMetas.entries()) {
      if (!meta.isConnected) continue;
      if (originalContent === null) {
        meta.removeAttribute('content');
      } else {
        meta.setAttribute('content', originalContent);
      }
    }
    savedMetas.clear();
  }

  function rewriteMediaQuery(mediaText) {
    if (!mediaText || !ANY_SCHEME_RE.test(mediaText)) return null;
    if (DARK_RE.test(mediaText)) {
      DARK_RE.lastIndex = 0;
      return 'not all';
    }
    if (LIGHT_RE.test(mediaText)) {
      LIGHT_RE.lastIndex = 0;
      return mediaText.replace(LIGHT_RE, 'all');
    }
    return null;
  }

  function processRuleList(rules) {
    if (!rules) return;
    for (let i = 0; i < rules.length; i += 1) {
      const rule = rules[i];
      if (rule.type === CSSRule.MEDIA_RULE && rule.media) {
        const text = rule.media.mediaText;
        if (ANY_SCHEME_RE.test(text) && !savedCssMediaRules.has(rule)) {
          const rewritten = rewriteMediaQuery(text);
          if (rewritten) {
            savedCssMediaRules.set(rule, text);
            try {
              rule.media.mediaText = rewritten;
            } catch {
              savedCssMediaRules.delete(rule);
            }
          }
        }
        if (rule.cssRules) {
          processRuleList(rule.cssRules);
        }
      } else if (rule.type === CSSRule.IMPORT_RULE && rule.styleSheet) {
        try {
          processRuleList(rule.styleSheet.cssRules);
        } catch {
          // Cross-origin imported stylesheet cannot be read.
        }
      } else if (rule.cssRules) {
        processRuleList(rule.cssRules);
      }
    }
  }

  function applyDeepLightOverride() {
    const mediaElements = document.querySelectorAll('link[rel~="stylesheet"][media], style[media]');
    for (const el of mediaElements) {
      const media = el.getAttribute('media');
      if (!media || !ANY_SCHEME_RE.test(media)) continue;
      const rewritten = rewriteMediaQuery(media);
      if (rewritten && !savedMediaAttrs.has(el)) {
        savedMediaAttrs.set(el, media);
        el.setAttribute('media', rewritten);
      }
    }

    for (const sheet of Array.from(document.styleSheets || [])) {
      try {
        if (sheet.cssRules) {
          processRuleList(sheet.cssRules);
        }
      } catch {
        // Cross-origin stylesheet; skip silently.
      }
    }
  }

  function restoreDeepLightOverride() {
    for (const [el, originalMedia] of savedMediaAttrs.entries()) {
      if (el.isConnected) {
        el.setAttribute('media', originalMedia);
      }
    }
    savedMediaAttrs.clear();

    for (const [rule, originalMediaText] of savedCssMediaRules.entries()) {
      try {
        rule.media.mediaText = originalMediaText;
      } catch {
        // Stylesheet was removed.
      }
    }
    savedCssMediaRules.clear();
  }

  function scheduleDeepSweep() {
    if (currentMode !== MODES.DEEP) return;
    if (deepSweepTimer) clearTimeout(deepSweepTimer);
    deepSweepTimer = setTimeout(() => {
      deepSweepTimer = null;
      if (currentMode === MODES.DEEP) {
        applyDeepLightOverride();
      }
    }, 80);
  }

  function startObserver() {
    if (headObserver) return;
    const target = document.documentElement;
    if (!target) return;

    headObserver = new MutationObserver((mutations) => {
      if (currentMode === MODES.OFF) return;
      let needsMetaCheck = false;
      let needsStyleCheck = false;

      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          const tag = node.tagName;
          if (tag === 'META' && !node.hasAttribute(META_ATTR)) {
            if ((node.getAttribute('name') || '').toLowerCase() === 'color-scheme') {
              needsMetaCheck = true;
            }
          } else if (tag === 'HEAD') {
            needsMetaCheck = true;
            needsStyleCheck = true;
          } else if (tag === 'STYLE' || tag === 'LINK') {
            needsStyleCheck = true;
          }
        }
      }

      if (needsMetaCheck) {
        ensureColorSchemeMeta();
      }
      if (needsStyleCheck && currentMode === MODES.DEEP) {
        scheduleDeepSweep();
      }
    });

    headObserver.observe(target, { childList: true, subtree: true });
  }

  function stopObserver() {
    if (headObserver) {
      headObserver.disconnect();
      headObserver = null;
    }
    if (deepSweepTimer) {
      clearTimeout(deepSweepTimer);
      deepSweepTimer = null;
    }
  }

  function applyMode(nextMode) {
    const mode = normalizeMode(nextMode);
    currentMode = mode;

    if (document.documentElement) {
      document.documentElement.dataset.forceLightMode = mode;
    }

    if (mode === MODES.OFF) {
      stopObserver();
      restoreDeepLightOverride();
      restoreColorSchemeMeta();
      removeLightStyle();
      return;
    }

    ensureLightStyle();
    ensureColorSchemeMeta();
    startObserver();

    if (mode === MODES.DEEP) {
      applyDeepLightOverride();
      scheduleDeepSweep();
    } else {
      restoreDeepLightOverride();
    }
  }

  function resolveInitialMode() {
    const info = getSiteInfo(window.location.href);
    if (!info.supported) return;

    chrome.runtime.sendMessage({ type: 'GET_EFFECTIVE_MODE', url: window.location.href }, (resp) => {
      if (chrome.runtime.lastError) {
        chrome.storage.local.get(STORAGE_KEYS.SITES, (data) => {
          const sites = data[STORAGE_KEYS.SITES] || {};
          const entry = sites[info.siteKey];
          applyMode(entry ? entry.mode : MODES.OFF);
        });
        return;
      }
      if (resp && resp.mode) {
        applyMode(resp.mode);
      }
    });
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'APPLY_MODE') {
      applyMode(msg.mode);
      sendResponse({ ok: true, mode: currentMode });
    } else if (msg.type === 'PING_STATE') {
      sendResponse({ ok: true, mode: currentMode });
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      if (currentMode !== MODES.OFF) {
        ensureLightStyle();
        ensureColorSchemeMeta();
        if (currentMode === MODES.DEEP) {
          applyDeepLightOverride();
        }
      }
    }, { once: true });

    window.addEventListener('load', () => {
      if (currentMode === MODES.DEEP) {
        applyDeepLightOverride();
      }
    }, { once: true });
  }

  resolveInitialMode();
})();
