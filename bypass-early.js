(() => {
  const STYLE_ID = '__force_light_early_style__';
  if (document.getElementById(STYLE_ID)) return;

  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = ':root, html { color-scheme: only light !important; }';
  (document.head || document.documentElement).appendChild(style);
})();
