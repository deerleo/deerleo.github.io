/* 交互教案运行时：阅读 / 演示 / 幻灯片三种模式，离线可用，无外部依赖 */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const store = {
    get(k, d) { try { const v = localStorage.getItem("course:" + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("course:" + k, JSON.stringify(v)); } catch (e) {} }
  };
  window.CourseStore = store;
  window.CourseApps = window.CourseApps || {};

  const body = document.body;
  const params = new URLSearchParams(location.search);

  /* ---------- 主题 ---------- */
  function applyTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    $$("[data-act=theme]").forEach(b => b.textContent = t === "dark" ? "浅色" : "深色");
  }
  const sysDark = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
  let theme = params.get("theme") || store.get("theme", sysDark ? "dark" : "light");
  applyTheme(theme);
  function toggleTheme() { theme = theme === "dark" ? "light" : "dark"; store.set("theme", theme); applyTheme(theme); }

  /* ---------- 讲师备注 ---------- */
  function setNotes(on) {
    body.classList.toggle("show-notes", on);
    store.set("notes", on);
    $$("[data-act=notes]").forEach(b => b.setAttribute("aria-pressed", on ? "true" : "false"));
    if (deckBuilt) fitStage();
  }

  /* ---------- 复制按钮 ---------- */
  function addCopy(root) {
    $$("pre", root).forEach(pre => {
      if ($(".copy-btn", pre)) return;
      const b = document.createElement("button");
      b.className = "copy-btn no-print"; b.type = "button"; b.textContent = "复制";
      b.addEventListener("click", () => {
        const txt = (pre.querySelector("code") || pre).innerText;
        const done = () => { b.textContent = "已复制"; setTimeout(() => b.textContent = "复制", 1400); };
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(done, () => fallback(txt, done));
        else fallback(txt, done);
      });
      pre.appendChild(b);
    });
  }
  function fallback(txt, done) {
    const ta = document.createElement("textarea"); ta.value = txt; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (e) {} ta.remove(); done();
  }

  /* ---------- 表格：手机上堆叠显示 ---------- */
  function stackTables(root) {
    $$(".tbl", root).forEach(w => {
      const heads = $$("thead th", w).map(th => th.textContent.trim());
      if (heads.length < 3) return;
      w.classList.add("stack");
      $$("tbody tr", w).forEach(tr => $$("td", tr).forEach((td, i) => td.setAttribute("data-label", heads[i] || "")));
    });
  }

  /* ---------- 小测与投票 ---------- */
  function initQuiz(root) {
    $$(".quiz", root).forEach(q => {
      if (q.dataset.ready) return; q.dataset.ready = "1";
      const poll = q.dataset.kind === "poll";
      $$("button.opt", q).forEach(btn => btn.addEventListener("click", () => {
        if (poll) {
          $$("button.opt", q).forEach(b => b.classList.remove("right"));
          btn.classList.add("right"); q.classList.add("done");
          return;
        }
        if (q.classList.contains("done")) return;
        q.classList.add("done");
        $$("button.opt", q).forEach(b => { if (b.dataset.right) b.classList.add("right"); });
        if (!btn.dataset.right) btn.classList.add("wrong");
      }));
    });
  }

  /* ---------- 互动应用挂载 ---------- */
  function mountApps(root) {
    $$(".app[data-app]", root).forEach(el => {
      if (el.dataset.mounted) return;
      const fn = window.CourseApps[el.dataset.app];
      const host = $(".app-b", el);
      if (fn && host) { try { fn(host, el); el.dataset.mounted = "1"; } catch (e) { host.textContent = "应用加载失败：" + e.message; } }
      const fs = $(".full", el);
      if (fs && !fs.dataset.ready) {
        fs.dataset.ready = "1";
        fs.addEventListener("click", () => { el.classList.toggle("fs"); fs.textContent = el.classList.contains("fs") ? "退出全屏" : "全屏"; });
      }
    });
  }

  /* ---------- 阅读模式：目录与进度 ---------- */
  function initRead() {
    const toc = $(".toc"), scrim = $(".scrim");
    $$("[data-act=toc]").forEach(b => b.addEventListener("click", () => { toc.classList.add("open"); scrim.classList.add("on"); }));
    if (scrim) scrim.addEventListener("click", () => { toc.classList.remove("open"); scrim.classList.remove("on"); });
    if (toc) $$("a", toc).forEach(a => a.addEventListener("click", () => { toc.classList.remove("open"); scrim.classList.remove("on"); }));
    const bar = $(".progress");
    if (bar) window.addEventListener("scroll", () => {
      if (!body.classList.contains("mode-read")) return;
      const h = document.documentElement.scrollHeight - innerHeight;
      bar.style.width = (h > 0 ? (scrollY / h * 100) : 0) + "%";
    }, { passive: true });
  }

  /* ---------- 打印：展开全部折叠 ---------- */
  let openedForPrint = [];
  window.addEventListener("beforeprint", () => {
    if (!body.classList.contains("mode-read")) setMode("read");
    openedForPrint = $$(".wrap details:not([open])"); openedForPrint.forEach(d => d.open = true);
  });
  window.addEventListener("afterprint", () => { openedForPrint.forEach(d => d.open = false); openedForPrint = []; });

  /* ---------- 演示 / 幻灯片顶栏自动隐藏：进模式即隐藏；鼠标移到屏幕顶部或按 Esc 唤出；静止 2 秒自动淡出 ---------- */
  const isDeck = () => body.classList.contains("mode-present") || body.classList.contains("mode-slides");
  let tbTimer = null;
  function topbarPoke() {
    if (!isDeck()) return;
    body.classList.add("tb-show");
    clearTimeout(tbTimer);
    tbTimer = setTimeout(() => body.classList.remove("tb-show"), 2000);
  }
  function topbarHide() { body.classList.remove("tb-show"); clearTimeout(tbTimer); }
  // 焦点留在顶栏按钮上会让顶栏常亮（:focus-visible 在之后按键时可能被浏览器补上），把它移走
  function topbarBlur() {
    const a = document.activeElement;
    if (a && a !== body && a.closest(".topbar")) a.blur();
  }
  document.addEventListener("mousemove", e => { if (isDeck() && e.clientY <= 56) topbarPoke(); }, { passive: true });
  document.addEventListener("touchstart", e => { if (isDeck() && e.touches[0].clientY <= 64) topbarPoke(); }, { passive: true });

  /* ---------- 演示 / 幻灯片 ---------- */
  let deckBuilt = false, slides = [], cur = 0, t0 = Date.now();
  function buildDeck() {
    if (deckBuilt) return; deckBuilt = true;
    const stage = $(".stage");
    const total = [];
    // 封面（雷课结构：顶部课程名 → 红带标题+讲师名 → 副标题 → 心智模型卡）
    const hero = $(".hero");
    const META = window.COURSE_META || {};
    if (hero) {
      const s = document.createElement("div"); s.className = "slide cover";
      const mm = $(".model-card .txt");
      s.innerHTML = `<div class="eyebrow">${META.courseLine || hero.querySelector(".eyebrow")?.innerHTML || ""}</div>` +
        `<h1>${hero.querySelector("h1")?.innerHTML || ""}</h1>` +
        (META.lecturer ? `<div class="lecturer">${META.lecturer}</div>` : "") +
        `<div class="sub">${hero.querySelector(".sub")?.innerHTML || ""}</div>` + (mm ? `<div class="mm">${mm.innerHTML}</div>` : "");
      s.dataset.notes = $(".hero .notes")?.innerHTML || "";
      total.push(s);
    }
    $$(".wrap .part").forEach(part => {
      const head = $(".part-head", part);
      if (head) {
        const s = document.createElement("div"); s.className = "slide chapter";
        s.innerHTML = `<div class="no">${head.querySelector(".no")?.innerHTML || ""}</div><h2>${head.querySelector("h2")?.innerHTML || ""}</h2><div class="sub">${head.querySelector(".sub")?.innerHTML || ""}</div>`;
        s.dataset.notes = $(".notes", head)?.innerHTML || "";
        total.push(s);
      }
      $$("section.sec", part).forEach(sec => {
        if (sec.dataset.deck === "skip") return;
        const s = document.createElement("div"); s.className = "slide"; s.dataset.sec = sec.id;
        const kick = sec.querySelector(".kicker")?.innerHTML || "";
        const title = sec.querySelector("h3")?.innerHTML || "";
        const alt = $(".slide-alt", sec);
        const src = alt || $(".body", sec);
        const clone = src.cloneNode(true);
        clone.classList.remove("slide-alt", "body");
        $$(".notes,.slide-alt,details.deep,.rd-only", clone).forEach(n => n.remove());
        $$(".app", clone).forEach(a => { delete a.dataset.mounted; $(".app-b", a) && ($(".app-b", a).innerHTML = ""); });
        $$(".copy-btn", clone).forEach(n => n.remove());
        $$(".quiz", clone).forEach(q => { delete q.dataset.ready; q.classList.remove("done"); $$(".opt", q).forEach(o => o.classList.remove("right", "wrong")); });
        s.innerHTML = `<div class="s-kicker"><span>${kick}</span><span class="pg"></span></div><h3 class="s-title">${title}</h3><div class="s-body"><div class="fit"></div></div>`;
        const fit = $(".fit", s);
        Array.from(clone.childNodes).forEach(n => fit.appendChild(n));
        if (sec.dataset.steps) Array.from(fit.children).forEach((c, i) => { if (i > 0) c.classList.add("frag", "hidden"); });
        s.dataset.notes = $$(".notes", sec).map(n => n.innerHTML).join("");
        s.dataset.min = sec.dataset.min || "";
        total.push(s);
        // 有精简版的小节：把正文里的小测、投票、互动应用各拆成一页，保证投影时互动不丢
        if (alt) {
          $$(".body > .quiz, .body > .app, .body .lab > .app", sec).forEach(el => {
            if (el.closest(".slide-alt")) return;
            const x = document.createElement("div"); x.className = "slide"; x.dataset.sec = sec.id;
            const isApp = el.classList.contains("app");
            const label = isApp ? "互动应用" : (el.querySelector(".qh")?.textContent || "互动");
            x.innerHTML = `<div class="s-kicker"><span>${kick} · ${label}</span><span class="pg"></span></div><h3 class="s-title">${title}</h3><div class="s-body"><div class="fit"></div></div>`;
            const c = el.cloneNode(true);
            if (isApp) { delete c.dataset.mounted; const hb = $(".app-b", c); if (hb) hb.innerHTML = ""; $(".print-only", c)?.remove(); }
            else { delete c.dataset.ready; c.classList.remove("done"); $$(".opt", c).forEach(o => o.classList.remove("right", "wrong")); }
            $(".fit", x).appendChild(c);
            x.dataset.notes = s.dataset.notes; x.dataset.min = "";
            total.push(x);
          });
        }
      });
    });
    total.forEach((s, i) => { const pg = $(".pg", s); if (pg) pg.textContent = (i + 1) + " / " + total.length; stage.appendChild(s); });
    slides = total;
    slides.forEach(s => { addCopy(s); initQuiz(s); mountApps(s); });
    window.addEventListener("resize", fitStage);
    // 触摸翻页
    let sx = null;
    $(".stage-wrap").addEventListener("touchstart", e => { sx = e.touches[0].clientX; }, { passive: true });
    $(".stage-wrap").addEventListener("touchend", e => {
      if (sx === null) return; const dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) > 50) dx < 0 ? next() : prev();
    });
  }
  function fitStage() {
    const stage = $(".stage"); if (!stage) return;
    const wrap = $(".stage-wrap"); const r = wrap.getBoundingClientRect();
    const sc = Math.min(r.width / 1600, r.height / 900);
    stage.style.transform = `scale(${sc})`;
    fitSlide();
  }
  function fitSlide() {
    const s = slides[cur]; if (!s) return;
    const bodyEl = $(".s-body", s), fit = $(".fit", s); if (!bodyEl || !fit) return;
    fit.style.transform = ""; fit.style.width = "";
    bodyEl.style.overflow = "hidden";
    const avail = bodyEl.clientHeight, need = fit.scrollHeight;
    if ($(".app", fit)) { bodyEl.style.overflow = "auto"; return; }  // 互动应用不缩放，页内滚动，保证点得准
    if (need > avail && avail > 0) {
      const k = Math.max(0.55, avail / need);
      fit.style.width = (100 / k) + "%";
      fit.style.transform = `scale(${k})`;
      if (fit.scrollHeight * k > avail + 4) bodyEl.style.overflow = "auto";
    }
  }
  function show(i) {
    if (!slides.length) return;
    cur = Math.max(0, Math.min(slides.length - 1, i));
    slides.forEach((s, k) => s.classList.toggle("on", k === cur));
    const s = slides[cur];
    if (body.classList.contains("mode-slides")) $$(".frag", s).forEach(f => f.classList.remove("hidden"));
    const np = $(".notes-pane .np-b");
    if (np) np.innerHTML = s.dataset.notes || "<span style='opacity:.6'>本页无备注</span>";
    const npos = $(".notes-pane .np-pos"); if (npos) npos.textContent = (cur + 1) + " / " + slides.length;
    const nmin = $(".notes-pane .np-min"); if (nmin) nmin.textContent = s.dataset.min ? ("本节建议 " + s.dataset.min + " 分钟") : "";
    const hud = $(".deck-hud .pos"); if (hud) hud.textContent = (cur + 1) + " / " + slides.length;
    history.replaceState(null, "", location.pathname + location.search + "#s" + (cur + 1));
    requestAnimationFrame(fitSlide); setTimeout(fitSlide, 150);
  }
  function next() {
    const s = slides[cur];
    if (body.classList.contains("mode-present")) {
      const h = s && $(".frag.hidden", s);
      if (h) { h.classList.remove("hidden"); return; }
    }
    show(cur + 1);
  }
  function prev() { show(cur - 1); }
  setInterval(() => {
    const el = $(".notes-pane .np-time"); if (!el) return;
    const sec = Math.floor((Date.now() - t0) / 1000);
    el.textContent = "已讲 " + String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0");
  }, 1000);

  function setMode(m) {
    ["read", "present", "slides"].forEach(x => body.classList.toggle("mode-" + x, x === m));
    $$("[data-mode]").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === m ? "true" : "false"));
    topbarHide();
    if (m !== "read") topbarBlur();
    const u = new URL(location.href); u.searchParams.set("mode", m);
    if (m === "read") u.hash = "";
    history.replaceState(null, "", u.pathname + u.search + u.hash);
    if (m !== "read") {
      buildDeck();
      const hm = /^#s(\d+)$/.exec(location.hash);
      // 从阅读位置进入：找到当前可见的小节
      let start = hm ? (+hm[1] - 1) : cur;
      if (!hm) {
        const secs = $$(".wrap section.sec");
        const vis = secs.find(s => s.getBoundingClientRect().bottom > 80);
        if (vis) { const k = slides.findIndex(s => s.dataset.sec === vis.id); if (k >= 0 && scrollY > 200) start = k; }
      }
      fitStage(); show(start);
    }
  }
  window.CourseSetMode = setMode;
  window.addEventListener("hashchange", () => {
    const hm = /^#s(\d+)$/.exec(location.hash);
    if (hm && !body.classList.contains("mode-read")) show(+hm[1] - 1);
  });

  document.addEventListener("keydown", e => {
    if (e.target.closest("input,textarea,select,[contenteditable]")) return;
    const k = e.key;
    if (k === "?") { $(".help-ov")?.classList.toggle("on"); return; }
    if (k === "Escape") { $(".help-ov")?.classList.remove("on"); $$(".app.fs").forEach(a => a.classList.remove("fs")); if (isDeck()) topbarPoke(); return; }
    if (k.toLowerCase() === "d" && !e.metaKey && !e.ctrlKey) { toggleTheme(); return; }
    if (k.toLowerCase() === "n" && !e.metaKey && !e.ctrlKey) { setNotes(!body.classList.contains("show-notes")); return; }
    if (body.classList.contains("mode-read")) return;
    if (["ArrowRight", "PageDown", " ", "Enter"].includes(k)) { e.preventDefault(); next(); }
    else if (["ArrowLeft", "PageUp", "Backspace"].includes(k)) { e.preventDefault(); prev(); }
    else if (k === "Home") show(0);
    else if (k === "End") show(slides.length - 1);
    else if (k.toLowerCase() === "f") { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); }
    else if (k.toLowerCase() === "r") { t0 = Date.now(); }
  });

  document.addEventListener("click", e => {
    const b = e.target.closest("[data-act],[data-mode]"); if (!b) return;
    if (b.dataset.mode) setMode(b.dataset.mode);
    else if (b.dataset.act === "theme") toggleTheme();
    else if (b.dataset.act === "notes") setNotes(!body.classList.contains("show-notes"));
    else if (b.dataset.act === "next") next();
    else if (b.dataset.act === "prev") prev();
    else if (b.dataset.act === "print") { setMode("read"); setTimeout(() => window.print(), 50); }
    else if (b.dataset.act === "help") $(".help-ov")?.classList.toggle("on");
    // 演示中用鼠标点顶栏其他按钮（深色 / 讲师备注）后同样移走焦点；e.detail=0 是键盘触发的 click，保留焦点不打断 Tab 导航
    if (isDeck() && e.detail > 0) topbarBlur();
  });

  document.addEventListener("DOMContentLoaded", () => {
    const wrap = $(".wrap");
    if (wrap) { stackTables(wrap); addCopy(wrap); initQuiz(wrap); mountApps(wrap); }
    initRead();
    setNotes(params.get("notes") === "1" || store.get("notes", false));
    const m = params.get("mode");
    setMode(["present", "slides"].includes(m) ? m : "read");
    if (params.get("print") === "1") $$(".wrap details").forEach(d => d.open = true);
  });
})();
