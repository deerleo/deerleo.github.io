/* A5 系统装配台：勾选与填写 → 实时体检 → 生成 CLAUDE.md 与文件夹结构 */
(function () {
  const DATA_RULES = [
    ["ro", "data/ 下的原始数据只读，任何情况下不修改、不删除、不覆盖", true, "第 5 讲"],
    ["pii", "学生姓名、学号以外的身份信息（身份证号、手机号）不进入对话：先用脚本脱敏，或只读列名和前 3 行再写脚本处理", true, "第 5 讲"],
    ["demo", "不向模型提供学生的性别、生源地、民族等信息用于评分或反馈", true, "arXiv 2609.16993：模型会因人口学线索改变评分与反馈"],
    ["out", "产出一律写到 out/，文件名带日期，不覆盖已有文件", true, ""],
    ["nopkg", "不安装任何软件包；需要时先说明原因，等我同意", true, "第 5 讲踩过的坑"],
    ["names", "报告与对话中只用学号指代学生，不出现姓名", false, ""]
  ];
  const CHECKPOINTS = [
    ["unknown", "数据里出现规则没覆盖的取值或情况（如「免考」）", true],
    ["score", "任何分数的调整", true],
    ["include", "文献纳入或排除的最终决定", true],
    ["send", "任何要发给学生、同事或提交给学校的文字", true],
    ["delete", "删除或覆盖任何文件", true],
    ["each", "每一步操作开始前都等我确认", false],
    ["read", "每读一个文件都等我确认", false]
  ];
  const CAPS = [
    ["grade-report", "Skill", "期末成绩分析（第 6 讲）", true],
    ["lit-screener", "子智能体", "文献初筛，只读（第 7 讲）", true],
    ["lit-checker", "子智能体", "文献初筛复核，只读（第 7 讲）", true],
    ["reviewer", "子智能体", "复核 Skill 的交付物（第 7 讲）", true]
  ];
  const ROUTINE = [
    ["周一", "新到的成绩表 → grade-report；结果交 reviewer 复核", true],
    ["周一", "data/ 里的本周新文献 → lit-screener 初筛 + lit-checker 复核，不一致交我决定", true],
    ["周五", "本周评教或作业反馈 → 按我的归纳 Skill 处理", false],
    ["每次", "任务结束后，在 logs/ 本周文件里追加一行流水账", true]
  ];

  window.CourseApps["system"] = function (host) {
    const KEY = "a5-system";
    const def = { purpose: "《管理统计学》课程教学与 LLM 自动评分文献追踪的工作台。", writing: true,
      data: Object.fromEntries(DATA_RULES.map(r => [r[0], r[2]])), cp: Object.fromEntries(CHECKPOINTS.map(r => [r[0], r[2]])),
      caps: Object.fromEntries(CAPS.map(r => [r[0], r[3]])), extraCaps: "", routine: Object.fromEntries(ROUTINE.map((r, i) => [i, r[2]])), extraRoutine: "" };
    let d = Object.assign({}, def, window.CourseStore.get(KEY, {}));
    let view = "edit";
    const st = document.createElement("style");
    st.textContent = `.a5-grid{display:grid;gap:14px}@media(min-width:900px){.a5-grid{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)}}
      .a5 fieldset{border:1px solid var(--line);border-radius:10px;margin:0 0 12px;padding:8px 12px 10px}
      .a5 legend{font-weight:700;font-size:14.5px;padding:0 6px}
      .a5 label.ck{display:flex;gap:8px;align-items:flex-start;margin:6px 0;font-size:14.5px;line-height:1.5}
      .a5 label.ck input{margin-top:4px;flex:none;width:16px;height:16px}
      .a5 label.ck small{color:var(--muted);display:block;font-size:12px}
      .a5-health li{list-style:none;margin:6px 0;padding:6px 10px;border-radius:6px;font-size:14px}
      .a5-health ul{padding:0;margin:0}.a5-health .err{background:color-mix(in srgb,var(--bad) 16%,transparent)}
      .a5-health .warn{background:color-mix(in srgb,#e0b020 20%,transparent)}.a5-health .ok{background:color-mix(in srgb,var(--ok) 14%,transparent)}
      .a5-tree{font-family:var(--mono);font-size:13px;white-space:pre;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:8px 10px;overflow-x:auto;margin-top:10px}`;
    host.appendChild(st);
    const box = document.createElement("div"); box.className = "a5"; host.appendChild(box);
    const save = () => window.CourseStore.set(KEY, d);

    function health() {
      const r = []; const add = (l, m) => r.push([l, m]);
      if (!d.data.ro) add("err", "没有「原始数据只读」：一次误操作就可能改掉学生成绩原表。");
      if (!d.data.pii) add("err", "没有身份信息的处理规则：智能体读过的内容会发给模型服务商。");
      if (!d.data.demo) add("warn", "没有限制人口学信息：研究显示模型会因这类线索改变评分和反馈。");
      const ncp = CHECKPOINTS.filter(c => d.cp[c[0]]).length;
      if (ncp === 0) add("err", "没有任何检查点：所有决定都由它自己做。");
      if (d.cp.each || d.cp.read) add("warn", "「每一步 / 每读一个文件都等我确认」会让你一直守在屏幕前，省不下时间。检查点放在会出错、出错代价大的地方。");
      if (!d.cp.unknown) add("warn", "没有「规则未覆盖的情况先问我」：第 6 讲的「免考」就是这种情况。");
      if (!d.cp.score) add("warn", "分数调整没有列为检查点。");
      if (!d.routine[3]) add("warn", "没有记流水账：四周后你将无法判断它到底省了多少时间。");
      const nr = Object.values(d.routine).filter(Boolean).length + (d.extraRoutine.trim() ? 1 : 0);
      if (nr === 0) add("err", "没有任何每周例行：没有固定要做的事，工作台很快会被遗忘。");
      if (!d.purpose.trim()) add("warn", "写一句这个工作台是做什么的，智能体会据此判断什么请求不归它管。");
      if (!r.length) add("ok", "规则、检查点、例行与流水账都齐了。");
      return r;
    }

    function claudeMd() {
      const L = [];
      L.push("# 工作台规则", "", d.purpose.trim(), "", "## 数据与隐私（所有任务都必须遵守）");
      DATA_RULES.forEach(([k, t]) => d.data[k] && L.push("- " + t));
      L.push("", "## 必须停下来由我决定的事", "遇到以下情况，把情况原样告诉我，等我答复后再继续：");
      CHECKPOINTS.forEach(([k, t]) => d.cp[k] && L.push("- " + t));
      L.push("- 任何「交付前检查」核对不上的情况");
      if (d.writing) L.push("", "## 写作", "- 不替我撰写将以我的名义发表或提交的段落；修改我的文字时，列出改动处。");
      L.push("", "## 已有的能力");
      CAPS.forEach(([k, type, desc]) => d.caps[k] && L.push(`- ${type} \`${k}\`：${desc}`));
      d.extraCaps.split("\n").map(x => x.trim()).filter(Boolean).forEach(x => L.push("- " + x));
      L.push("- 读材料的子智能体只读；所有文件只由主对话写入。");
      L.push("", "## 每周例行");
      ROUTINE.forEach(([day, t], i) => d.routine[i] && L.push(`- ${day}：${t}`));
      d.extraRoutine.split("\n").map(x => x.trim()).filter(Boolean).forEach(x => L.push("- " + x));
      if (d.routine[3]) {
        L.push("", "## 流水账格式", "logs/ 下每周一个文件，文件名如 2026-W50.md，每个任务追加一行：", "",
          "| 日期 | 任务 | 以前手工用时 | 我花的时间（含检查） | 发现的错误 | 改了哪条规则 |", "|---|---|---|---|---|---|", "",
          "「以前手工用时」和「我花的时间」由我填写，你留空，不要估算。");
      }
      L.push("", "## 目录", "- data/：原始数据（只读）", "- out/：产出", "- logs/：流水账", "- prompts/：任务说明", "- scripts/：计算脚本", "- .claude/skills/、.claude/agents/：Skill 与子智能体");
      return L.join("\n") + "\n";
    }

    function tree() {
      const caps = CAPS.filter(c => d.caps[c[0]]);
      const sk = caps.filter(c => c[1] === "Skill").map(c => c[0]);
      const ag = caps.filter(c => c[1] !== "Skill").map(c => c[0] + ".md");
      return ["my-lab/", "├── CLAUDE.md            ← 今晚生成", "├── data/                ← 只读", "├── out/", "├── logs/", "├── prompts/", "├── scripts/", "└── .claude/",
        "    ├── skills/", ...sk.map((s, i) => `    │   ${i === sk.length - 1 ? "└" : "├"}── ${s}/SKILL.md`), "    └── agents/", ...ag.map((a, i) => `        ${i === ag.length - 1 ? "└" : "├"}── ${a}`)].join("\n");
    }

    function ck(group, k, label, note) {
      return `<label class="ck"><input type="checkbox" data-g="${group}" data-k="${k}" ${d[group][k] ? "checked" : ""}><span>${label}${note ? `<small>${note}</small>` : ""}</span></label>`;
    }

    function render() {
      if (view === "md") {
        const md = claudeMd();
        box.innerHTML = `<p style="margin-top:0">保存为 <code>my-lab/CLAUDE.md</code>（和 data/ 并列）。用 Codex 时，再复制一份命名为 <code>AGENTS.md</code>。</p><pre><code class="a5-md"></code></pre>
          <div class="row"><button class="btn a5-dl" type="button">下载 CLAUDE.md</button><button class="btn ghost a5-cp" type="button">复制全文</button><button class="btn ghost a5-back" type="button">返回修改</button></div>`;
        box.querySelector(".a5-md").textContent = md;
        box.querySelector(".a5-dl").addEventListener("click", () => {
          const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" })); a.download = "CLAUDE.md";
          document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
        });
        box.querySelector(".a5-cp").addEventListener("click", e => {
          const b = e.target; const ok = () => { b.textContent = "已复制"; setTimeout(() => b.textContent = "复制全文", 1400); };
          if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(md).then(ok);
          else { const ta = document.createElement("textarea"); ta.value = md; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); ok(); }
        });
        box.querySelector(".a5-back").addEventListener("click", () => { view = "edit"; render(); });
        return;
      }
      box.innerHTML = `<div class="a5-grid"><div>
        <fieldset><legend>1 这个工作台做什么</legend><input type="text" class="a5-purpose"></fieldset>
        <fieldset><legend>2 数据与隐私</legend>${DATA_RULES.map(r => ck("data", r[0], r[1], r[3])).join("")}</fieldset>
        <fieldset><legend>3 必须由我决定的事</legend>${CHECKPOINTS.map(r => ck("cp", r[0], r[1])).join("")}
          <label class="ck"><input type="checkbox" class="a5-writing" ${d.writing ? "checked" : ""}><span>不替我撰写将以我的名义发表或提交的段落</span></label></fieldset>
        <fieldset><legend>4 已有的 Skill 与帮手</legend>${CAPS.map(r => ck("caps", r[0], `${r[1]} <code>${r[0]}</code>`, r[2])).join("")}
          <label class="field"><span>你自己的 <small>一行一个，例如：Skill paper-first-review：课程论文初评</small></span><textarea class="a5-extra-caps" rows="2"></textarea></label></fieldset>
        <fieldset><legend>5 每周例行</legend>${ROUTINE.map((r, i) => ck("routine", i, `${r[0]}：${r[1]}`)).join("")}
          <label class="field"><span>你自己的 <small>一行一条，例如：周三：本周实验报告 → 初评 Skill → reviewer</small></span><textarea class="a5-extra-rt" rows="2"></textarea></label></fieldset>
        </div><div><div class="a5-health" aria-live="polite"></div><div class="a5-tree"></div>
        <div class="row" style="margin-top:10px"><button class="btn a5-gen" type="button">生成 CLAUDE.md</button><button class="btn ghost a5-reset" type="button">恢复默认</button></div></div></div>`;
      const pf = box.querySelector(".a5-purpose"); pf.value = d.purpose; pf.addEventListener("input", () => { d.purpose = pf.value; save(); side(); });
      const ec = box.querySelector(".a5-extra-caps"); ec.value = d.extraCaps; ec.addEventListener("input", () => { d.extraCaps = ec.value; save(); });
      const er = box.querySelector(".a5-extra-rt"); er.value = d.extraRoutine; er.addEventListener("input", () => { d.extraRoutine = er.value; save(); side(); });
      box.querySelector(".a5-writing").addEventListener("change", e => { d.writing = e.target.checked; save(); });
      box.querySelectorAll("input[data-g]").forEach(c => c.addEventListener("change", () => { d[c.dataset.g][c.dataset.k] = c.checked; save(); side(); }));
      box.querySelector(".a5-gen").addEventListener("click", () => { view = "md"; render(); });
      box.querySelector(".a5-reset").addEventListener("click", () => { if (confirm("恢复默认设置？")) { d = JSON.parse(JSON.stringify(def)); save(); render(); } });
      side();
    }
    function side() {
      const h = health();
      const n = { err: h.filter(x => x[0] === "err").length, warn: h.filter(x => x[0] === "warn").length };
      box.querySelector(".a5-health").innerHTML = `<div style="font-weight:700;margin-bottom:6px">体检：${n.err ? `❌ ${n.err} 处必须补` : "✅ 没有必须补的"}　${n.warn ? `⚠️ ${n.warn} 处建议` : ""}</div><ul>${h.map(([l, m]) => `<li class="${l}">${m}</li>`).join("")}</ul>
        <div class="cite" style="margin-top:6px">CLAUDE.md 约 ${claudeMd().split("\n").length} 行。它每次启动都会被读，越短越好。</div>`;
      box.querySelector(".a5-tree").textContent = tree();
    }
    render();
  };
})();
