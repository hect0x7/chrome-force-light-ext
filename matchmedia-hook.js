(() => {
  if (window.__forceLightMatchMediaHooked) return;
  window.__forceLightMatchMediaHooked = true;

  const nativeMatchMedia = window.matchMedia ? window.matchMedia.bind(window) : null;
  if (!nativeMatchMedia) return;

  const DARK_RE = /prefers-color-scheme\s*:\s*dark/i;
  const LIGHT_RE = /prefers-color-scheme\s*:\s*light/i;

  function isDeepEnabled() {
    return document.documentElement?.dataset?.forceLightMode !== 'off';
  }

  function createFixedMql(query, matches) {
    const base = nativeMatchMedia(matches ? 'all' : 'not all');
    const listeners = new Set();

    return new Proxy(base, {
      get(target, prop) {
        if (prop === 'matches') return matches;
        if (prop === 'media') return query;
        if (prop === 'addEventListener') {
          return (type, fn) => {
            if (type === 'change' && typeof fn === 'function') listeners.add(fn);
          };
        }
        if (prop === 'removeEventListener') {
          return (type, fn) => {
            if (type === 'change') listeners.delete(fn);
          };
        }
        if (prop === 'addListener') {
          return (fn) => {
            if (typeof fn === 'function') listeners.add(fn);
          };
        }
        if (prop === 'removeListener') {
          return (fn) => {
            listeners.delete(fn);
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
  }

  window.matchMedia = function patchedMatchMedia(query) {
    if (isDeepEnabled() && typeof query === 'string') {
      if (DARK_RE.test(query)) {
        return createFixedMql(query, false);
      }
      if (LIGHT_RE.test(query)) {
        return createFixedMql(query, true);
      }
    }
    return nativeMatchMedia(query);
  };
})();
