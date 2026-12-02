/* A4 委派单：选人数 + 写委派单四要素 → 派出去 → 看典型失败
   四要素来自 Anthropic《How we built our multi-agent research system》（2025-06-13）：
   目标、输出格式、可用工具与来源、清晰的任务边界；人手按任务难度配置。 */
(function () {
  const EL = [
    { k: "goal", t: "目标", a: "研究一下 LLM 自动评分。", b: "调研 2026 年公开发表的、用大语言模型给学生作文或写作任务评分的实证研究。",
      fail: "1 号从 2019 年的 BERT 评分模型讲起，2026 年的研究只占三分之一；有两篇讲的是给机器翻译打分，和学生作业无关。" },
    { k: "format", t: "输出格式", a: "（不写）", b: "交回一张表：论文、年份、样本量、评分对象、与人工评分的一致性指标（如 QWK、r）、链接。",
      fail: "三份结果一份是表格、一份是大段文字、一份是要点列表，指标有的写 QWK、有的写「效果较好」。汇总时你得花 20 分钟手工对齐。" },
    { k: "source", t: "工具与来源", a: "（不写）", b: "只用 arXiv 和期刊官网；每条结论附原文链接；查不到就写「未找到」，不要推测。",
      fail: "结果里有 2 条结论来自博客转述，1 篇论文标题在 arXiv 和期刊网站上都搜不到。你得逐条核实。" },
    { k: "bound", t: "任务边界", a: "（不写）", b: "只管作文与写作任务；短答题归 2 号，编程作业归 3 号；只交表格，不写综述正文。",
      fail: "1 号和 2 号都查了作文评分，6 篇重复；编程作业没人查。1 号还顺手写了一段 800 字的综述，和你的观点不一致。" }
  ];
  const TEAM = {
    1: { label: "1 个", note: "一个智能体覆盖三个方向。任务不算大时可以接受，但三个方向的材料挤在一个上下文里，后面的方向容易做得粗。按 Anthropic 的经验，直接对比类任务配 2 到 4 个子智能体。", cost: 1, ok: "partial" },
    3: { label: "3 个", note: "三个方向各一人，与任务结构一致。", cost: 3.4, ok: "yes" },
    10: { label: "10 个", note: "方向只有 3 个，另外 7 个没有清楚的分工，只能把同一方向再切碎，重复和遗漏都会增加。", cost: 10.5, ok: "no" },
    50: { label: "50 个", note: "Anthropic 的复盘里，早期版本就犯过这个错：为一个简单问题派出 50 个子智能体，彼此用过多的进度更新互相干扰。", cost: 48, ok: "no" }
  };

  window.CourseApps["brief"] = function (host) {
    let team = null, pick = {}, ran = false;
    const st = document.createElement("style");
    st.textContent = `.a4-sec{margin:10px 0}.a4-sec h4{margin:0 0 6px;font-size:15px}
      .a4-ch{display:grid;gap:6px}@media(min-width:700px){.a4-ch{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
      .a4-ch button,.a4-team button{text-align:left;border:1px solid var(--line);background:var(--bg);color:var(--text);padding:8px 10px;border-radius:8px;cursor:pointer;font-size:14.5px;line-height:1.45}
      .a4-ch button[aria-pressed=true],.a4-team button[aria-pressed=true]{border-color:var(--accent);outline:2px solid var(--hl)}
      .a4-team{display:flex;gap:6px;flex-wrap:wrap}
      .a4-out{margin-top:12px;border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:var(--bg)}
      .a4-out li{margin:6px 0}.a4-bar{height:10px;border-radius:5px;background:var(--surface-2);overflow:hidden;margin:4px 0}.a4-bar i{display:block;height:100%;background:var(--warn-c)}
      .a4-good{color:var(--ok);font-weight:650}.a4-bad{color:var(--bad);font-weight:650}`;
    host.appendChild(st);
    const box = document.createElement("div"); host.appendChild(box);

    function render() {
      box.innerHTML = `<p style="margin-top:0"><b>任务：</b>调研「2026 年 LLM 自动评分研究现状」，覆盖三个方向：作文与写作、短答题、编程作业。你是主智能体，负责派人和最后汇总。</p>
        <div class="a4-sec"><h4>第一步：派几个子智能体？</h4><div class="a4-team">${Object.entries(TEAM).map(([n, v]) => `<button type="button" data-team="${n}" aria-pressed="${team == n}">${v.label}</button>`).join("")}</div></div>
        <div class="a4-sec"><h4>第二步：给 1 号写委派单（其他人照同样的格式写）</h4>
        ${EL.map(e => `<div style="margin:8px 0"><div style="font-size:13.5px;font-weight:650;margin-bottom:4px">${e.t}</div><div class="a4-ch">
          <button type="button" data-el="${e.k}" data-v="a" aria-pressed="${pick[e.k] === "a"}">${e.a}</button>
          <button type="button" data-el="${e.k}" data-v="b" aria-pressed="${pick[e.k] === "b"}">${e.b}</button></div></div>`).join("")}</div>
        <div class="row"><button class="btn a4-go" type="button" ${team && EL.every(e => pick[e.k]) ? "" : "disabled"}>派出去</button>
          <button class="btn ghost a4-reset" type="button">重来</button><span class="cite">四项都选好、人数定好才能派</span></div>
        <div class="a4-res"></div>`;
      box.querySelectorAll("[data-team]").forEach(b => b.addEventListener("click", () => { team = b.dataset.team; ran = false; render(); }));
      box.querySelectorAll("[data-el]").forEach(b => b.addEventListener("click", () => { pick[b.dataset.el] = b.dataset.v; ran = false; render(); }));
      box.querySelector(".a4-reset").addEventListener("click", () => { team = null; pick = {}; ran = false; render(); });
      box.querySelector(".a4-go").addEventListener("click", () => { ran = true; render(); });
      if (ran) result(box.querySelector(".a4-res"));
    }

    function result(el) {
      const t = TEAM[team];
      const fails = EL.filter(e => pick[e.k] === "a");
      const multi = +team > 1;
      const items = [];
      fails.forEach(e => { if (e.k === "bound" && !multi) items.push(`<li><b>${e.t}缺失：</b>只派了 1 个人，不会互相重复；但它也不知道「不写综述正文」，交回来一段你没要的综述。</li>`); else items.push(`<li><b>${e.t}缺失：</b>${e.fail}</li>`); });
      const perfect = fails.length === 0 && t.ok === "yes";
      const brief = EL.map(e => `${e.t}：${pick[e.k] === "b" ? e.b : "（未写）"}`).join("\n");
      el.innerHTML = `<div class="a4-out">
        <div class="${perfect ? "a4-good" : "a4-bad"}">${perfect ? "无重复、无遗漏，三张表格式一致，可以直接汇总。" : "结果交回来了，但有问题："}</div>
        <ul><li><b>人数（${t.label}）：</b>${t.note}</li>${items.join("")}</ul>
        <div style="font-size:13.5px">这次的 token 用量（相对于 1 个智能体，示意）：<b>约 ${t.cost} 倍</b></div><div class="a4-bar"><i style="width:${Math.min(100, t.cost * 2)}%"></i></div>
        <div class="cite">Anthropic 报告：单个智能体约耗普通对话 4 倍的 token，多智能体系统约 15 倍。倍数为示意，实际取决于任务。</div>
        <div style="margin-top:10px;font-size:13.5px;font-weight:650">你写给 1 号的委派单：</div><pre><code></code></pre></div>`;
      el.querySelector("code").textContent = brief;
    }
    render();
  };
})();
