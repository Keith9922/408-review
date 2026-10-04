/*
 * 408 Study Reader UI
 * Native, dependency-free learning chrome for the existing .deck/.slide pages.
 */
(function () {
  'use strict';

  // Presenter preview iframes must remain exact, chrome-free deck renders.
  if (/[?&]preview=\d+/.test(window.location.search || '')) return;

  const root = document.documentElement;
  const STORAGE_PREFIX = 'kaoyan408-study:v1';
  const PREFS_KEY = STORAGE_PREFIX + ':preferences';
  const DECK_KEY = STORAGE_PREFIX + ':deck:' + window.location.pathname;
  const systemThemeQuery = window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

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
      // Private browsing and locked-down file previews may deny storage.
    }
  }

  const bootPreferences = readJSON(PREFS_KEY, {});
  const bootMode = bootPreferences.mode === 'deck' ? 'deck' : 'reader';
  const hasStoredTheme = bootPreferences.theme === 'light' || bootPreferences.theme === 'dark';
  const bootTheme = hasStoredTheme
    ? bootPreferences.theme
    : (systemThemeQuery && systemThemeQuery.matches ? 'dark' : 'light');

  // Set these before DOMContentLoaded to reduce theme/layout flashing.
  root.setAttribute('data-study-ui', '');
  root.setAttribute('data-study-mode', bootMode);
  root.setAttribute('data-study-theme', bootTheme);

  function ready(callback) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', callback, { once: true });
    } else {
      callback();
    }
  }

  ready(function initStudyUI() {
    const deck = document.querySelector('.deck');
    const slides = deck ? Array.from(deck.children).filter(function (element) {
      return element.classList && element.classList.contains('slide');
    }) : [];

    if (!deck || !slides.length) {
      root.removeAttribute('data-study-ui');
      root.removeAttribute('data-study-mode');
      root.removeAttribute('data-study-theme');
      return;
    }

    const total = slides.length;
    const reduceMotion = window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const savedDeck = readJSON(DECK_KEY, {});
    const preferences = {
      mode: root.getAttribute('data-study-mode') || bootMode,
      theme: root.getAttribute('data-study-theme') || bootTheme
    };

    let currentIndex = 0;
    let mode = preferences.mode;
    let theme = preferences.theme;
    let themeIsExplicit = hasStoredTheme;
    let runtimeDispatching = false;
    let tocOpen = false;
    let lastFocusedElement = null;
    let scrollFrame = 0;
    let suppressScrollTrackingUntil = 0;
    let toastTimer = 0;

    const mastered = new Set(
      Array.isArray(savedDeck.mastered)
        ? savedDeck.mastered.filter(function (index) {
          return Number.isInteger(index) && index >= 0 && index < total;
        })
        : []
    );

    const icons = {
      book: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4.5 5.5c2.7-.7 5-.1 7.5 1.5v12c-2.5-1.6-4.8-2.2-7.5-1.5z"/><path d="M19.5 5.5c-2.7-.7-5-.1-7.5 1.5v12c2.5-1.6 4.8-2.2 7.5-1.5z"/></svg>',
      left: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m15 18-6-6 6-6"/></svg>',
      right: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m9 18 6-6-6-6"/></svg>',
      list: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01"/></svg>',
      check: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m5 12.5 4.2 4.2L19 7"/></svg>',
      reader: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 4.5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Z"/><path d="M8 9h8M8 12.5h8M8 16h5"/></svg>',
      deck: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3.5" y="5" width="17" height="13" rx="2"/><path d="m10 9 5 2.5-5 2.5z"/></svg>',
      moon: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 15.2A8.3 8.3 0 0 1 8.8 4a8.3 8.3 0 1 0 11.2 11.2Z"/></svg>',
      sun: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v2M12 19.5v2M4.5 12h-2M21.5 12h-2M5.3 5.3 6.7 6.7M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4"/></svg>',
      close: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/></svg>'
    };

    function cleanText(value) {
      return String(value || '').replace(/\s+/g, ' ').trim();
    }

    function getSlideTitle(slide, index) {
      const declared = cleanText(slide.getAttribute('data-title'));
      const heading = slide.querySelector('h1,h2,h3,.h1,.h2,.h3');
      const headingText = heading ? cleanText(heading.textContent) : '';

      if (!declared || /^cover$/i.test(declared) || /^slide\s*\d+$/i.test(declared)) {
        return headingText || ('第 ' + (index + 1) + ' 节');
      }
      return declared;
    }

    const titles = slides.map(getSlideTitle);
    const firstHeading = slides[0].querySelector('h1,.h1');
    const documentSubject = cleanText(document.title.split('·')[0]);
    const subject = cleanText(firstHeading && firstHeading.textContent) || documentSubject || '408 复习';
    const readerLabel = /\/math\//.test(window.location.pathname)
      ? '考研学习阅读器'
      : '408 学习阅读器';
    const backLink = document.querySelector('.deck-back');
    const homeHref = backLink ? (backLink.getAttribute('href') || '../index.html') : '../index.html';

    slides.forEach(function (slide, index) {
      if (!slide.id) slide.id = 'study-section-' + (index + 1);
      slide.setAttribute('data-study-index', String(index));
      slide.setAttribute('role', 'region');
      slide.setAttribute('aria-label', '第 ' + (index + 1) + ' 节，共 ' + total + ' 节：' + titles[index]);
      slide.setAttribute('data-study-mastered', mastered.has(index) ? 'true' : 'false');
    });

    const shell = document.createElement('div');
    shell.className = 'study-shell';
    shell.innerHTML = [
      '<header class="study-appbar" role="banner">',
      '  <div class="study-appbar__inner">',
      '    <a class="study-brand" data-study-home href="#">',
      '      <span class="study-brand__mark">' + icons.book + '</span>',
      '      <span class="study-brand__copy"><strong data-study-subject></strong><span>' + readerLabel + '</span></span>',
      '    </a>',
      '    <div class="study-section-nav" aria-label="章节导航">',
      '      <button class="study-icon-button" type="button" data-study-action="prev" aria-label="上一节">' + icons.left + '</button>',
      '      <div class="study-current" aria-live="polite" aria-atomic="true">',
      '        <span class="study-current__eyebrow" data-study-position></span>',
      '        <span class="study-current__title" data-study-current-title></span>',
      '      </div>',
      '      <button class="study-icon-button" type="button" data-study-action="next" aria-label="下一节">' + icons.right + '</button>',
      '    </div>',
      '    <div class="study-actions">',
      '      <button class="study-action-button" type="button" data-study-action="toc" aria-label="打开目录" aria-controls="study-toc-panel" aria-expanded="false">',
      '        ' + icons.list + '<span class="study-action-button__label">目录</span>',
      '      </button>',
      '      <button class="study-action-button" type="button" data-study-action="master" aria-label="标记当前章节为已掌握" aria-pressed="false">',
      '        ' + icons.check + '<span class="study-action-button__label" data-study-master-label>已掌握</span>',
      '      </button>',
      '      <div class="study-mode-switch" role="group" aria-label="阅读显示模式">',
      '        <button class="study-mode-button" type="button" data-study-mode-button="reader" aria-label="连续阅读模式" aria-pressed="true">',
      '          ' + icons.reader + '<span class="study-mode-button__label">阅读</span>',
      '        </button>',
      '        <button class="study-mode-button" type="button" data-study-mode-button="deck" aria-label="卡片演示模式" aria-pressed="false">',
      '          ' + icons.deck + '<span class="study-mode-button__label">卡片</span>',
      '        </button>',
      '      </div>',
      '      <button class="study-action-button" type="button" data-study-action="theme" aria-label="切换为深色外观">',
      '        <span data-study-theme-icon>' + icons.moon + '</span><span class="study-visually-hidden" data-study-theme-label>深色外观</span>',
      '      </button>',
      '    </div>',
      '  </div>',
      '  <div class="study-read-progress" role="progressbar" aria-label="阅读进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">',
      '    <span class="study-read-progress__value"></span>',
      '  </div>',
      '</header>',
      '<div class="study-toc-layer" data-study-toc-layer aria-hidden="true">',
      '  <div class="study-toc__scrim" data-study-action="close-toc"></div>',
      '  <aside class="study-toc" id="study-toc-panel" role="dialog" aria-modal="true" aria-labelledby="study-toc-title">',
      '    <div class="study-toc__header">',
      '      <div class="study-toc__topline">',
      '        <div class="study-toc__heading"><h2 id="study-toc-title">学习目录</h2><p data-study-toc-subtitle></p></div>',
      '        <button class="study-toc__close" type="button" data-study-action="close-toc" aria-label="关闭目录">' + icons.close + '</button>',
      '      </div>',
      '      <div class="study-mastery-summary">',
      '        <div class="study-mastery-summary__copy"><span>掌握进度</span><span data-study-mastery-copy></span></div>',
      '        <div class="study-mastery-summary__track"><span class="study-mastery-summary__value"></span></div>',
      '      </div>',
      '    </div>',
      '    <ol class="study-toc__list" data-study-toc-list></ol>',
      '  </aside>',
      '</div>',
      '<nav class="study-mobile-pager" aria-label="章节翻页">',
      '  <button class="study-pager__button" type="button" data-study-action="prev" aria-label="上一节">' + icons.left + '</button>',
      '  <div class="study-pager__status" aria-live="polite"><strong data-study-mobile-title></strong><span data-study-mobile-position></span></div>',
      '  <button class="study-pager__button" type="button" data-study-action="next" aria-label="下一节">' + icons.right + '</button>',
      '</nav>',
      '<div class="study-toast" role="status" aria-live="polite" aria-atomic="true" data-study-toast></div>'
    ].join('');

    document.body.insertBefore(shell, document.body.firstChild);

    const elements = {
      home: shell.querySelector('[data-study-home]'),
      subject: shell.querySelector('[data-study-subject]'),
      position: shell.querySelector('[data-study-position]'),
      currentTitle: shell.querySelector('[data-study-current-title]'),
      mobileTitle: shell.querySelector('[data-study-mobile-title]'),
      mobilePosition: shell.querySelector('[data-study-mobile-position]'),
      prevButtons: Array.from(shell.querySelectorAll('[data-study-action="prev"]')),
      nextButtons: Array.from(shell.querySelectorAll('[data-study-action="next"]')),
      tocButton: shell.querySelector('[data-study-action="toc"]'),
      masterButton: shell.querySelector('[data-study-action="master"]'),
      masterLabel: shell.querySelector('[data-study-master-label]'),
      modeButtons: Array.from(shell.querySelectorAll('[data-study-mode-button]')),
      themeButton: shell.querySelector('[data-study-action="theme"]'),
      themeIcon: shell.querySelector('[data-study-theme-icon]'),
      themeLabel: shell.querySelector('[data-study-theme-label]'),
      progress: shell.querySelector('.study-read-progress'),
      progressValue: shell.querySelector('.study-read-progress__value'),
      tocLayer: shell.querySelector('[data-study-toc-layer]'),
      tocPanel: shell.querySelector('#study-toc-panel'),
      tocList: shell.querySelector('[data-study-toc-list]'),
      tocSubtitle: shell.querySelector('[data-study-toc-subtitle]'),
      masteryCopy: shell.querySelector('[data-study-mastery-copy]'),
      masteryValue: shell.querySelector('.study-mastery-summary__value'),
      closeTocButton: shell.querySelector('.study-toc__close'),
      toast: shell.querySelector('[data-study-toast]')
    };

    elements.home.setAttribute('href', homeHref);
    elements.home.setAttribute('aria-label', '返回复习中心');
    elements.subject.textContent = subject;
    elements.tocSubtitle.textContent = subject + ' · 共 ' + total + ' 节';

    const tocButtons = titles.map(function (title, index) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      const number = document.createElement('span');
      const label = document.createElement('span');
      const check = document.createElement('span');

      button.type = 'button';
      button.className = 'study-toc__item';
      button.setAttribute('data-study-toc-index', String(index));
      button.setAttribute('aria-current', 'false');
      number.className = 'study-toc__number';
      number.textContent = String(index + 1).padStart(2, '0');
      label.className = 'study-toc__title';
      label.textContent = title;
      check.className = 'study-toc__check';
      check.setAttribute('aria-hidden', 'true');
      check.innerHTML = icons.check;

      button.appendChild(number);
      button.appendChild(label);
      button.appendChild(check);
      item.appendChild(button);
      elements.tocList.appendChild(item);
      return button;
    });

    function clampIndex(index) {
      return Math.max(0, Math.min(total - 1, Number(index) || 0));
    }

    function parseHashIndex() {
      const match = /^#\/(\d+)/.exec(window.location.hash || '');
      if (!match) return -1;
      return clampIndex(parseInt(match[1], 10) - 1);
    }

    function savePreferences() {
      const nextPreferences = { mode: mode };
      if (themeIsExplicit) nextPreferences.theme = theme;
      writeJSON(PREFS_KEY, nextPreferences);
    }

    function saveDeckState() {
      writeJSON(DECK_KEY, {
        lastIndex: currentIndex,
        mastered: Array.from(mastered).sort(function (a, b) { return a - b; }),
        updatedAt: Date.now()
      });
    }

    function showToast(message) {
      window.clearTimeout(toastTimer);
      elements.toast.textContent = message;
      elements.toast.classList.add('is-visible');
      toastTimer = window.setTimeout(function () {
        elements.toast.classList.remove('is-visible');
      }, 2200);
    }

    function updateMasteryUI() {
      const currentMastered = mastered.has(currentIndex);
      elements.masterButton.setAttribute('aria-pressed', String(currentMastered));
      elements.masterButton.setAttribute(
        'aria-label',
        currentMastered ? '将当前章节标记为未掌握' : '标记当前章节为已掌握'
      );
      elements.masterLabel.textContent = currentMastered ? '已掌握' : '标为掌握';

      tocButtons.forEach(function (button, index) {
        const isMastered = mastered.has(index);
        button.classList.toggle('is-mastered', isMastered);
        button.setAttribute(
          'aria-label',
          '第 ' + (index + 1) + ' 节：' + titles[index] + (isMastered ? '，已掌握' : '，未掌握')
        );
        slides[index].setAttribute('data-study-mastered', isMastered ? 'true' : 'false');
      });

      const masteryPercent = total ? (mastered.size / total) * 100 : 0;
      elements.masteryCopy.textContent = mastered.size + ' / ' + total;
      elements.masteryValue.style.width = masteryPercent.toFixed(2) + '%';
    }

    function updateProgress(explicitValue) {
      let progressValue;

      if (typeof explicitValue === 'number') {
        progressValue = explicitValue;
      } else if (mode === 'deck') {
        progressValue = (currentIndex + 1) / total;
      } else {
        const deckTop = deck.getBoundingClientRect().top + window.scrollY;
        const scrollableDistance = Math.max(1, deck.offsetHeight - window.innerHeight);
        progressValue = (window.scrollY - deckTop) / scrollableDistance;
      }

      progressValue = Math.max(0, Math.min(1, progressValue));
      const percent = Math.round(progressValue * 100);
      elements.progressValue.style.width = (progressValue * 100).toFixed(2) + '%';
      elements.progress.setAttribute('aria-valuenow', String(percent));
      elements.progress.setAttribute(
        'aria-valuetext',
        '已阅读 ' + percent + '%，第 ' + (currentIndex + 1) + ' 节，共 ' + total + ' 节'
      );
    }

    function updateCurrent(index, shouldSave) {
      const nextIndex = clampIndex(index);
      currentIndex = nextIndex;

      elements.position.textContent = '第 ' + (nextIndex + 1) + ' / ' + total + ' 节';
      elements.currentTitle.textContent = titles[nextIndex];
      elements.mobileTitle.textContent = titles[nextIndex];
      elements.mobilePosition.textContent = String(nextIndex + 1).padStart(2, '0') + ' / ' + String(total).padStart(2, '0');

      elements.prevButtons.forEach(function (button) {
        button.disabled = nextIndex === 0;
      });
      elements.nextButtons.forEach(function (button) {
        button.disabled = nextIndex === total - 1;
      });

      tocButtons.forEach(function (button, buttonIndex) {
        button.setAttribute('aria-current', buttonIndex === nextIndex ? 'true' : 'false');
      });

      updateMasteryUI();
      updateProgress();
      if (shouldSave !== false) saveDeckState();
    }

    function requestRuntimeNavigation(index) {
      const targetIndex = clampIndex(index);
      runtimeDispatching = true;
      window.dispatchEvent(new CustomEvent('html-ppt:navigate', {
        detail: { index: targetIndex }
      }));
      runtimeDispatching = false;

      // Graceful fallback if study-ui.js is used with an older runtime.js.
      if (!slides[targetIndex].classList.contains('is-active')) {
        slides.forEach(function (slide, slideIndex) {
          slide.classList.toggle('is-active', slideIndex === targetIndex);
          slide.classList.toggle('is-prev', slideIndex < targetIndex);
        });
        const targetHash = '#/' + (targetIndex + 1);
        if (window.location.hash !== targetHash) {
          window.history.replaceState(null, '', targetHash);
        }
      }
    }

    function scrollToSlide(index, behavior) {
      if (mode !== 'reader') return;
      const target = slides[clampIndex(index)];
      const resolvedBehavior = reduceMotion ? 'auto' : (behavior || 'smooth');
      suppressScrollTrackingUntil = Date.now() + (resolvedBehavior === 'smooth' ? 760 : 140);

      if (index === 0) {
        window.scrollTo({ top: 0, behavior: resolvedBehavior });
      } else {
        target.scrollIntoView({ behavior: resolvedBehavior, block: 'start' });
      }
    }

    function goTo(index, options) {
      const nextIndex = clampIndex(index);
      const distance = Math.abs(nextIndex - currentIndex);
      const behavior = options && options.behavior
        ? options.behavior
        : (distance <= 1 ? 'smooth' : 'auto');

      updateCurrent(nextIndex);
      requestRuntimeNavigation(nextIndex);

      if (mode === 'reader') {
        scrollToSlide(nextIndex, behavior);
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    }

    function toggleMastered() {
      if (mastered.has(currentIndex)) {
        mastered.delete(currentIndex);
        showToast('已移出掌握清单 · ' + titles[currentIndex]);
      } else {
        mastered.add(currentIndex);
        showToast('已掌握 · ' + titles[currentIndex]);
      }
      updateMasteryUI();
      saveDeckState();
    }

    function updateModeControls() {
      elements.modeButtons.forEach(function (button) {
        const buttonMode = button.getAttribute('data-study-mode-button');
        button.setAttribute('aria-pressed', String(buttonMode === mode));
      });
    }

    function setMode(nextMode, options) {
      const resolvedMode = nextMode === 'deck' ? 'deck' : 'reader';
      const changed = resolvedMode !== mode;
      mode = resolvedMode;
      root.setAttribute('data-study-mode', mode);
      updateModeControls();
      savePreferences();

      requestRuntimeNavigation(currentIndex);

      if (mode === 'deck') {
        window.scrollTo({ top: 0, behavior: 'auto' });
        updateProgress((currentIndex + 1) / total);
      } else {
        window.requestAnimationFrame(function () {
          window.requestAnimationFrame(function () {
            scrollToSlide(currentIndex, 'auto');
            updateProgress();
          });
        });
      }

      if (changed && !(options && options.silent)) {
        showToast(mode === 'reader' ? '已切换为连续阅读' : '已切换为卡片演示');
      }
    }

    function updateThemeControl() {
      const dark = theme === 'dark';
      elements.themeIcon.innerHTML = dark ? icons.sun : icons.moon;
      elements.themeLabel.textContent = dark ? '浅色外观' : '深色外观';
      elements.themeButton.setAttribute('aria-label', dark ? '切换为浅色外观' : '切换为深色外观');
    }

    function setTheme(nextTheme, options) {
      theme = nextTheme === 'dark' ? 'dark' : 'light';
      if (options && options.explicit === false) {
        themeIsExplicit = false;
      } else if (!options || options.explicit === true) {
        themeIsExplicit = true;
      }
      root.setAttribute('data-study-theme', theme);
      updateThemeControl();
      if (!(options && options.persist === false)) savePreferences();
      if (!(options && options.silent)) {
        showToast(theme === 'dark' ? '已开启深色外观' : '已开启浅色外观');
      }
    }

    function getFocusableElements() {
      return Array.from(elements.tocPanel.querySelectorAll(
        'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
      )).filter(function (element) {
        return element.getClientRects().length > 0;
      });
    }

    function openToc() {
      if (tocOpen) return;
      tocOpen = true;
      lastFocusedElement = document.activeElement;
      elements.tocLayer.classList.add('is-open');
      elements.tocLayer.setAttribute('aria-hidden', 'false');
      elements.tocButton.setAttribute('aria-expanded', 'true');
      elements.tocButton.setAttribute('aria-label', '关闭目录');
      root.setAttribute('data-study-toc-open', 'true');

      window.requestAnimationFrame(function () {
        elements.closeTocButton.focus();
        const currentButton = tocButtons[currentIndex];
        if (currentButton) currentButton.scrollIntoView({ block: 'center', behavior: 'auto' });
      });
    }

    function closeToc(restoreFocus) {
      if (!tocOpen) return;
      tocOpen = false;
      elements.tocLayer.classList.remove('is-open');
      elements.tocLayer.setAttribute('aria-hidden', 'true');
      elements.tocButton.setAttribute('aria-expanded', 'false');
      elements.tocButton.setAttribute('aria-label', '打开目录');
      root.removeAttribute('data-study-toc-open');

      if (restoreFocus !== false) {
        const focusTarget = lastFocusedElement && document.contains(lastFocusedElement)
          ? lastFocusedElement
          : elements.tocButton;
        focusTarget.focus();
      }
    }

    function identifyVisibleSlide() {
      if (mode !== 'reader' || Date.now() < suppressScrollTrackingUntil) return;

      const appbar = shell.querySelector('.study-appbar');
      const anchor = (appbar ? appbar.getBoundingClientRect().bottom : 0) + 28;
      let nextIndex = currentIndex;
      let closestDistance = Number.POSITIVE_INFINITY;

      slides.forEach(function (slide, index) {
        const rect = slide.getBoundingClientRect();
        if (rect.top <= anchor && rect.bottom > anchor) {
          nextIndex = index;
          closestDistance = -1;
          return;
        }
        if (closestDistance >= 0) {
          const distance = Math.abs(rect.top - anchor);
          if (distance < closestDistance) {
            closestDistance = distance;
            nextIndex = index;
          }
        }
      });

      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        nextIndex = total - 1;
      }

      if (nextIndex !== currentIndex) {
        updateCurrent(nextIndex);
        requestRuntimeNavigation(nextIndex);
      }
    }

    function handleScroll() {
      if (scrollFrame) return;
      scrollFrame = window.requestAnimationFrame(function () {
        scrollFrame = 0;
        if (mode === 'reader') {
          identifyVisibleSlide();
          updateProgress();
        }
      });
    }

    elements.prevButtons.forEach(function (button) {
      button.addEventListener('click', function () { goTo(currentIndex - 1); });
    });
    elements.nextButtons.forEach(function (button) {
      button.addEventListener('click', function () { goTo(currentIndex + 1); });
    });
    elements.tocButton.addEventListener('click', function () {
      if (tocOpen) closeToc(); else openToc();
    });
    elements.masterButton.addEventListener('click', toggleMastered);
    elements.modeButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        setMode(button.getAttribute('data-study-mode-button'));
      });
    });
    elements.themeButton.addEventListener('click', function () {
      setTheme(theme === 'dark' ? 'light' : 'dark', { explicit: true });
    });
    shell.querySelectorAll('[data-study-action="close-toc"]').forEach(function (button) {
      button.addEventListener('click', function () { closeToc(); });
    });
    tocButtons.forEach(function (button, index) {
      button.addEventListener('click', function () {
        closeToc();
        goTo(index);
      });
    });

    document.addEventListener('keydown', function (event) {
      if (!tocOpen) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeToc();
        return;
      }

      if (event.key !== 'Tab') return;
      const focusable = getFocusableElements();
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }, true);

    window.addEventListener('html-ppt:slidechange', function (event) {
      if (!event.detail || !Number.isFinite(Number(event.detail.index))) return;
      const index = clampIndex(Number(event.detail.index));
      updateCurrent(index);

      // Hash navigation, overview clicks, and presenter sync can all originate
      // outside this UI. In reading mode, reveal their target section.
      if (mode === 'reader' && !runtimeDispatching) {
        scrollToSlide(index, 'auto');
      }
    });

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });
    window.addEventListener('beforeunload', saveDeckState);

    // Some browsers expose scrollend; it lets manual scrolling take over
    // immediately after a smooth chapter jump.
    if ('onscrollend' in window) {
      window.addEventListener('scrollend', function () {
        suppressScrollTrackingUntil = 0;
        handleScroll();
      }, { passive: true });
    }

    window.addEventListener('storage', function (event) {
      if (event.key === PREFS_KEY && event.newValue) {
        const incomingPreferences = readJSON(PREFS_KEY, {});
        if (incomingPreferences.theme === 'light' || incomingPreferences.theme === 'dark') {
          setTheme(incomingPreferences.theme, { silent: true, explicit: true, persist: false });
        } else {
          setTheme(systemThemeQuery && systemThemeQuery.matches ? 'dark' : 'light', {
            silent: true,
            explicit: false,
            persist: false
          });
        }
      }
      if (event.key === DECK_KEY && event.newValue) {
        const incomingDeck = readJSON(DECK_KEY, {});
        if (Array.isArray(incomingDeck.mastered)) {
          mastered.clear();
          incomingDeck.mastered.forEach(function (index) {
            if (Number.isInteger(index) && index >= 0 && index < total) mastered.add(index);
          });
          updateMasteryUI();
        }
      }
    });

    const hashIndex = parseHashIndex();
    const storedIndex = Number.isInteger(savedDeck.lastIndex) ? clampIndex(savedDeck.lastIndex) : 0;
    const initialIndex = hashIndex >= 0 ? hashIndex : storedIndex;
    const restoredFromStorage = hashIndex < 0 && storedIndex > 0;

    if (systemThemeQuery) {
      const handleSystemThemeChange = function (event) {
        if (!themeIsExplicit) {
          setTheme(event.matches ? 'dark' : 'light', {
            silent: true,
            explicit: false,
            persist: false
          });
        }
      };
      if (systemThemeQuery.addEventListener) {
        systemThemeQuery.addEventListener('change', handleSystemThemeChange);
      } else if (systemThemeQuery.addListener) {
        systemThemeQuery.addListener(handleSystemThemeChange);
      }
    }

    setTheme(theme, { silent: true, explicit: themeIsExplicit, persist: false });
    updateModeControls();
    updateCurrent(initialIndex, false);
    updateMasteryUI();
    setMode(mode, { silent: true });
    saveDeckState();

    if (restoredFromStorage) {
      window.setTimeout(function () {
        showToast('已回到上次阅读 · ' + titles[initialIndex]);
      }, 420);
    }
  });
})();
