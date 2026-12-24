/* 统一主题控制：默认日间模式（白底扁平），支持一键切换夜间模式并跨页面同步 */
(function (global) {
  'use strict';

  var KEY = 'qy_theme';

  function getTheme() {
    try {
      var v = localStorage.getItem(KEY);
      return v === 'dark' ? 'dark' : 'light';
    } catch (e) {
      return 'light';
    }
  }

  function updateButtons(theme) {
    var btns = document.querySelectorAll('[data-theme-toggle]');
    btns.forEach(function (btn) {
      btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
      btn.setAttribute('title', theme === 'dark' ? '切换为日间模式' : '切换为夜间模式');
      btn.textContent = theme === 'dark' ? '☀️ 日间' : '🌙 夜间';
    });
  }

  function apply(theme, save) {
    var t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    if (save) {
      try { localStorage.setItem(KEY, t); } catch (e) {}
    }
    updateButtons(t);
  }

  function toggle() {
    apply(getTheme() === 'dark' ? 'light' : 'dark', true);
  }

  // 立即应用，避免页面首帧闪烁
  apply(getTheme(), false);

  function bindAll() {
    updateButtons(getTheme());
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-theme-toggle]');
      if (!btn) return;
      e.preventDefault();
      toggle();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindAll);
  } else {
    bindAll();
  }

  global.addEventListener('storage', function (e) {
    if (e.key === KEY) apply(e.newValue === 'dark' ? 'dark' : 'light', false);
  });

  global.ElevatorTheme = { get: getTheme, set: function (t) { apply(t, true); }, toggle: toggle };
})(window);
