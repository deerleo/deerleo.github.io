/* A1 智能体循环回放器：按典型执行顺序编写的示意回放，带预测题与上下文条 */
(function () {
  const PH = { think: ["想", "#FB3C31"], act: ["做", "#1A1A1A"], see: ["看", "#E0372C"], tell: ["告诉你", "#8A8A8E"] };
  const F = "data/成绩_管理统计学_2026秋_1班.csv";
  const STEPS = [
    { ph: ["think", "act", "see"], think: "目标是分析成绩。先看看文件里有什么。",
      tool: `Read ${F}`, obs: "ѧ��,����,ƽʱ,����,��ĩ,��ע\n2026010101,��˼,97,93,93,\n2026010102,���,97,97,89,\n……（共 58 行，中文全部是乱码）", ctx: 3.2 },
    { ask: { q: "看到满屏乱码，它下一步最可能做什么？", opts: ["报错退出，等你处理", "判断是编码问题，换一种编码重新读", "把乱码当作姓名继续往下算"], right: 1,
      exp: "乱码的形态很典型：中文 Windows 下 Excel 另存的 CSV 默认是 GBK 编码，被当成 UTF-8 读出来就是这样。智能体能「看」到乱码，所以能自己纠正。" } },
    { ph: ["think", "act", "see"], think: "这像是 GBK 编码的中文被当作 UTF-8 读取。换 GBK 读前几行确认。",
      tool: `python3 -c "print(open('${F}', encoding='gbk').read()[:200])"`,
      obs: "学号,姓名,平时,期中,期末,备注\n2026010101,陈思,97,93,93,\n2026010102,孙杰,97,97,89,", ctx: 4.1 },
    { ph: ["think", "act", "see"], think: "编码确认。逐列检查有没有不是数字的取值、空值、超范围、重复学号。",
      tool: "python3 - <<'EOF'\n# 逐列统计非数字取值、空值、0-100 之外的值、重复学号\n...\nEOF",
      obs: "原始行数 58\n期末 文字取值：缺考 ×2，缓考 ×1\n期末 全角数字：８２ ×1\n期中 超范围：105（学号 2026010141）\n平时 空值：学号 2026010149\n重复学号：2026010123（出现 2 次）", ctx: 6.0 },
    { ask: { q: "它发现了「缺考」「缓考」两种文字取值。接下来应该怎么处理？", opts: ["自己判断：都当无效数据删掉", "按任务说明里的规则处理；说明里没写的，停下来问你", "都按 0 分算"], right: 1,
      exp: "规则在你脑子里，不在数据里。任务说明写了，它就照做；没写，好的做法是停下来问。开场那位老师的对话框选择了第一项，结果少算了 2 个人。" },
      alt: { label: "如果你只写了「帮我分析一下成绩」", think: "缺考、缓考不是数值，作为无效数据剔除；105 分保留。", result: "统计人数 52（实际应为 54），平均总评 70.0（应为 68.7），不及格 9 人（应为 11 人）" } },
    { ph: ["tell"], tell: "我看到 6 处异常：缺考 2 人、缓考 1 人、期中 105 分 1 人、平时空值 1 人、全角数字 1 处、重复学号 1 个。将按你的规则 2-5 处理，全角数字转成半角。开始写脚本。", ctx: 6.6 },
    { ph: ["act", "see"], tool: "Write scripts/grade.py   （约 90 行，只用 csv、statistics 等自带模块）", obs: "已写入 scripts/grade.py", ctx: 9.8 },
    { ph: ["act", "see"], tool: `python3 scripts/grade.py ${F}`,
      obs: "Traceback (most recent call last):\n  File \"scripts/grade.py\", line 41, in <module>\n    p = float(row['平时'])\nValueError: could not convert string to float: ''", ctx: 10.9 },
    { ph: ["think", "act", "see"], think: "空值在转换之前就报错了，没有走到「待核」的判断。把空值检查挪到转换之前。",
      tool: "Edit scripts/grade.py   （第 38-45 行：先判断空值与范围，再转换）", obs: "已修改 1 处", ctx: 12.0 },
    { ph: ["act", "see"], tool: `python3 scripts/grade.py ${F}`,
      obs: "统计人数 54　缺考 2　平均总评 68.7　不及格 11\n缓考（不计入）：2026010118\n待核：2026010141, 2026010149\n重复已去除：2026010123", ctx: 13.1 },
    { ask: { q: "数算出来了。交给你之前，它还应该做什么？", opts: ["直接汇报，任务完成", "按要求核对：统计人数 + 缓考 + 待核 + 重复 = 原始行数", "换一个更强的模型再算一遍"], right: 1,
      exp: "任务说明里写了这条核对。没写的话，多数情况下它会直接汇报。Done Is Not Correct 那项研究里，「先核对再声称完成」把静默错误从 14.1% 降到了 3.2%。" } },
    { ph: ["think", "act", "see"], think: "按要求核对行数。", tool: "python3 -c \"print(54 + 1 + 2 + 1)\"", obs: "58　与原始行数一致 ✓", ctx: 13.6 },
    { ph: ["act", "see"], tool: "Write out/成绩明细.csv\nWrite out/成绩分析报告.html", obs: "已写入 2 个文件", ctx: 15.9 },
    { ph: ["tell"], tell: "完成。统计人数 54，缺考 2，平均总评 68.7，不及格 11。缓考 1 人、待核 2 人已在报告中单列（只写学号）。计算脚本在 scripts/grade.py，可以重跑。", ctx: 16.4, end: true }
  ];
  const MAXCTX = 20;

  window.CourseApps["loop"] = function (host) {
    let i = 0, answered = {}, showAlt = false;
    host.innerHTML = `
      <div class="a1">
        <div class="a1-top row" style="justify-content:space-between">
          <div class="row"><span class="pill a1-pos"></span><span class="cite">示意回放 · 非真实录屏</span></div>
          <div class="a1-ctx" title="上下文：模型这一轮能看到的全部文字（示意值）">
            <div class="cite">上下文 <b class="a1-ctxv"></b></div><div class="a1-bar"><i></i></div></div>
        </div>
        <div class="a1-stage"></div>
        <div class="row" style="margin-top:12px">
          <button class="btn ghost a1-prev" type="button">上一步</button>
          <button class="btn a1-next" type="button">下一步</button>
          <button class="btn ghost a1-reset" type="button">重来</button>
        </div>
        <div class="a1-dots"></div>
      </div>`;
    const st = host.querySelector(".a1-stage");
    const style = document.createElement("style");
    style.textContent = `
      .a1-stage{min-height:260px}
      .a1-card{border:1px solid var(--line);border-radius:10px;padding:12px 14px;background:var(--bg)}
      .a1-ph{display:inline-block;font-size:12px;font-weight:700;color:#1A1A1A;border-radius:3px;padding:1px 8px;margin-right:6px}
      .a1-row{margin:8px 0}
      .a1-row pre{margin:6px 0 0;font-size:13.5px}
      .a1-obs pre{background:#1F1F28;color:#E8E8EC}
      .a1-ctx{min-width:160px}
      .a1-bar{height:8px;background:var(--surface-2);border-radius:5px;overflow:hidden;margin-top:3px}
      .a1-bar i{display:block;height:100%;background:var(--hl);width:0;transition:width .3s}
      .a1-dots{display:flex;gap:4px;flex-wrap:wrap;margin-top:10px}
      .a1-dots span{width:14px;height:6px;border-radius:3px;background:var(--surface-2)}
      .a1-dots span.on{background:var(--accent)}
      .a1-dots span.q{background:#FB3C31}
      .a1-ask .opts{display:grid;gap:6px;margin-top:8px}
      .a1-ask button{text-align:left;border:1px solid var(--line);background:var(--surface);color:var(--text);padding:9px 12px;border-radius:8px;cursor:pointer;font-size:15px}
      .a1-ask button.r{border-color:var(--ok);background:color-mix(in srgb,var(--ok) 16%,var(--surface))}
      .a1-ask button.w{border-color:var(--bad);background:color-mix(in srgb,var(--bad) 14%,var(--surface))}
      .a1-alt{margin-top:10px;border:1px dashed var(--warn-c);border-radius:8px;padding:8px 12px;font-size:15px}
      .slide .a1-stage{min-height:420px}.slide .a1-row pre{font-size:19px}.slide .a1-ask button{font-size:22px}`;
    host.appendChild(style);
    const dots = host.querySelector(".a1-dots");
    STEPS.forEach(s => { const d = document.createElement("span"); if (s.ask) d.className = "q"; dots.appendChild(d); });

    function ctxAt(k) { let c = 0; for (let j = 0; j <= k; j++) if (STEPS[j].ctx) c = STEPS[j].ctx; return c; }
    function render() {
      const s = STEPS[i];
      host.querySelector(".a1-pos").textContent = `第 ${i + 1} / ${STEPS.length} 步`;
      const c = ctxAt(i);
      host.querySelector(".a1-ctxv").textContent = c ? `约 ${c.toFixed(1)}k tokens` : "—";
      host.querySelector(".a1-bar i").style.width = (c / MAXCTX * 100) + "%";
      Array.from(dots.children).forEach((d, k) => d.classList.toggle("on", k <= i && (!STEPS[k].ask || answered[k] !== undefined)));
      const next = host.querySelector(".a1-next");
      if (s.ask) {
        const a = answered[i];
        st.innerHTML = `<div class="a1-card a1-ask"><div style="font-weight:700">？先猜一下</div><div class="a1-row">${s.ask.q}</div>
          <div class="opts">${s.ask.opts.map((o, k) => `<button type="button" data-k="${k}" class="${a === undefined ? "" : (k === s.ask.right ? "r" : (k === a ? "w" : ""))}">${String.fromCharCode(65 + k)}. ${o}</button>`).join("")}</div>
          ${a !== undefined ? `<p class="a1-row">${s.ask.exp}</p>` : ""}
          ${a !== undefined && s.alt ? `<label class="row" style="font-size:14px;margin-top:6px"><input type="checkbox" class="a1-altt" ${showAlt ? "checked" : ""}> 看看「${s.alt.label}」时这一步会怎样</label>
             ${showAlt ? `<div class="a1-alt"><b>${s.alt.label}：</b><br>想：${s.alt.think}<br><b>结果：</b>${s.alt.result}</div>` : ""}` : ""}
        </div>`;
        st.querySelectorAll("button[data-k]").forEach(b => b.addEventListener("click", () => { if (answered[i] === undefined) { answered[i] = +b.dataset.k; render(); } }));
        const t = st.querySelector(".a1-altt"); if (t) t.addEventListener("change", () => { showAlt = t.checked; render(); });
        next.disabled = answered[i] === undefined;
      } else {
        const rows = [];
        if (s.think) rows.push(`<div class="a1-row"><span class="a1-ph" style="background:${PH.think[1]}">想</span>${s.think}</div>`);
        if (s.tool) rows.push(`<div class="a1-row"><span class="a1-ph" style="background:${PH.act[1]};color:#fff">做</span>调用工具<pre>${esc(s.tool)}</pre></div>`);
        if (s.obs) rows.push(`<div class="a1-row a1-obs"><span class="a1-ph" style="background:${PH.see[1]}">看</span>工具返回<pre>${esc(s.obs)}</pre></div>`);
        if (s.tell) rows.push(`<div class="a1-row"><span class="a1-ph" style="background:${PH.tell[1]}">告诉你</span>${s.tell}</div>`);
        if (s.end) rows.push(`<p class="cite">回放结束。注意第 8 步的报错和第 12 步的核对：前者是它自己发现并修好的，后者是任务说明要求它做的。</p>`);
        st.innerHTML = `<div class="a1-card">${rows.join("")}</div>`;
        next.disabled = i === STEPS.length - 1;
      }
      host.querySelector(".a1-prev").disabled = i === 0;
    }
    function esc(t) { return t.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
    host.querySelector(".a1-next").addEventListener("click", () => { if (i < STEPS.length - 1) { i++; showAlt = false; render(); } });
    host.querySelector(".a1-prev").addEventListener("click", () => { if (i > 0) { i--; render(); } });
    host.querySelector(".a1-reset").addEventListener("click", () => { i = 0; answered = {}; showAlt = false; render(); });
    render();
  };
})();
