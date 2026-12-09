/* 第五课授课版引擎 */
(function () {
  const deck = document.getElementById('deck');
  const stage = document.getElementById('stage');
  const modal = document.getElementById('modal');
  const modalPanel = modal.querySelector('.panel');
  let current = 0;
  let step = 0;
  let modalOpen = false;
  let lastClick = 0;
  const STORE_KEY = window.COURSE_STATE_KEY || 'leike5-courseware-v1-state';

  const TIERS = {
    '电子版，文字可选中': ['Flash', '不需重 OCR，成本最低；先跑这一档，不够再升。'],
    '扫描件、拍照件': ['Basic', '需要真 OCR；先抽 3 页看识别质量，再全量。'],
    '双栏、含表格与公式': ['Standard', '需要版面分析与结构还原；表格与公式要单独抽核。'],
    '竖排繁体、多栏夹注、复杂插图': ['Advanced', '版面规则特殊，必须逐页对照原图人工抽核。']
  };

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function renderBlock(b, slide) {
    if (!b) return '';
    switch (b.type) {
      case 'h':
        return `<h2 class="bh">${b.text}</h2>`;
      case 'p':
        return `<p class="bp">${b.text}</p>`;
      case 'ul':
        return `<ul class="bu">${b.items.map((it, i) => `<li${b.stepwise ? ` data-step="${i + 1}"` : ''}>${it}</li>`).join('')}</ul>`;
      case 'ol':
        return `<ol class="bo">${b.items.map((it, i) => `<li${b.stepwise ? ` data-step="${i + 1}"` : ''}>${it}</li>`).join('')}</ol>`;
      case 'table': {
        const cols = b.widths ? `<colgroup>${b.widths.map(w => `<col style="width:${w}">`).join('')}</colgroup>` : '';
        const head = `<thead><tr>${b.headers.map(h => `<th>${h}</th>`).join('')}</tr></thead>`;
        const body = `<tbody>${b.rows.map((r, ri) => `<tr${b.stepwise ? ` data-step="${ri + 1}"` : ''}>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>`;
        return `<table class="tbl${b.dense ? ' dense' : ''}">${cols}${head}${body}</table>`;
      }
      case 'callout':
        return `<div class="callout ${b.tone || 'plain'}">${b.label ? `<span class="cal-label">${b.label}</span>` : ''}${b.text}</div>`;
      case 'cards':
        return `<div class="cards cols-${b.cols || 3}">${b.items.map((c, i) => `<div class="card"${b.stepwise ? ` data-step="${i + 1}"` : ''}><div class="cn">${c.n || String(i + 1).padStart(2, '0')}</div><div class="ct">${c.title}</div><div class="cx">${c.text}</div></div>`).join('')}</div>`;
      case 'compare':
        return `<div class="compare">
          <div class="left"><h3>${b.left.title}</h3>${b.left.text ? `<div class="ctext">${b.left.text}</div>` : ''}${b.left.items ? `<ul>${b.left.items.map(i => `<li>${i}</li>`).join('')}</ul>` : ''}</div>
          <div class="right"><h3>${b.right.title}</h3>${b.right.text ? `<div class="ctext">${b.right.text}</div>` : ''}${b.right.items ? `<ul>${b.right.items.map((i, k) => `<li${b.stepwise ? ` data-step="${k + 1}"` : ''}>${i}</li>`).join('')}</ul>` : ''}</div>
        </div>`;
      case 'kv':
        return `<div class="kv">${b.items.map(i => `<div class="kvrow"><div class="k">${i.k}</div><div class="v">${i.v}</div></div>`).join('')}</div>`;
      case 'code':
        return `<div class="code-wrap"><div class="code-cap">${b.caption || '代码 / 命令'}</div><pre class="code${b.small ? ' small' : ''}">${esc(b.text)}</pre></div>`;
      case 'figure': {
        if (b.diagram) {
          return `<div class="fig svg-fig"${b.max ? ` style="--figmax:${b.max}px"` : ''}>${window.DIAGRAMS[b.diagram] || ''}${b.caption ? `<div class="figcap">${b.caption}</div>` : ''}</div>`;
        }
        if (b.img) {
          return `<div class="fig"><img src="${b.img}" alt="${b.caption || ''}">${b.caption ? `<div class="figcap">${b.caption}</div>` : ''}</div>`;
        }
        return '';
      }
      case 'detail':
        return `<div class="detail" data-interactive="1">${b.text}<span class="arr">→</span></div>`;
      case 'primitives':
        return `<div class="primitives">${b.items.map((t, i) => `<button class="primitive" data-interactive="1" type="button"><span class="pn">P${i + 1}</span>${t}</button>`).join('')}</div>`;
      case 'tier-picker':
        return `<div class="tier-picker" data-interactive="1">
          <div class="tier-head">按文档特征选档位</div>
          <div class="tier-btns">${Object.keys(TIERS).map(t => `<button class="tier-btn" data-interactive="1" type="button" data-tier="${TIERS[t][0]}" data-reason="${TIERS[t][1]}">${t}</button>`).join('')}</div>
          <div class="tier-result">点一种文档类型，看推荐档位与理由。</div>
        </div>`;
      case 'bars':
        return `<div class="bars"><div class="bt">${b.title}</div>${b.items.map(i => `<div class="bar-row"><div class="bl">${i.label}</div><div class="bar-track"><div class="bar-fill" style="width:${i.value}%"></div></div><div class="bv">${i.value}%</div></div>`).join('')}<div class="bf">${b.foot || ''}</div></div>`;
      case 'checklist': {
        if (b.groups) {
          return `<div class="check-groups">${b.groups.map(g => `<div class="check-group"><h4>${g.title}</h4>${g.items.map((it, i) => `<div class="ci"><span class="box"></span><span>${it}</span></div>`).join('')}</div>`).join('')}</div>`;
        }
        return `<div class="checklist cols-${b.cols || 2}">${b.items.map((it, i) => `<div class="ci"><span class="num">${String(i + 1).padStart(2, '0')}</span><span>${it}</span></div>`).join('')}</div>`;
      }
      case 'artifact':
        return `<div class="artifact"><span class="al">${b.label}</span>${b.items.map(i => `<span class="ai">${i}</span>`).join('')}</div>`;
      case 'fineprint':
        return `<div class="fineprint">${b.text}</div>`;
      case 'quote':
        return `<div class="quote-single" style="font-size:36px;line-height:1.5;font-weight:600;color:#17181C;padding-left:18px;border-left:8px solid #FB3C31">${b.text}</div>`;
      default:
        return '';
    }
  }

  function renderTitle(s) {
    const len = (s.title || '').length;
    const cls = len > 26 ? 'xlong' : len > 20 ? 'long' : '';
    return `<div class="slide-head"><h1 class="${cls}">${s.title}</h1></div>`;
  }

  function renderStandard(s) {
    let body = '';
    if (s.subtitle) body += `<div class="subtitle">${s.subtitle}</div>`;
    if (s.cols) {
      body += `<div class="cols">${s.cols.map(c => `<div class="col" style="width:${c.w};flex:none">${c.blocks.map(b => `<div class="block">${renderBlock(b, s)}</div>`).join('')}</div>`).join('')}</div>`;
    }
    if (s.blocks) {
      body += s.blocks.map(b => `<div class="block">${renderBlock(b, s)}</div>`).join('');
    }
    if (s.blocksAfter) {
      body += s.blocksAfter.map(b => `<div class="block">${renderBlock(b, s)}</div>`).join('');
    }
    if (s.detail && !s.cols) {
      body += `<div class="block"><div class="detail" data-interactive="1">${s.detail}<span class="arr">→</span></div></div>`;
    }
    return `<section class="slide" id="slide-${s.id}" data-id="${s.id}">${renderTitle(s)}<div class="slide-body">${body}${s.note ? `<div class="note">${s.note}</div>` : ''}</div></section>`;
  }

  function renderCover(s) {
    return `<section class="slide" id="slide-${s.id}" data-id="${s.id}">
      <div class="cover-bg">${window.DIAGRAMS['cover-bg']}</div>
      <div class="cover-series">${(s.seriesLines || [s.series]).join('<br>')}</div>
      <div class="cover-band">
        <div class="cover-title">${(s.titleLines || [s.lessonNo + '：' + s.title]).join('<br>')}</div>
        <div class="cover-lecturer">${s.lecturer}</div>
      </div>
      <div class="cover-logo"><img src="assets/img/leike-logo.png" alt="雷课教育"></div>
    </section>`;
  }

  function renderSection(s) {
    const CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
    const cn = CN[parseInt(s.sectionNo, 10)] || s.sectionNo;
    return `<section class="slide" id="slide-${s.id}" data-id="${s.id}">
      <div class="section-left"><div class="section-no">${s.sectionNo}</div></div>
      <div class="section-body">
        <div class="section-kicker">第 ${cn} 章</div>
        <div class="section-title">${s.title}</div>
        <div class="section-sub">${s.subtitle}</div>
      </div>
      <div class="section-mark">${window.DIAGRAMS['section-mark']}</div>
    </section>`;
  }

  function renderQuote(s) {
    return `<section class="slide" id="slide-${s.id}" data-id="${s.id}">${renderTitle(s)}<div class="slide-body quote-body">
      <div class="quote-lines">${s.lines.map((t, i) => `<div class="quote-line"><div class="qn">0${i + 1}</div><div class="qt">${t}</div></div>`).join('')}</div>
    </div></section>`;
  }

  function renderClosing(s) {
    return `<section class="slide" id="slide-${s.id}" data-id="${s.id}">
      <div class="cover-bg">${window.DIAGRAMS['cover-bg']}</div>
      <div class="closing-series">${s.series}</div>
      <div class="closing-band"><div class="closing-title">${s.title}</div><div class="closing-text">${s.text}</div></div>
      <div class="closing-fine">${s.fineprint || ''}</div>
      <div class="cover-logo"><img src="assets/img/leike-logo.png" alt="雷课教育"></div>
    </section>`;
  }

  function renderAppendix(s) {
    return `<section class="slide appendix" id="appendix-${s.id}" data-id="A-${s.id}">
      ${renderTitle({ title: '补充｜' + s.modal.title, id: s.id })}
      <div class="slide-body"><div class="appendix-body">${s.modal.html}</div><div class="note">对应授课页 ${s.id}</div></div>
    </section>`;
  }

  function renderSlide(s) {
    if (s.layout === 'cover') return renderCover(s);
    if (s.layout === 'section') return renderSection(s);
    if (s.layout === 'quote') return renderQuote(s);
    if (s.layout === 'closing') return renderClosing(s);
    return renderStandard(s);
  }

  // 构建普通授课版
  deck.innerHTML = SLIDES.map(renderSlide).join('');

  const slideEls = Array.from(deck.querySelectorAll('.slide'));

  function stepsOf(el) {
    let max = 0;
    el.querySelectorAll('[data-step]').forEach(n => { const v = parseInt(n.dataset.step, 10); if (v > max) max = v; });
    return max;
  }

  function applyStep() {
    const el = slideEls[current];
    if (!el) return;
    el.querySelectorAll('[data-step]').forEach(n => {
      const v = parseInt(n.dataset.step, 10);
      n.classList.toggle('step-on', v <= step + 1);
    });
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ i: current, s: step })); } catch (e) {}
  }

  function restore() {
    let st = null;
    try { st = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) {}
    if (st && Number.isInteger(st.i) && st.i >= 0 && st.i < slideEls.length) {
      show(st.i, Number.isInteger(st.s) ? st.s : 0, false);
    } else {
      show(0, 0, false);
    }
  }

  function show(i, s, persist) {
    i = Math.max(0, Math.min(slideEls.length - 1, i || 0));
    const old = slideEls[current];
    if (old) old.classList.remove('active');
    current = i;
    const el = slideEls[current];
    el.classList.add('active');
    const max = stepsOf(el);
    if (s === 'full') step = Math.max(0, max - 1);
    else step = Math.max(0, Math.min(max - 1, (s || 0)));
    applyStep();
    if (persist !== false) save();
    if (modalOpen) closeModal();
  }

  function next() {
    if (modalOpen) return;
    const max = stepsOf(slideEls[current]);
    if (step < max - 1) { step += 1; applyStep(); save(); }
    else if (current < slideEls.length - 1) { show(current + 1, 0); }
  }

  function prev() {
    if (modalOpen) return;
    if (step > 0) { step -= 1; applyStep(); save(); }
    else if (current > 0) { show(current - 1, 'full'); }
  }

  function openModal(title, html) {
    modalPanel.innerHTML = `<button class="close" type="button" aria-label="关闭">×</button><h2>${title}</h2>${html}`;
    modal.classList.add('open');
    modalOpen = true;
    modalPanel.scrollTop = 0;
  }

  function closeModal() {
    modal.classList.remove('open');
    modalOpen = false;
  }

  // 交互事件
  deck.addEventListener('click', function (e) {
    const tier = e.target.closest('.tier-btn');
    if (tier) {
      e.stopPropagation();
      const wrap = tier.closest('.tier-picker');
      wrap.querySelectorAll('.tier-btn').forEach(b => b.classList.remove('on'));
      tier.classList.add('on');
      wrap.querySelector('.tier-result').innerHTML = `推荐 <b>${tier.dataset.tier}</b>：${tier.dataset.reason}`;
      return;
    }
    const detail = e.target.closest('.detail');
    const primitive = e.target.closest('.primitive');
    if (detail || primitive) {
      e.stopPropagation();
      const s = SLIDES[current];
      if (s && s.modal) openModal(s.modal.title, s.modal.html);
      return;
    }
  });

  modal.addEventListener('click', function (e) {
    if (e.target === modal) closeModal();
    if (e.target.closest('.close')) closeModal();
  });

  stage.addEventListener('click', function (e) {
    if (e.target.closest('[data-interactive],a,button,input,select,textarea,.detail,.primitive,.tier-btn')) return;
    if (window.getSelection && String(window.getSelection()).length > 0) return;
    const now = Date.now();
    if (now - lastClick < 300) return;
    lastClick = now;
    next();
  });

  stage.addEventListener('dblclick', function (e) { e.preventDefault(); });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (modalOpen) { e.preventDefault(); closeModal(); } return; }
    if (modalOpen) return;
    if (e.repeat) return;
    const k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'Spacebar') {
      e.preventDefault(); next();
    } else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') {
      e.preventDefault(); prev();
    } else if (k === 'Home') {
      e.preventDefault(); show(0, 0);
    } else if (k === 'End') {
      e.preventDefault(); show(slideEls.length - 1, 'full');
    } else if (k === 'f' || k === 'F') {
      if (!document.fullscreenElement) { document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); }
      else { document.exitFullscreen && document.exitFullscreen(); }
    }
  });

  function fit() {
    const s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    stage.style.transform = `scale(${s})`;
  }
  window.addEventListener('resize', fit);
  fit();

  window.__showSlide = function (i) { show(i, 'full', false); };
  window.__slideCount = slideEls.length;
  window.__ready = false;

  // 打印模式
  const params = new URLSearchParams(location.search);
  if (params.get('print') === '1') {
    document.body.classList.add('print-mode');
    const root = document.getElementById('print-root');
    root.innerHTML = SLIDES.map(s => {
      let html = `<div class="print-page"><div class="print-canvas">${renderSlide(s).replace('class="slide"', 'class="slide active"')}</div></div>`;
      if (s.modal) html += `<div class="print-page"><div class="print-canvas">${renderAppendix(s).replace('class="slide appendix"', 'class="slide appendix active"')}</div></div>`;
      return html;
    }).join('');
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
