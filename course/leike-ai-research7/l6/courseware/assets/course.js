/* 第六讲授课版引擎 */
(function () {
  const deck = document.getElementById('deck');
  const stage = document.getElementById('stage');
  const modal = document.getElementById('modal');
  const modalPanel = modal.querySelector('.panel');
  let current = 0, step = 0, modalOpen = false, lastClick = 0;
  const STORE_KEY = 'leike6-courseware-v1-state';
  const LOGO = 'assets/img/leike-logo.png';

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function titleCls(t) { const n = (t || '').length; return n > 28 ? 'xlong' : n > 21 ? 'long' : ''; }
  function logo() { return `<div class="corner-logo"><img src="${LOGO}" alt="雷课"></div>`; }

  function renderCover(s) {
    return `<section class="slide" id="slide-${s.id}" data-id="${s.id}">
      <div class="cover-bg">${s.coverBg || ''}</div>
      <div class="cover-series">${s.meta.series || ''}</div>
      <div class="cover-band">
        <div class="cover-no">${s.meta.lessonNo || ''}</div>
        <div class="cover-title">${s.coverTitle || s.title}</div>
        <div class="cover-lecturer">讲师　${s.meta.lecturer || ''}</div>
      </div>
      <div class="cover-logo"><img src="${LOGO}" alt="雷课教育"></div>
    </section>`;
  }

  function renderChapter(s) {
    const pts = s.chapterPoints || [];
    return `<section class="slide" id="slide-${s.id}" data-id="${s.id}">
      <div class="section-left"><div class="section-no">${s.meta.num || ''}</div></div>
      <div class="section-body">
        <div class="section-kicker">CHAPTER ${s.meta.num || ''}</div>
        <div class="section-title">${s.meta.title || ''}</div>
        <div class="section-sub">${s.meta.en || ''}　${s.meta.human || ''}</div>
        <ul class="section-points">${pts.map(p => `<li>${p}</li>`).join('')}</ul>
      </div>
      ${logo()}
    </section>`;
  }

  function renderQuote(s) {
    const qs = s.quoteLines || [];
    return `<section class="slide" id="slide-${s.id}" data-id="${s.id}">
      <div class="slide-head"><h1 class="${titleCls(s.title)}">${s.title}</h1></div>
      <div class="slide-body quote-body">
        ${s.subtitle ? `<div class="subtitle">${s.subtitle}</div>` : ''}
        <div class="quote-lines">${qs.map((t, i) => `<div class="quote-line"><div class="qn">0${i + 1}</div><div class="qt">${t}</div></div>`).join('')}</div>
      </div>
      ${logo()}
    </section>`;
  }

  function renderDefault(s) {
    const figClass = s.figuresHTML.length > 1 ? 'two' : 'one';
    const lead = s.layout === 'lead' && s.id === 'p02-question';
    let body = '';
    if (lead) {
      body += `<div class="lead-line"></div><div class="lead-q">${s.subtitle || ''}</div>`;
      body += `<div class="block">${s.bodyHTML}</div>`;
    } else {
      if (s.subtitle) body += `<div class="subtitle">${s.subtitle}</div>`;
      body += s.bodyHTML;
    }
    if (s.figuresHTML.length) {
      body += `<div class="figures ${figClass}">${s.figuresHTML.join('')}</div>`;
    }
    if (s.note) body += `<div class="page-note">${s.note}</div>`;
    return `<section class="slide s-${s.id}" id="slide-${s.id}" data-id="${s.id}">
      <div class="slide-head"><h1 class="${titleCls(s.title)}">${s.title}</h1></div>
      <div class="slide-body">${body}${s.hasApp ? '<div id="threshold-app-mount"></div>' : ''}</div>
      ${logo()}
    </section>`;
  }

  function renderAppendix(s) {
    return `<section class="slide appendix" id="appendix-${s.id}" data-id="A-${s.id}">
      <div class="slide-head"><h1 class="long">补充｜${s.modal.title}</h1></div>
      <div class="slide-body"><div class="appendix-body">${s.modal.bodyHTML}</div></div>
      ${logo()}
    </section>`;
  }

  function renderSlide(s) {
    if (s.layout === 'cover') return renderCover(s);
    if (s.layout === 'chapter') return renderChapter(s);
    if (s.layout === 'quote') return renderQuote(s);
    return renderDefault(s);
  }

  deck.innerHTML = SLIDES.map(renderSlide).join('');
  const slideEls = Array.from(deck.querySelectorAll('.slide'));

  // 阈值互动
  function initThreshold() {
    const mount = document.getElementById('threshold-app-mount');
    if (!mount) return;
    const items = [[0.42,0],[0.48,1],[0.51,1],[0.55,0],[0.58,1],[0.61,1],[0.63,1],[0.66,0],[0.68,1],[0.71,1],[0.73,0],[0.76,1],[0.78,1],[0.81,1],[0.84,1],[0.86,0],[0.88,1],[0.91,1],[0.94,1],[0.96,1]];
    mount.innerHTML = `<div class="threshold-app" data-interactive="1">
      <div class="ta-head">拖动阈值，看三档数量与放行错误</div>
      <div class="ta-slider"><input type="range" min="0.50" max="0.95" step="0.01" value="0.70" id="ta-range"><div class="ta-val" id="ta-val">0.70</div></div>
      <div class="ta-bar" id="ta-bar"></div>
      <div class="ta-stats">
        <div class="ta-stat"><b id="ta-pass">0</b><span>直接通过</span></div>
        <div class="ta-stat"><b id="ta-review">0</b><span>转复核</span></div>
        <div class="ta-stat"><b id="ta-reject">0</b><span>拒答</span></div>
        <div class="ta-stat"><b id="ta-err">0</b><span>放行错误</span></div>
      </div></div>`;
    const range = mount.querySelector('#ta-range');
    function update() {
      const t = parseFloat(range.value);
      let pass = 0, review = 0, reject = 0, err = 0;
      items.forEach(it => {
        if (it[0] >= t) { pass++; if (!it[1]) err++; }
        else if (it[0] >= 0.5) review++;
        else reject++;
      });
      mount.querySelector('#ta-val').textContent = t.toFixed(2);
      mount.querySelector('#ta-pass').textContent = pass;
      mount.querySelector('#ta-review').textContent = review;
      mount.querySelector('#ta-reject').textContent = reject;
      mount.querySelector('#ta-err').textContent = err;
      const total = items.length;
      mount.querySelector('#ta-bar').innerHTML = `
        <div class="ta-seg" style="width:${pass/total*100}%;background:#009E73">通过 ${pass}</div>
        <div class="ta-seg" style="width:${review/total*100}%;background:#E69F00">复核 ${review}</div>
        <div class="ta-seg" style="width:${reject/total*100}%;background:#D55E00">拒答 ${reject}</div>`;
    }
    range.addEventListener('input', update);
    range.addEventListener('click', e => e.stopPropagation());
    update();
  }
  initThreshold();

  function stepsOf(el) { return el.querySelectorAll('[data-step]').length; }
  function applyStep() {
    const el = slideEls[current]; if (!el) return;
    el.querySelectorAll('[data-step]').forEach(n => {
      const v = parseInt(n.dataset.step, 10);
      n.classList.toggle('step-on', v <= step + 1);
    });
  }
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify({ i: current, s: step })); } catch (e) {} }
  function restore() {
    let st = null;
    try { st = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) {}
    if (st && Number.isInteger(st.i) && st.i >= 0 && st.i < slideEls.length) show(st.i, st.s || 0, false);
    else show(0, 0, false);
  }
  function show(i, s, persist) {
    i = Math.max(0, Math.min(slideEls.length - 1, i || 0));
    const old = slideEls[current]; if (old) old.classList.remove('active');
    current = i;
    const el = slideEls[current]; el.classList.add('active');
    const max = stepsOf(el);
    step = (s === 'full') ? Math.max(0, max - 1) : Math.max(0, Math.min(max - 1, s || 0));
    applyStep();
    if (persist !== false) save();
    if (modalOpen) closeModal();
  }
  function next() {
    if (modalOpen) return;
    const max = stepsOf(slideEls[current]);
    if (step < max - 1) { step++; applyStep(); save(); }
    else if (current < slideEls.length - 1) show(current + 1, 0);
  }
  function prev() {
    if (modalOpen) return;
    if (step > 0) { step--; applyStep(); save(); }
    else if (current > 0) show(current - 1, 'full');
  }
  function openModal(title, html) {
    modalPanel.innerHTML = `<button class="close" type="button" aria-label="关闭">×</button><h2>${title}</h2>${html}`;
    modal.classList.add('open'); modalOpen = true; modalPanel.scrollTop = 0;
  }
  function closeModal() { modal.classList.remove('open'); modalOpen = false; }

  deck.addEventListener('click', function (e) {
    if (e.target.closest('.detail,[data-interactive]')) {
      e.stopPropagation();
      const s = SLIDES[current];
      if (s && s.modal) openModal(s.modal.title, s.modal.bodyHTML);
      return;
    }
  });
  modal.addEventListener('click', function (e) {
    if (e.target === modal) closeModal();
    if (e.target.closest('.close')) closeModal();
  });
  stage.addEventListener('click', function (e) {
    if (e.target.closest('[data-interactive],a,button,input,select,textarea,.detail')) return;
    if (window.getSelection && String(window.getSelection()).length > 0) return;
    const now = Date.now(); if (now - lastClick < 300) return; lastClick = now;
    next();
  });
  stage.addEventListener('dblclick', e => e.preventDefault());
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (modalOpen) { e.preventDefault(); closeModal(); } return; }
    if (modalOpen) return;
    if (e.repeat) return;
    const k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'Spacebar') { e.preventDefault(); next(); }
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') { e.preventDefault(); prev(); }
    else if (k === 'Home') { e.preventDefault(); show(0, 0); }
    else if (k === 'End') { e.preventDefault(); show(slideEls.length - 1, 'full'); }
    else if (k === 'f' || k === 'F') {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
      else document.exitFullscreen && document.exitFullscreen();
    }
  });
  function fit() {
    const s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    stage.style.transform = `scale(${s})`;
  }
  window.addEventListener('resize', fit); fit();

  window.__showSlide = i => show(i, 'full', true);
  window.__slideCount = slideEls.length;
  window.__ready = false;

  const params = new URLSearchParams(location.search);
  if (params.get('print') === '1') {
    document.body.classList.add('print-mode');
    const root = document.getElementById('print-root');
    let html = '';
    SLIDES.forEach(s => {
      const ps = s.printFiguresHTML ? { ...s, figuresHTML: s.printFiguresHTML, hasApp: false } : s;
      html += `<div class="print-page"><div class="print-canvas">${renderSlide(ps).replace('class="slide', 'class="slide active').replace('slide active s-', 'slide active s-')}</div></div>`;
    });
    root.innerHTML = html;
    const imgs = Array.from(root.querySelectorAll('img'));
    Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; })))
      .then(() => document.fonts ? document.fonts.ready : null)
      .then(() => { window.__ready = true; });
  } else {
    restore();
    const imgs = Array.from(document.images);
    Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; })))
      .then(() => document.fonts ? document.fonts.ready : null)
      .then(() => { window.__ready = true; });
  }
})();
