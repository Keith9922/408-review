/* 408 home dashboard: shared appearance and local learning progress. */
(function () {
  'use strict';

  const STORAGE_PREFIX = 'kaoyan408-study:v1';
  const PREFS_KEY = STORAGE_PREFIX + ':preferences';
  const DECK_PREFIX = STORAGE_PREFIX + ':deck:';
  const root = document.documentElement;
  const themeButton = document.querySelector('[data-theme-toggle]');

  function readJSON(key, fallback) {
    try {
      const value = window.localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      // The dashboard remains usable when storage is unavailable.
    }
  }

  function systemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function effectiveTheme() {
    return root.dataset.theme === 'dark' || root.dataset.theme === 'light'
      ? root.dataset.theme
      : systemTheme();
  }

  function updateThemeControl() {
    if (!themeButton) return;
    const dark = effectiveTheme() === 'dark';
    themeButton.setAttribute('aria-label', dark ? '切换为浅色外观' : '切换为深色外观');
    themeButton.setAttribute('title', dark ? '切换为浅色外观' : '切换为深色外观');
    themeButton.innerHTML = dark
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.64 5.64 7.2 7.2M16.8 16.8l1.56 1.56M18.36 5.64 16.8 7.2M7.2 16.8l-1.56 1.56"/><circle cx="12" cy="12" r="4.1"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 15.2A8.3 8.3 0 0 1 8.8 4a8.3 8.3 0 1 0 11.2 11.2Z"/></svg>';
  }

  if (themeButton) {
    themeButton.addEventListener('click', function () {
      const nextTheme = effectiveTheme() === 'dark' ? 'light' : 'dark';
      const preferences = readJSON(PREFS_KEY, {});
      root.dataset.theme = nextTheme;
      writeJSON(PREFS_KEY, {
        mode: preferences.mode === 'deck' ? 'deck' : 'reader',
        theme: nextTheme
      });
      updateThemeControl();
    });
  }

  const colorScheme = window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;
  if (colorScheme) {
    const handleSystemTheme = function () {
      const preferences = readJSON(PREFS_KEY, {});
      if (preferences.theme !== 'light' && preferences.theme !== 'dark') updateThemeControl();
    };
    if (colorScheme.addEventListener) colorScheme.addEventListener('change', handleSystemTheme);
    else if (colorScheme.addListener) colorScheme.addListener(handleSystemTheme);
  }

  function allDeckStates() {
    const states = [];
    try {
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (!key || key.indexOf(DECK_PREFIX) !== 0) continue;
        const value = readJSON(key, null);
        if (value && typeof value === 'object') states.push({ key: key, value: value });
      }
    } catch (error) {
      return [];
    }
    return states;
  }

  function stateForCourse(states, course) {
    const marker = '/' + course + '/';
    return states
      .filter(function (entry) { return entry.key.indexOf(marker) !== -1; })
      .sort(function (left, right) {
        return Number(right.value.updatedAt || 0) - Number(left.value.updatedAt || 0);
      })[0] || null;
  }

  function validMastered(value, total) {
    if (!Array.isArray(value)) return [];
    return Array.from(new Set(value.filter(function (index) {
      return Number.isInteger(index) && index >= 0 && index < total;
    })));
  }

  function refreshProgress() {
    const states = allDeckStates();
    const recent = [];

    document.querySelectorAll('[data-course]').forEach(function (card) {
      const course = card.getAttribute('data-course');
      const total = Math.max(1, Number(card.getAttribute('data-total')) || 1);
      const entry = stateForCourse(states, course);
      const state = entry ? entry.value : {};
      const mastered = validMastered(state.mastered, total);
      const lastIndex = Math.max(0, Math.min(total - 1, Number(state.lastIndex) || 0));
      const hasProgress = mastered.length > 0 || lastIndex > 0;
      const href = course + '/index.html#/' + (lastIndex + 1);
      const count = card.querySelector('[data-course-count]');
      const fill = card.querySelector('[data-course-fill]');
      const link = card.querySelector('[data-course-link]');

      if (count) count.textContent = mastered.length + ' / ' + total;
      if (fill) fill.style.width = ((mastered.length / total) * 100).toFixed(2) + '%';
      if (link) {
        link.href = hasProgress ? href : course + '/index.html';
        link.textContent = mastered.length === total
          ? '再次复习'
          : (hasProgress ? '继续学习' : '开始学习');
      }

      if (entry) {
        recent.push({
          course: course,
          href: href,
          lastIndex: lastIndex,
          updatedAt: Number(state.updatedAt || 0)
        });
      }
    });

    recent.sort(function (left, right) { return right.updatedAt - left.updatedAt; });
    const continueLink = document.querySelector('[data-continue]');
    if (continueLink && recent.length) {
      const latest = recent[0];
      const names = {
        'data-structure': '数据结构',
        'operating-system': '操作系统',
        'computer-organization': '组成原理',
        'computer-network': '计算机网络'
      };
      continueLink.href = latest.href;
      continueLink.textContent = '继续：' + names[latest.course] + ' · 第 ' + (latest.lastIndex + 1) + ' 节';
    }
  }

  updateThemeControl();
  refreshProgress();
  window.addEventListener('pageshow', refreshProgress);
  window.addEventListener('storage', function (event) {
    if (event.key === PREFS_KEY && event.newValue) {
      const preferences = readJSON(PREFS_KEY, {});
      if (preferences.theme === 'light' || preferences.theme === 'dark') {
        root.dataset.theme = preferences.theme;
      }
      updateThemeControl();
    }
    if (event.key && event.key.indexOf(DECK_PREFIX) === 0) refreshProgress();
  });
})();
