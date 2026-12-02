/* A3 分诊台：这件事该不该上多智能体。10 个教研场景，5 种做法，选后给依据；最后给出「拆太多 / 拆太少」倾向 */
(function () {
  const OPTS = [
    ["none", "不需要智能体", "一个脚本、一个 Excel 公式，或者你自己两分钟就做完"],
    ["single", "单个智能体", "一个对话从头做到尾"],
    ["skill", "单个智能体 + Skill", "反复做的固定流程，写成说明书"],
    ["parallel", "分头读", "多个只读子智能体分头读材料，主对话汇总"],
    ["review", "加干净的复核员", "做完之后，交给一个看不到过程的子智能体检查"]
  ];
  const RANK = { none: 0, single: 1, skill: 1, parallel: 2, review: 2 };
  const S = [
    { q: "每学期 6 个班的期末成绩分析，学院规则固定，每次只是换一张表。", best: "skill", ok: ["none"],
      why: "规则固定、反复发生，最适合写成 Skill，计算部分放进 Skill 自带的脚本。愿意写一个脚本自己跑，也完全可以。拆成多个智能体只会多花钱：6 张表彼此独立，但每张都很小，一个智能体逐张处理就够。" },
    { q: "申报书截稿前，要对 200 篇文献的摘要按 3 条标准初筛。", best: "parallel", ok: ["review"],
      why: "材料多、彼此独立、只需要读，正是 Anthropic 所说「可以大量并行」的研究类任务。分头读能让每个筛选员的上下文里标准始终醒目。结果最好再配一个复核员抽查。" },
    { q: "写申报书的「研究内容」部分，五个子问题层层递进。", best: "single", ok: ["skill"],
      why: "顺序型任务：后一个子问题要接住前一个的结论。Google 的 180 种配置对照中，顺序型任务上所有多智能体变体都下降了 39% 到 70%。Cognition 的 Flappy Bird 例子也是这个道理：分头写的部分拼不到一起。" },
    { q: "课程论文初评已经由你的 Skill 完成，但你担心它系统性地打分偏高。", best: "review", ok: [],
      why: "需要独立的检查。手写试卷批改研究里 AI 平均偏高 0.68 分；生成者自己复查，依据还是它原来的理解。干净上下文的复核员只看评分表、原文和分数，更容易发现偏差。" },
    { q: "把 30 个格式完全相同的 Excel 文件合并成一个总表。", best: "none", ok: ["single"],
      why: "规则唯一、结果确定，一段脚本就够。可以让智能体帮你写这段脚本，但不需要它来逐个处理文件，更不需要多个智能体。" },
    { q: "让三个 AI 在同一个对话里分别扮演初审、外审和主编，讨论你的申报书。", best: "review", ok: ["single"],
      why: "同一个上下文里的角色扮演并不独立：第一个角色接受的错误，后面的角色会当作前提。要独立意见，就用一个看不到前面讨论的复核员；要多视角，就分别开干净的子智能体，让主对话汇总。" },
    { q: "调研 5 个国家的高校 AI 使用政策，每个国家写一页摘要。", best: "parallel", ok: ["single"],
      why: "5 个子任务彼此独立，可以分头读、分头查。但最后把 5 页合成一份报告的，应该只有主对话一个，否则格式和口径对不上。任务不大时单个智能体逐个做也行，只是更慢。" },
    { q: "回复一封学生邮件，对方问第 8 周作业的截止时间。", best: "none", ok: ["single"],
      why: "你自己 30 秒的事。很多事用不着智能体；工具链越长，出错的地方越多。" },
    { q: "修改一份 5000 行的教学平台代码，加一个导出成绩的功能。", best: "single", ok: ["review"],
      why: "写代码是「写」为主的任务。Anthropic 指出大多数编程任务真正可并行的部分比研究少；Cognition 2026 年的复盘说多个智能体同时写同一份代码仍然不可靠。可以加一个只读的复核员审改动。" },
    { q: "60 份实验报告按同一张评分表打分，再抽查评分是否一致。", best: "parallel", ok: ["review", "skill"],
      why: "60 份报告彼此独立，分头读能避免一个上下文里装下 60 份报告后标准逐渐走样；评分表写成 Skill 给每个筛选员用；最后配一个复核员抽查，尤其抽满分卷和及格线附近的卷子。" }
  ];

  window.CourseApps["triage"] = function (host) {
    let i = 0, ans = {};
    const st = document.createElement("style");
    st.textContent = `.a3-q{font-size:18px;font-weight:650;margin:6px 0 10px}.a3-opts{display:grid;gap:6px}
      .a3-opts button{text-align:left;border:1px solid var(--line);background:var(--bg);color:var(--text);padding:9px 12px;border-radius:8px;cursor:pointer;font-size:15px;line-height:1.45}
      .a3-opts button small{display:block;color:var(--muted);font-size:12.5px}
      .a3-opts button.best{border-color:var(--ok);background:color-mix(in srgb,var(--ok) 16%,var(--bg))}
      .a3-opts button.okish{border-color:#c9a23a;background:color-mix(in srgb,#e0b020 14%,var(--bg))}
      .a3-opts button.mine:not(.best):not(.okish){border-color:var(--bad);background:color-mix(in srgb,var(--bad) 12%,var(--bg))}
      .a3-why{margin-top:10px;font-size:15px;border-top:1px dashed var(--line);padding-top:8px}
      .a3-prog{display:flex;gap:4px;margin:8px 0}.a3-prog span{flex:1;height:6px;border-radius:3px;background:var(--surface-2)}
      .a3-prog span.g{background:var(--ok)}.a3-prog span.y{background:#e0b020}.a3-prog span.r{background:var(--bad)}.a3-prog span.c{outline:2px solid var(--text)}
      .slide .a3-q{font-size:20px}`;
    host.appendChild(st);
    const box = document.createElement("div"); host.appendChild(box);
    function grade(k) { const a = ans[k]; if (!a) return ""; return a === S[k].best ? "g" : (S[k].ok.includes(a) ? "y" : "r"); }
    function render() {
      const done = Object.keys(ans).length;
      if (i >= S.length) return summary();
      const s = S[i], a = ans[i];
      box.innerHTML = `<div class="row" style="justify-content:space-between"><span class="pill">第 ${i + 1} / ${S.length} 题</span><span class="cite">已答 ${done} 题</span></div>
        <div class="a3-prog">${S.map((_, k) => `<span class="${grade(k)} ${k === i ? "c" : ""}"></span>`).join("")}</div>
        <div class="a3-q">${s.q}</div>
        <div class="a3-opts">${OPTS.map(([k, t, d]) => `<button type="button" data-k="${k}" class="${a ? (k === s.best ? "best" : s.ok.includes(k) ? "okish" : "") + (k === a ? " mine" : "") : ""}">${t}<small>${d}</small></button>`).join("")}</div>
        ${a ? `<div class="a3-why"><b>${a === s.best ? "推荐做法 ✓" : s.ok.includes(a) ? "也说得通" : "推荐的是「" + OPTS.find(o => o[0] === s.best)[1] + "」"}</b>　${s.why}</div>` : ""}
        <div class="row" style="margin-top:12px"><button class="btn ghost a3-prev" type="button" ${i === 0 ? "disabled" : ""}>上一题</button>
          <button class="btn a3-next" type="button" ${a ? "" : "disabled"}>${i === S.length - 1 ? "看结果" : "下一题"}</button></div>`;
      box.querySelectorAll("button[data-k]").forEach(b => b.addEventListener("click", () => { if (!ans[i]) { ans[i] = b.dataset.k; render(); } }));
      box.querySelector(".a3-prev").addEventListener("click", () => { i--; render(); });
      box.querySelector(".a3-next").addEventListener("click", () => { i++; render(); });
    }
    function summary() {
      let best = 0, ok = 0, over = 0, under = 0;
      S.forEach((s, k) => {
        const a = ans[k]; if (!a) return;
        if (a === s.best) best++; else if (s.ok.includes(a)) ok++;
        if (a !== s.best && !s.ok.includes(a)) { if (RANK[a] > RANK[s.best]) over++; else if (RANK[a] < RANK[s.best]) under++; }
      });
      const tend = over > under ? "你倾向于<b>拆得太多</b>：多智能体每次都要多花 token，而且顺序型任务拆开反而变差。先问自己「这些材料彼此独立吗」。"
        : under > over ? "你倾向于<b>拆得太少</b>：材料多且独立时，分头读能让每个筛选员的上下文更干净；交出去的结果，值得配一个独立复核员。"
        : "拆多拆少没有明显偏向。";
      box.innerHTML = `<div class="a3-q">推荐做法 ${best} 题，也说得通 ${ok} 题，共 ${S.length} 题。</div>
        <div class="a3-prog">${S.map((_, k) => `<span class="${grade(k)}"></span>`).join("")}</div>
        <p>${tend}</p>
        <p class="cite">依据：Anthropic 多智能体研究系统复盘（2025-06）、Google Research 智能体系统扩展研究（2026-01）、Cognition 两篇复盘（2025-06、2026-04）、AlGhamdi 手写试卷批改研究（arXiv 2611.13217）。</p>
        <p>直播时：把你的得分打在聊天区，例如「8+1」表示 8 题推荐、1 题说得通。</p>
        <div class="row"><button class="btn ghost a3-review" type="button">回看第 1 题</button><button class="btn a3-reset" type="button">重新做</button></div>`;
      box.querySelector(".a3-review").addEventListener("click", () => { i = 0; render(); });
      box.querySelector(".a3-reset").addEventListener("click", () => { i = 0; ans = {}; render(); });
    }
    render();
  };
})();
