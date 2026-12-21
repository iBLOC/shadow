/* ============================================================
   Shadow 落地页脚本
   ------------------------------------------------------------
   ⚠️ 零依赖：无框架、无外部库。
   ⚠️ 无埋点：**不发任何网络请求**（无 fetch / XHR / beacon / pixel），
      不写 localStorage / cookie，不上报任何用户行为。
      只有两件事：① 导航当前项高亮 ② 锚点滚动偏移补偿。
   ============================================================ */
(function () {
  'use strict';

  var SECTIONS = ['local-first', 'privacy-security', 'memory-learns', 'brain-architecture', 'capabilities', 'stories', 'meeting-access', 'download', 'roadmap', 'evidence', 'agent-readings'];

  /** ① 导航当前项高亮 —— 纯本地计算，无上报。 */
  function markCurrentNav() {
    var links = Array.prototype.slice.call(document.querySelectorAll('.nav a[href^="#"]'));
    if (!links.length) return;

    var current = null;
    for (var i = 0; i < SECTIONS.length; i += 1) {
      var el = document.getElementById(SECTIONS[i]);
      if (el && el.getBoundingClientRect().top <= 140) current = SECTIONS[i];
    }

    links.forEach(function (a) {
      var href = a.getAttribute('href').slice(1);
      var on = href === current;
      a.style.color = on ? 'var(--text-primary)' : '';
      a.style.borderBottomColor = on ? 'var(--border-strong)' : 'transparent';
    });
  }

  /** ② 锚点滚动偏移 —— 抵消 sticky 页首的高度。 */
  function offsetAnchorScroll() {
    var head = document.querySelector('.site-head');
    var pad = head ? head.offsetHeight + 12 : 12;

    document.querySelectorAll('a[href^="#"]').forEach(function (a) {
      a.addEventListener('click', function (ev) {
        var id = a.getAttribute('href').slice(1);
        if (!id) return;
        var target = document.getElementById(id);
        if (!target) return;
        ev.preventDefault();
        var top = target.getBoundingClientRect().top + window.pageYOffset - pad;
        window.scrollTo({ top: top, behavior: 'smooth' });
        history.replaceState(null, '', '#' + id);
      });
    });
  }

  function init() {
    offsetAnchorScroll();
    markCurrentNav();
    window.addEventListener('scroll', markCurrentNav, { passive: true });
    window.addEventListener('resize', markCurrentNav);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
