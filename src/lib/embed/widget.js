/**
 * <em-stations> — 经济说明书跨专业站互链组件（零依赖 Web Component）
 *
 * 属性：
 *   current  当前专业站 slug（如 macroedge；省略时按域名自动识别）
 *   mode     bar（默认，顶栏/页脚精简条） | grid（卡片矩阵）
 *   lang     zh（默认） | en
 *   theme    auto（默认，跟随宿主 html[data-theme]） | light | dark
 *   target   链接打开方式，默认 _blank（跨站跳转保留当前仪表盘）
 *   src      远端 stations.json 地址，默认 https://soulcreator.cn/embed/stations.json
 *   donate   是否显示捐赠入口，默认 on（支付宝扫码）；传 off 可单独关闭
 *
 * 样式覆盖：宿主 CSS 变量 --em-accent / --em-bg / --em-card-bg / --em-border / --em-text / --em-muted 可穿透 Shadow DOM 生效。
 */
(function () {
  if (typeof customElements === 'undefined' || customElements.get('em-stations')) return;

  var FALLBACK = __EM_STATIONS_FALLBACK__;
  var DEFAULT_SRC = 'https://soulcreator.cn/embed/stations.json';
  var fetchPromise = null;

  function fetchRemote(src) {
    if (!fetchPromise) {
      fetchPromise = fetch(src, { mode: 'cors', credentials: 'omit' })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)); })
        .then(function (d) {
          if (!d || !Array.isArray(d.stations) || !d.brand) throw new Error('Invalid payload');
          return d;
        })
        .catch(function (err) {
          fetchPromise = null; // 失败不缓存，下次挂载允许重试
          throw err;
        });
    }
    return fetchPromise;
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function withUtm(href, source) {
    if (!href) return '';
    try {
      var u = new URL(href, 'https://soulcreator.cn');
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return href;
      u.searchParams.set('utm_source', source || 'main');
      u.searchParams.set('utm_medium', 'crosslink');
      return u.toString();
    } catch (e) {
      return href;
    }
  }

  function isDarkMode(el) {
    var attr = el.getAttribute('theme') || 'auto';
    if (attr === 'dark') return true;
    if (attr === 'light') return false;
    var dt = document.documentElement && document.documentElement.getAttribute('data-theme');
    if (dt === 'dark') return true;
    if (dt === 'light') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  /* ── 捐赠入口：所有接入 <em-stations> 的专业站共用同一个入口与弹窗 ── */
  var DONATE_QR_SRC = 'https://soulcreator.cn/donate/alipay.jpg';
  var DONATE_TEXT = {
    zh: {
      btn: '支持项目',
      title: '支持项目',
      sub: '如果这些工具帮到了你，欢迎请我喝杯咖啡 ☕',
      card: '支付宝',
      qrAlt: '支付宝收款二维码',
      hint: '打开支付宝，扫一扫上方二维码',
      qrFail: '二维码加载失败，请稍后重试',
      foot: '资金将用于数据 API 调用、服务器与个人维护时间。',
      close: '关闭',
    },
    en: {
      btn: 'Support this project',
      title: 'Support this project',
      sub: 'If these tools help you, feel free to buy me a coffee ☕',
      card: 'Alipay',
      qrAlt: 'Alipay payment QR code',
      hint: 'Open Alipay and scan the QR code above',
      qrFail: 'Failed to load the QR code, please try again later',
      foot: 'Funds go to data API calls, servers and maintenance time.',
      close: 'Close',
    },
  };
  var DONATE_STYLES = `
    .emd-overlay {
      position: fixed;
      inset: 0;
      z-index: 10000;
      display: flex;
      align-items: flex-start;
      justify-content: center;
      padding: 24px 16px;
      overflow-y: auto;
      background: rgba(0, 0, 0, 0.6);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      line-height: 1.5;
    }
    .emd-panel {
      width: 100%;
      max-width: 380px;
      align-self: center;
      padding: 20px;
      border: 1px solid #e3ded2;
      border-radius: 10px;
      background: #fffdf9;
      color: #1d2924;
      box-shadow: 0 16px 48px rgba(0, 0, 0, 0.45);
    }
    .emd-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 14px;
      border-bottom: 1px solid #e9e4d8;
    }
    .emd-title {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      letter-spacing: 0.02em;
    }
    .emd-sub {
      margin: 4px 0 0;
      font-size: 12px;
      color: #6b665b;
    }
    .emd-close {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      padding: 0;
      border: 1px solid #e3ded2;
      border-radius: 5px;
      background: transparent;
      color: #8a8478;
      cursor: pointer;
    }
    .emd-close:hover {
      background: #f4f0e6;
      color: #1d2924;
    }
    .emd-body {
      display: flex;
      justify-content: center;
      margin-top: 16px;
    }
    .emd-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      width: 100%;
      padding: 16px;
      border: 1px solid #e9e4d8;
      border-radius: 8px;
      background: #f7f4ee;
    }
    .emd-card-title {
      margin-bottom: 12px;
      font-size: 13px;
      font-weight: 600;
    }
    .emd-qr-wrap {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 180px;
      height: 180px;
      padding: 8px;
      border-radius: 6px;
      background: #fff;
    }
    .emd-qr {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
    .emd-qr-fallback {
      padding: 8px;
      font-size: 11px;
      line-height: 1.5;
      color: #8a8478;
      text-align: center;
    }
    .emd-hint {
      margin-top: 10px;
      font-size: 11px;
      color: #8a8478;
    }
    .emd-foot {
      margin: 16px 0 0;
      padding-top: 12px;
      border-top: 1px solid #e9e4d8;
      font-size: 10px;
      letter-spacing: 0.02em;
      color: #8a8478;
      text-align: center;
    }
  `;

  var donateOverlay = null;
  var donatePrevOverflow = '';
  var donateLastFocus = null;

  function ensureDonateStyle() {
    if (document.getElementById('em-donate-style')) return;
    var st = document.createElement('style');
    st.id = 'em-donate-style';
    st.textContent = DONATE_STYLES;
    document.head.appendChild(st);
  }

  function closeDonate() {
    if (!donateOverlay) return;
    document.removeEventListener('keydown', onDonateKeydown);
    donateOverlay.parentNode && donateOverlay.parentNode.removeChild(donateOverlay);
    donateOverlay = null;
    document.body.style.overflow = donatePrevOverflow;
    if (donateLastFocus && typeof donateLastFocus.focus === 'function') {
      try { donateLastFocus.focus(); } catch (e) { /* ignore */ }
    }
    donateLastFocus = null;
  }

  function onDonateKeydown(e) {
    if (e.key === 'Escape') closeDonate();
  }

  function openDonate(lang) {
    if (typeof document === 'undefined') return;
    if (donateOverlay) return;
    var t = DONATE_TEXT[lang] || DONATE_TEXT.zh;
    ensureDonateStyle();

    var overlay = document.createElement('div');
    overlay.className = 'emd-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'emd-title');
    overlay.innerHTML =
      '<div class="emd-panel">' +
        '<div class="emd-head">' +
          '<div>' +
            '<h2 class="emd-title" id="emd-title">' + esc(t.title) + '</h2>' +
            '<p class="emd-sub">' + esc(t.sub) + '</p>' +
          '</div>' +
          '<button class="emd-close" type="button" aria-label="' + esc(t.close) + '">' +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
              '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>' +
            '</svg>' +
          '</button>' +
        '</div>' +
        '<div class="emd-body">' +
          '<section class="emd-card">' +
            '<div class="emd-card-title">' + esc(t.card) + '</div>' +
            '<div class="emd-qr-wrap"><img class="emd-qr" src="' + esc(DONATE_QR_SRC) + '" alt="' + esc(t.qrAlt) + '" loading="lazy" decoding="async"></div>' +
            '<div class="emd-hint">' + esc(t.hint) + '</div>' +
          '</section>' +
        '</div>' +
        '<p class="emd-foot">' + esc(t.foot) + '</p>' +
      '</div>';

    var img = overlay.querySelector('.emd-qr');
    if (img) {
      img.addEventListener('error', function () {
        var wrap = overlay.querySelector('.emd-qr-wrap');
        if (wrap) wrap.innerHTML = '<div class="emd-qr-fallback">' + esc(t.qrFail) + '</div>';
      });
    }

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) closeDonate();
    });
    var closeBtn = overlay.querySelector('.emd-close');
    if (closeBtn) closeBtn.addEventListener('click', closeDonate);

    donateLastFocus = document.activeElement;
    donatePrevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onDonateKeydown);
    document.body.appendChild(overlay);
    donateOverlay = overlay;
    if (closeBtn) closeBtn.focus();
  }

  function donateButtonHtml(lang, cls) {
    var t = DONATE_TEXT[lang] || DONATE_TEXT.zh;
    return (
      '<button class="em-donate' + (cls ? ' ' + cls : '') + '" type="button" data-em-donate title="' + esc(t.btn) + '" aria-label="' + esc(t.btn) + '">' +
        '<svg class="em-donate-icon" width="14" height="14" viewBox="0 0 24 24" fill="url(#emDonateGrad)" stroke="url(#emDonateGrad)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<defs><linearGradient id="emDonateGrad" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0%" stop-color="#ff6b9a"/><stop offset="55%" stop-color="#ff8a5b"/><stop offset="100%" stop-color="#ffb84d"/>' +
          '</linearGradient></defs>' +
          '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>' +
        '</svg>' +
      '</button>'
    );
  }

  var STYLES = `
    :host {
      display: block;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      font-size: 13px;
      line-height: 1.5;
      color: var(--text);
      contain: layout style;
    }
    *, *::before, *::after { box-sizing: border-box; }
    ul, li { margin: 0; padding: 0; list-style: none; }
    p { margin: 0; }
    a { text-decoration: none; color: inherit; }
    a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px; }

    .em-root {
      --bg: var(--em-bg, rgba(14, 77, 60, 0.045));
      --card-bg: var(--em-card-bg, rgba(255, 255, 255, 0.6));
      --border: var(--em-border, rgba(14, 77, 60, 0.16));
      --text: var(--em-text, #1d2924);
      --muted: var(--em-muted, #64716b);
      --accent: var(--em-accent, #0E4D3C);
      --accent-soft: var(--em-accent-soft, rgba(14, 77, 60, 0.1));
      color: var(--text);
    }
    .em-root[data-dark="true"] {
      --bg: var(--em-bg, rgba(255, 255, 255, 0.03));
      --card-bg: var(--em-card-bg, rgba(255, 255, 255, 0.025));
      --border: var(--em-border, rgba(255, 255, 255, 0.1));
      --text: var(--em-text, #eaecef);
      --muted: var(--em-muted, #9aa4b2);
      --accent: var(--em-accent, #8fd4b8);
      --accent-soft: var(--em-accent-soft, rgba(143, 212, 184, 0.13));
    }

    /* ── bar 模式：左品牌回链 + 右专业站切换 ── */
    .bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      padding: 9px 14px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--bg);
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-weight: 700;
      font-size: 13px;
      color: var(--text);
      white-space: nowrap;
    }
    .brand:hover { color: var(--accent); }
    .seal {
      display: inline-grid;
      place-items: center;
      width: 20px;
      height: 20px;
      border-radius: 4px;
      background: var(--accent);
      color: #fff;
      font-size: 11px;
      font-weight: 700;
      line-height: 1;
    }
    .brand-arrow { font-size: 11px; color: var(--muted); margin-left: -3px; }
    .sep { width: 1px; height: 16px; background: var(--border); flex-shrink: 0; }
    .label { font-size: 12px; color: var(--muted); white-space: nowrap; }
    .items { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 10px;
      border-radius: 999px;
      border: 1px solid transparent;
      font-size: 12px;
      color: var(--muted);
      transition: background .15s ease, color .15s ease, border-color .15s ease;
      white-space: nowrap;
    }
    a.pill:hover { color: var(--accent); background: var(--accent-soft); border-color: var(--border); }
    .pill.current {
      color: var(--accent);
      background: var(--accent-soft);
      border-color: var(--border);
      font-weight: 600;
    }
    .cur-tag { font-size: 10px; font-weight: 500; opacity: .8; }
    .tag {
      font-size: 10px;
      padding: 0 5px;
      border-radius: 4px;
      background: var(--accent-soft);
      color: var(--accent);
      line-height: 16px;
    }

    /* ── 捐赠入口：bar 模式贴右，grid 模式与「全部方法」并排 ── */
    .em-donate {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      flex-shrink: 0;
      padding: 0;
      margin-left: auto;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: transparent;
      cursor: pointer;
      transition: background .15s ease, border-color .15s ease, transform .15s ease;
    }
    .em-donate:hover {
      background: var(--accent-soft);
      border-color: var(--accent);
      transform: translateY(-1px);
    }
    .em-donate-icon {
      display: block;
      animation: em-donate-pulse 2.4s ease-in-out infinite;
      filter: drop-shadow(0 1px 2px rgba(255, 107, 154, 0.35));
    }
    .em-donate:hover .em-donate-icon { animation-duration: 1.2s; }
    @keyframes em-donate-pulse {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.15); }
    }

    /* ── grid 模式：卡片矩阵 ── */
    .grid { display: flex; flex-direction: column; gap: 12px; }
    .grid-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px 16px;
    }
    .grid-title { font-size: 14px; font-weight: 700; color: var(--text); }
    .grid-tools { display: inline-flex; align-items: center; gap: 10px; }
    .grid-tools .em-donate { margin-left: 0; }
    .grid-more { font-size: 12px; color: var(--accent); }
    .grid-more:hover { text-decoration: underline; }
    .grid-list {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
      gap: 10px;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 13px 14px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--card-bg);
    }
    .card.is-current { border-color: var(--accent); }
    .card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .card-title { font-size: 14px; font-weight: 700; color: var(--text); }
    a.card-title:hover { color: var(--accent); }
    .badge {
      flex-shrink: 0;
      font-size: 11px;
      color: var(--muted);
      background: var(--accent-soft);
      padding: 1px 7px;
      border-radius: 999px;
    }
    .card-q { flex: 1; font-size: 12px; color: var(--muted); }
    .card-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-top: 7px;
      border-top: 1px solid var(--border);
      font-size: 12px;
    }
    .go { color: var(--accent); font-weight: 600; }
    .go:hover { text-decoration: underline; }
    .detail { color: var(--muted); }
    .detail:hover { color: var(--text); }
    .foot-current { color: var(--accent); font-weight: 600; font-size: 12px; }

    @media (max-width: 560px) {
      .bar { gap: 7px 10px; padding: 9px 11px; }
      .sep { display: none; }
      .label { width: 100%; font-size: 11px; }
      .grid-list { grid-template-columns: 1fr; }
    }
    @media (prefers-reduced-motion: reduce) {
      .pill { transition: none; }
      .em-donate-icon { animation: none; }
    }
  `;

  class EmStations extends HTMLElement {
    constructor() {
      super();
      this._root = null;
      this._data = FALLBACK;
      this._rawJson = JSON.stringify(FALLBACK);
      this._observer = null;
      this._onClick = null;
    }

    connectedCallback() {
      if (!this.shadowRoot) this._root = this.attachShadow({ mode: 'open' });
      else this._root = this.shadowRoot;
      var self = this;
      if (!this._onClick) {
        // 事件委托：render() 会重写 shadow 内容，所以监听挂在不销毁的 shadowRoot 上
        this._onClick = function (e) {
          var target = e.target;
          var btn = target && target.closest ? target.closest('[data-em-donate]') : null;
          if (!btn) return;
          e.preventDefault();
          openDonate(self.lang);
        };
      }
      this._root.addEventListener('click', this._onClick);
      this.render();
      this.syncTheme();
      this.loadRemote();
      if (!this._observer && typeof MutationObserver !== 'undefined') {
        this._observer = new MutationObserver(() => this.syncTheme());
        if (document.documentElement) {
          this._observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
        }
      }
    }

    disconnectedCallback() {
      if (this._observer) {
        this._observer.disconnect();
        this._observer = null;
      }
    }

    static get observedAttributes() {
      return ['mode', 'lang', 'current', 'theme', 'donate'];
    }

    attributeChangedCallback(name) {
      if (!this._root) return;
      if (name === 'theme') this.syncTheme();
      else this.render();
    }

    get lang() {
      var v = this.getAttribute('lang');
      if (v === 'zh' || v === 'en') return v;
      var path = (window.location && window.location.pathname) || '';
      if (path.indexOf('/en') === 0) return 'en';
      var docLang = (document.documentElement && document.documentElement.lang) || '';
      return docLang.toLowerCase().indexOf('en') === 0 ? 'en' : 'zh';
    }

    get currentSlug() {
      var explicit = this.getAttribute('current');
      if (explicit) return explicit;
      var host = (window.location && window.location.hostname) || '';
      if (!host) return '';
      var list = (this._data && this._data.stations) || [];
      for (var i = 0; i < list.length; i++) {
        var u = list[i].url;
        if (u) {
          try {
            if (new URL(u).hostname === host) return list[i].slug;
          } catch (e) { /* ignore */ }
        }
      }
      return '';
    }

    syncTheme() {
      if (!this._root) return;
      var box = this._root.querySelector('.em-root');
      if (box) box.setAttribute('data-dark', isDarkMode(this) ? 'true' : 'false');
    }

    loadRemote() {
      var src = this.getAttribute('src') || DEFAULT_SRC;
      var self = this;
      fetchRemote(src).then(function (data) {
        var raw = JSON.stringify(data);
        if (raw !== self._rawJson) {
          self._rawJson = raw;
          self._data = data;
          self.render();
        }
      }).catch(function () { /* 网络不可达/CORS 被拦截时保留内置快照，静默降级 */ });
    }

    render() {
      if (!this._root || !this._data) return;
      var lang = this.lang;
      var mode = this.getAttribute('mode') === 'grid' ? 'grid' : 'bar';
      var current = this.currentSlug;
      var target = this.getAttribute('target') || '_blank';
      var rel = target === '_blank' ? 'noopener' : '';
      var targetAttr = ' target="' + esc(target) + '"' + (rel ? ' rel="' + rel + '"' : '');
      var d = this._data;
      var zh = lang === 'zh';
      var self = this;
      var donateHtml = this.getAttribute('donate') === 'off' ? '' : donateButtonHtml(lang);

      function linkHref(s) {
        var raw = s.kind !== 'local' && s.url ? s.url : s.detailUrl[lang];
        return withUtm(raw, current || 'main');
      }

      var html = '<style>' + STYLES + '</style>';

      if (mode === 'bar') {
        var pills = '';
        d.stations.forEach(function (s) {
          if (s.slug === current) {
            pills += '<li><span class="pill current" aria-current="true">' + esc(s.name[lang]) +
              '<span class="cur-tag">' + (zh ? '当前' : 'Current') + '</span></span></li>';
          } else {
            var tag = s.badge && s.badge[lang] ? '<span class="tag">' + esc(s.badge[lang]) + '</span>' : '';
            pills += '<li><a class="pill" href="' + esc(linkHref(s)) + '"' + targetAttr + '>' +
              esc(s.name[lang]) + tag + '</a></li>';
          }
        });
        html +=
          '<nav class="em-root bar" data-dark="' + (isDarkMode(this) ? 'true' : 'false') + '" aria-label="' + (zh ? '专业站导航' : 'Research stations') + '">' +
            '<a class="brand" href="' + esc(withUtm(d.brand.home[lang], current || 'main')) + '"' + targetAttr + '>' +
              '<span class="seal" aria-hidden="true">' + (zh ? '经' : 'EM') + '</span>' +
              '<span>' + esc(d.brand.name[lang]) + '</span>' +
              '<span class="brand-arrow" aria-hidden="true">↗</span>' +
            '</a>' +
            '<span class="sep" aria-hidden="true"></span>' +
            '<span class="label">' + (zh ? '专业站' : 'Stations') + '</span>' +
            '<ul class="items">' + pills + '</ul>' +
            donateHtml +
          '</nav>';
      } else {
        var cards = '';
        d.stations.forEach(function (s) {
          var isCur = s.slug === current;
          var ctaHref = s.kind === 'local' ? s.detailUrl[lang] : s.url || s.detailUrl[lang];
          ctaHref = withUtm(ctaHref, current || 'main');
          var ctaText = s.kind === 'local' ? (zh ? '查看方法' : 'View method') : s.cta[lang];
          var badgeText = s.kind === 'web' ? s.access[lang] : s.badge[lang];
          var titleHtml = isCur
            ? '<span class="card-title">' + esc(s.name[lang]) + '</span>'
            : '<a class="card-title" href="' + esc(ctaHref) + '"' + targetAttr + '>' + esc(s.name[lang]) + '</a>';
          var actionHtml = isCur
            ? '<span class="foot-current">' + (zh ? '● 当前站点' : '● Current station') + '</span>'
            : '<a class="go" href="' + esc(ctaHref) + '"' + targetAttr + '>' + esc(ctaText) + ' ↗</a>';
          cards +=
            '<li class="card' + (isCur ? ' is-current' : '') + '">' +
              '<div class="card-top">' + titleHtml +
                (badgeText ? '<span class="badge">' + esc(badgeText) + '</span>' : '') +
              '</div>' +
              '<p class="card-q">' + esc(s.question[lang]) + '</p>' +
              '<div class="card-foot">' + actionHtml +
                '<a class="detail" href="' + esc(withUtm(s.detailUrl[lang], current || 'main')) + '"' + targetAttr + '>' +
                  (zh ? '详细介绍' : 'Details') +
                '</a>' +
              '</div>' +
            '</li>';
        });
        html +=
          '<div class="em-root grid" data-dark="' + (isDarkMode(this) ? 'true' : 'false') + '">' +
            '<div class="grid-head">' +
              '<span class="grid-title">' + esc(d.brand.name[lang]) + ' · ' + (zh ? '专业站矩阵' : 'Research Stations') + '</span>' +
              '<span class="grid-tools">' +
                '<a class="grid-more" href="' + esc(withUtm(d.brand.dataHub[lang], current || 'main')) + '"' + targetAttr + '>' +
                  (zh ? '全部方法与详细介绍 →' : 'Methods & guides →') +
                '</a>' +
                donateHtml +
              '</span>' +
            '</div>' +
            '<ul class="grid-list">' + cards + '</ul>' +
          '</div>';
      }

      this._root.innerHTML = html;
      this.setAttribute('data-em-ready', '1');
    }
  }

  customElements.define('em-stations', EmStations);
})();
