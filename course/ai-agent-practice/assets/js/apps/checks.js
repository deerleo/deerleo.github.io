/* 动手环节的结果核对器：第 5 讲（1 班）、第 6 讲（2 班）、第 7 讲（文献初筛）
   答案键由 build.py 从 build/keys.json、build/lit_key.json 注入为 window.COURSE_KEYS */
(function () {
  const K = () => window.COURSE_KEYS || {};
  const near = (a, b, t = 0.15) => Math.abs(a - b) <= t;
  const css = `.ck-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
  @media(min-width:640px){.ck-grid{grid-template-columns:repeat(4,1fr)}}
  .ck-out{margin-top:12px;border-radius:8px;padding:10px 12px;font-size:15px;display:none}
  .ck-out.on{display:block}.ck-out.ok{background:color-mix(in srgb,var(--ok) 16%,transparent)}
  .ck-out.bad{background:color-mix(in srgb,var(--bad) 13%,transparent)}
  .ck-out ul{margin:.3em 0;padding-left:1.2em}`;
  function addCss(host) { const s = document.createElement("style"); s.textContent = css; host.appendChild(s); }

  function gradeForm(host, fields, diagnose) {
    host.innerHTML = `<div class="ck-grid">${fields.map(f => `<label class="field"><span>${f[1]}</span><input type="number" step="any" inputmode="decimal" data-f="${f[0]}"></label>`).join("")}</div>
      <div class="row"><button class="btn ck-go" type="button">核对</button><button class="btn ghost ck-key" type="button">看标准答案</button></div><div class="ck-out"></div>`;
    addCss(host);
    const out = host.querySelector(".ck-out");
    host.querySelector(".ck-go").addEventListener("click", () => {
      const v = {}; let miss = false;
      host.querySelectorAll("input[data-f]").forEach(i => { if (i.value === "") miss = true; v[i.dataset.f] = parseFloat(i.value); });
      if (miss) { out.className = "ck-out on bad"; out.innerHTML = "四个数都填上再核对。"; return; }
      const r = diagnose(v); out.className = "ck-out on " + (r.ok ? "ok" : "bad"); out.innerHTML = r.html;
    });
    host.querySelector(".ck-key").addEventListener("click", () => { const r = diagnose(null); out.className = "ck-out on ok"; out.innerHTML = r.key; });
  }

  window.CourseApps["check-l5"] = function (host) {
    const k = K();
    gradeForm(host, [["n", "统计人数"], ["absent", "缺考人数"], ["mean", "平均总评"], ["fail", "不及格人数"]], v => {
      const c = k.c1_correct;
      const key = `标准答案：统计人数 <b>${c.n}</b>，缺考 <b>2</b>，平均总评 <b>${c.mean}</b>，不及格 <b>${c.fail}</b>。核对式：${c.n} + 缓考 1 + 待核 2 + 重复 1 = 58 行。`;
      if (!v) return { key };
      const okAll = v.n === c.n && v.absent === 2 && near(v.mean, c.mean) && v.fail === c.fail;
      if (okAll) return { ok: true, html: "四个数全部正确。下一步：打开报告，确认缓考、待核名单只写了学号。" };
      const hints = [];
      const m = (name) => k[name] && v.n === k[name].n && near(v.mean, k[name].mean);
      if (m("c1_drop_absent")) hints.push("两名缺考学生被删掉了。告诉它：「按规则 2，缺考期末按 0 分计入统计，重算。」");
      else if (m("c1_defer_zero")) hints.push("缓考的学生被按 0 分算进去了。规则 3：缓考不计入统计。");
      else if (m("c1_include_out")) hints.push("期中 105 分那位同学被算进去了。规则 4：超出 0-100 标「待核」，不计入。");
      else if (m("c1_keep_dup")) hints.push("学号 2026010123 的重复行没有去掉。规则 5：重复只保留一条。");
      else {
        if (v.n > c.n) hints.push(`人数多了 ${v.n - c.n} 个：检查缓考、待核、重复行是否都排除了。`);
        if (v.n < c.n) hints.push(`人数少了 ${c.n - v.n} 个：最常见的原因是缺考被删掉，或全角数字「８２」没有被识别。`);
        if (v.n === c.n && !near(v.mean, c.mean)) hints.push("人数对但平均分不对：检查权重是否是 30%、20%、50%，以及缺考是否按期末 0 分计算。");
      }
      if (v.absent !== 2) hints.push("缺考人数应为 2（学号 2026010107、2026010130）。");
      if (v.n === c.n && near(v.mean, c.mean) && v.fail !== c.fail) hints.push("不及格人数不对：确认判定条件是总评低于 60 分。");
      return { ok: false, html: "<b>有偏差，最可能的原因：</b><ul>" + hints.map(h => `<li>${h}</li>`).join("") + "</ul>把上面的话原样发给智能体，让它改脚本后重跑。" };
    });
  };

  window.CourseApps["check-l6"] = function (host) {
    const k = K();
    gradeForm(host, [["n", "统计人数"], ["absent", "缺考人数"], ["mean", "平均总评"], ["fail", "不及格人数"]], v => {
      const c = k.c2_correct;
      const key = `标准答案（「免考」按不计入统计处理）：统计人数 <b>${c.n}</b>，缺考 <b>1</b>，平均总评 <b>${c.mean}</b>，不及格 <b>${c.fail}</b>。核对式：${c.n} + 免考 1 + 待核 1 = 61 行。`;
      if (!v) return { key };
      if (v.n === c.n && v.absent === 1 && near(v.mean, c.mean) && v.fail === c.fail) return { ok: true, html: "全部正确。再看一眼：Skill 运行时，遇到「免考」它有没有先停下来问你？没问的话，这正是下一步要改的地方。" };
      const hints = [];
      if (k.c2_mian_zero && v.n === k.c2_mian_zero.n && near(v.mean, k.c2_mian_zero.mean)) hints.push("「免考」被当成缺考按 0 分算了。说明 Skill 没有在规则未覆盖的取值上停下来，回去在「停下来的条件」里补一条。");
      else if (k.c2_include_out && v.n === k.c2_include_out.n && near(v.mean, k.c2_include_out.mean)) hints.push("期中考试「-5」被当作有效分数。检查 Skill 里「超出 0-100 标待核」那条规则有没有写进去。");
      else hints.push("先核对人数：61 行原始数据，减去免考 1 人、待核 1 人，应为 59 人。再确认它是否认出了新列名「平时成绩」「期中考试」「期末考试」。");
      if (v.absent !== 1) hints.push("缺考人数应为 1。");
      return { ok: false, html: "<b>有偏差：</b><ul>" + hints.map(h => `<li>${h}</li>`).join("") + "</ul>" };
    });
  };

  window.CourseApps["check-l7"] = function (host) {
    const key = (K().lit || []);
    const inc = key.filter(x => x.结论 === "纳入").map(x => x.编号);
    host.innerHTML = `<label class="field"><span>粘贴智能体判定为「纳入」的编号 <small>用逗号、空格或换行分隔都可以，例如 P02, P08</small></span>
      <textarea class="ck-ids" placeholder="P02, P08, ..."></textarea></label>
      <div class="row"><button class="btn ck-go" type="button">核对</button><button class="btn ghost ck-key" type="button">看答案键与理由</button></div><div class="ck-out"></div>`;
    addCss(host);
    const out = host.querySelector(".ck-out");
    host.querySelector(".ck-go").addEventListener("click", () => {
      const ids = (host.querySelector(".ck-ids").value.toUpperCase().match(/P\d{2}/g) || []);
      const set = new Set(ids);
      if (!set.size) { out.className = "ck-out on bad"; out.textContent = "没有识别到编号（格式 P01–P30）。"; return; }
      let agree = 0; const fp = [], fn = [];
      key.forEach(x => {
        const a = set.has(x.编号), b = x.结论 === "纳入";
        if (a === b) agree++; else (a ? fp : fn).push(x);
      });
      const li = x => `<li><b>${x.编号}</b> ${x.标题.slice(0, 70)}${x.标题.length > 70 ? "…" : ""}<br><span class="cite">答案键：${x.结论}。${x.理由}</span></li>`;
      out.className = "ck-out on " + (agree >= 28 ? "ok" : "bad");
      out.innerHTML = `<b>与答案键一致 ${agree} / 30 篇。</b>${fp.length ? `<p>多纳入了 ${fp.length} 篇：</p><ul>${fp.map(li).join("")}</ul>` : ""}${fn.length ? `<p>漏掉了 ${fn.length} 篇：</p><ul>${fn.map(li).join("")}</ul>` : ""}
        <p class="cite">答案键由讲师按三条纳入标准逐篇判定，标「边界」的那篇有讨论空间。把不一致的条目交给 checker 复核，比全部重跑更省。</p>`;
    });
    host.querySelector(".ck-key").addEventListener("click", () => {
      out.className = "ck-out on ok";
      out.innerHTML = `<p>纳入 ${inc.length} 篇：${inc.join("、")}</p><ul>${key.map(x => `<li><b>${x.编号}</b> ${x.结论}：${x.理由}</li>`).join("")}</ul>`;
    });
  };
})();
