/* A2 Skill 契约工坊：填契约 → 规范检查 → 触发测试 → 生成 SKILL.md
   检查规则来源：agentskills.io/specification（name/description 约束、正文 <5000 tokens、<500 行建议）
   触发测试为关键词重叠的粗略模拟，真实是否加载由模型判断。 */
(function () {
  const PRESETS = {
    "grade-report": {
      label: "成绩分析（第 5 讲）", title: "期末成绩分析",
      name: "grade-report",
      description: "按学院规则分析课程期末成绩表，计算总评、统计人数与不及格人数，生成成绩分析报告。用户提到成绩分析、期末成绩、总评、不及格统计、某个班考得怎么样，或给出成绩表 CSV 文件时使用。",
      input: "成绩表 CSV 文件路径：$ARGUMENTS（没有给路径就先问用户）。\n表中需要能找到学号、平时、期中、期末四类列；列名可能不同（如「平时成绩」「期末考试」），编码可能是 UTF-8 或 GBK。",
      steps: "只读文件前 5 行，确认编码和列名对应关系，把对应关系告诉用户确认\n运行 python3 .claude/skills/grade-report/scripts/grade.py <文件> --cols <平时列>,<期中列>,<期末列> --out out（Windows 上用 python）\n脚本退出码为 2 时，把它列出的未覆盖取值原样告诉用户，问清处理方式后用 --defer 参数重跑，不要自己决定\n计算规则：总评 = 平时×30% + 期中×20% + 期末×50%；期末「缺考」按 0 分计入；「缓考」不计入统计；空值或不在 0-100 标「待核」；学号重复只留一条\n根据脚本输出写报告说明，判断性语句标「待教师确认」",
      output: "out/<文件名>_报告.html 与 out/<文件名>_明细.csv\n对话中报告四个数：统计人数、缺考人数、平均总评、不及格人数",
      stop: "列名对应不上，或缺少平时、期中、期末中的任何一列",
      checks: "统计人数 + 不计入人数 + 待核人数 + 重复行数 = 原始行数\n报告中只出现学号，不出现姓名",
      triggers: [["帮我看看 2 班期末考得怎么样", 1], ["分析一下这份成绩表 data/3班.csv", 1], ["这学期不及格的有多少人，总评平均多少", 1], ["帮我写一份期末考试的试卷", 0], ["给学生写一段期末评语", 0], ["整理一下教研室会议记录", 0]]
    },
    "paper-first-review": {
      label: "课程论文初评", title: "课程论文初评",
      name: "paper-first-review",
      description: "按课程评分表对学生课程论文做初评，给出分项分数、扣分依据和修改建议。用户提到论文初评、课程论文打分、批改论文，或给出论文 docx/pdf/md 与评分表时使用。",
      input: "论文文件路径和评分表路径：$ARGUMENTS。\n评分表须含评分项、分值、各档描述；没有评分表就停下来要。",
      steps: "先读评分表，复述每个评分项及满分\n通读论文，按评分项逐项给分，每项引用论文原文作为依据（引用不超过两句）\n汇总总分，写 3 条最重要的修改建议\n标出需要教师复核的段落",
      output: "out/论文初评_<学生学号>.md：分项分数表、依据、建议、待复核清单",
      stop: "论文字数不足评分表要求的一半\n参考文献缺失或无法核实来源",
      checks: "分项分数之和等于总分\n每个扣分项都有原文引用作为依据",
      triggers: [["帮我初评一下这篇课程论文", 1], ["按评分表给这几篇论文打分", 1], ["批改论文，给修改建议", 1], ["帮我写一篇论文的引言", 0], ["查一下这篇论文的引用格式", 0], ["分析期末成绩", 0]]
    },
    "proposal-format-check": {
      label: "申报书形式审查", title: "申报书形式审查",
      name: "proposal-format-check",
      description: "对课题申报书做形式审查：字数、章节是否齐全、参考文献格式、预算表合计，输出问题清单。用户提到申报书检查、形式审查、查格式，或给出申报书 docx/md 文件时使用。",
      input: "申报书文件路径：$ARGUMENTS。\n申报类别（如校级、省级）的格式要求文件放在 references/ 下；用户没说类别就先问。",
      steps: "确认申报类别，读取对应的格式要求\n逐章检查是否齐全、字数是否在要求范围内\n检查参考文献格式，列出不规范的条目\n预算表逐行加总，与合计栏比对",
      output: "out/形式审查_<文件名>.md：问题清单（位置、问题、依据条款），不改动原文件",
      stop: "找不到对应申报类别的格式要求\n需要改动研究内容本身才能满足要求时",
      checks: "问题清单中每条都标注了所在章节或页码\n预算合计由脚本或逐行计算核对，不凭目测",
      triggers: [["帮我查一下申报书格式有没有问题", 1], ["形式审查这份省级课题申报书", 1], ["预算表合计对不对", 1], ["帮我写申报书的研究意义", 0], ["推荐几个申报方向", 0], ["整理会议纪要", 0]]
    },
    "meeting-minutes": {
      label: "会议纪要", title: "教研室会议纪要",
      name: "meeting-minutes",
      description: "把教研室会议的录音转写稿整理成会议纪要，提取决定事项、待办（负责人、截止日期）和未决问题。用户提到会议纪要、整理会议记录、录音转写，或给出转写稿文件时使用。",
      input: "转写稿文件路径：$ARGUMENTS（txt 或 md）。\n参会人名单可选，放在同目录的 参会人.md。",
      steps: "通读转写稿，按议题分段\n每个议题提取：讨论要点、决定事项、待办\n待办必须有负责人和截止日期，原文没有的标「未明确」\n未达成一致的事项单列为未决问题",
      output: "out/会议纪要_<日期>.md：议题、决定、待办表、未决问题",
      stop: "转写稿中出现人事、评奖等敏感议题时，先问是否写入纪要",
      checks: "每条待办都能在转写稿中找到对应原话\n纪要中的人名都在参会人名单内",
      triggers: [["整理一下今天教研室的会议记录", 1], ["根据这份录音转写写个纪要", 1], ["会上定了哪些待办", 1], ["帮我写会议通知", 0], ["分析学生成绩", 0], ["翻译这段英文", 0]]
    },
    "teaching-calendar": {
      label: "教学日历生成", title: "教学日历生成",
      name: "teaching-calendar",
      description: "根据课程教学大纲和学期校历生成教学日历，排定每周教学内容、作业与考核节点。用户提到教学日历、教学进度表、排课进度，或给出教学大纲与校历文件时使用。",
      input: "教学大纲与校历文件路径：$ARGUMENTS。\n需要知道：总学时、每周课次、法定节假日。",
      steps: "从校历中列出本学期每个上课日，扣除节假日\n按大纲章节和学时分配到各周\n标出作业布置、期中、实验等考核节点\n生成表格并列出调整说明",
      output: "out/教学日历_<课程名>.md 与同名 csv",
      stop: "大纲总学时与可用课次对不上时，列出差额并问如何取舍",
      checks: "排入的总学时等于大纲总学时\n没有任何课排在节假日",
      triggers: [["帮我排一下这学期的教学日历", 1], ["按大纲和校历生成教学进度表", 1], ["每周讲什么排一下", 1], ["帮我写这门课的教学大纲", 0], ["期末成绩分析", 0], ["做一份课件", 0]]
    },
    "feedback-themes": {
      label: "评教意见归纳", title: "评教意见归纳",
      name: "feedback-themes",
      description: "把学生评教意见按事先确定的类别归类，统计各类条数，摘出代表性原话，写成教学反思素材。用户提到评教意见、学生反馈归纳、教学反思，或给出评教意见 CSV 时使用。",
      input: "评教意见 CSV 路径：$ARGUMENTS，需含意见原文列。\n类别说明文件 references/类别说明.md；没有就先按第 5 讲的做法提议类别并停下等确认。",
      steps: "读类别说明\n逐条归类，可多选，写一句依据\n统计各类条数，每类摘 2 条代表性原话\n随机抽 10 条（random 种子 2026）列出编号供教师抽查",
      output: "out/评教归类.csv、out/教学反思素材.md",
      stop: "没有类别说明文件\n意见中出现针对具体个人的投诉或敏感内容",
      checks: "所有意见都有类别，条数合计不少于意见总数\n摘录的原话与 CSV 原文逐字一致",
      triggers: [["把这学期的评教意见归归类", 1], ["学生反馈都说了些什么", 1], ["根据评教写教学反思", 1], ["帮我设计一份评教问卷", 0], ["分析期末成绩", 0], ["整理会议纪要", 0]]
    },
    "blank": { label: "空白", title: "", name: "", description: "", input: "", steps: "", output: "", stop: "", checks: "", triggers: [["", 1], ["", 1], ["", 1], ["", 0], ["", 0], ["", 0]] }
  };
  const VAGUE = /强大|高效|各种|所有|一切|全面|提升效率|智能化|万能/;
  const TRIG = /时使用|时调用|用户提到|当用户|给出|提供.*文件|需要.*时/;

  function estTokens(s) { const zh = (s.match(/[一-鿿]/g) || []).length; return Math.round(zh * 0.7 + (s.length - zh) / 4); }
  function lines(s) { return s.split("\n").map(x => x.trim()).filter(Boolean); }
  function bigrams(s) {
    const out = new Set(); const t = s.replace(/[^一-鿿A-Za-z0-9]+/g, " ");
    t.split(" ").forEach(w => {
      if (/^[A-Za-z0-9]+$/.test(w)) { if (w.length > 2) out.add(w.toLowerCase()); return; }
      for (let i = 0; i < w.length - 1; i++) out.add(w.slice(i, i + 2));
    });
    ["使用", "用户", "提到", "时使", "或给", "给出", "文件", "帮我", "一下", "这份", "这个", "的时", "我看"].forEach(x => out.delete(x));
    return out;
  }

  function lint(d) {
    const r = [];
    const add = (lvl, field, msg) => r.push({ lvl, field, msg });
    if (!d.name) add("err", "name", "name 必填。");
    else {
      if (d.name.length > 64) add("err", "name", "name 最多 64 个字符。");
      if (/[^a-z0-9-]/.test(d.name)) add("err", "name", "name 只能用小写字母、数字和连字符（不能有中文、大写、下划线、空格）。");
      if (/^-|-$/.test(d.name)) add("err", "name", "name 不能以连字符开头或结尾。");
      if (/--/.test(d.name)) add("err", "name", "name 不能包含连续两个连字符。");
      if (!r.some(x => x.field === "name")) add("ok", "name", `name 合规。文件夹也要叫 ${d.name}。`);
    }
    if (!d.description) add("err", "description", "description 必填。");
    else {
      if (d.description.length > 1024) add("err", "description", `description ${d.description.length} 字符，超过规范上限 1024。`);
      if (d.description.length < 40) add("warn", "description", "description 偏短：写清「做什么 + 用户会怎么说 + 会给什么文件」。");
      if (!TRIG.test(d.description)) add("warn", "description", "没看到「什么时候用」：建议加一句「用户提到……或给出……时使用」。");
      if (VAGUE.test(d.description)) add("warn", "description", "有「强大、高效、各种」这类词，它们对判断该不该加载没有帮助。");
      if (!r.some(x => x.field === "description")) add("ok", "description", "description 同时写了做什么和什么时候用。");
    }
    if (!d.input.trim()) add("err", "input", "「要什么」为空：写清输入文件和必须有的字段。");
    else if (!/csv|xlsx|docx|pdf|md|txt|文件|表/i.test(d.input)) add("warn", "input", "输入里没看到文件类型，智能体可能不知道去哪找。");
    else add("ok", "input", "输入写明了文件。");
    if (lines(d.steps).length < 2) add("warn", "steps", "步骤少于两步，多半说明还没想清楚先后顺序。");
    else add("ok", "steps", `步骤 ${lines(d.steps).length} 条。`);
    if (!d.output.trim()) add("err", "output", "「交什么」为空。");
    else if (!/out\/|\/|\.\w{2,4}\b/.test(d.output)) add("warn", "output", "交付物没有写文件路径，下次很难找。");
    else add("ok", "output", "交付物有路径。");
    const st = lines(d.stop);
    if (st.length === 0) add("err", "stop", "「何时停」为空：它会在所有情况下自己做决定。");
    else if (st.length < 2) add("warn", "stop", "「何时停」只有 1 条。想想：交给研究生做，你会叮嘱他遇到什么先来问你？");
    else add("ok", "stop", `「何时停」${st.length} 条。`);
    const ck = lines(d.checks);
    if (ck.length === 0) add("err", "checks", "没有交付前检查。第 5 讲的验收清单可以直接搬进来。");
    else if (!ck.some(c => /\d|核对|一致|抽查|等于|=|对得上|逐字/.test(c))) add("warn", "checks", "检查项里没有可核对的东西（数字、等式、逐字比对），容易流于形式。");
    else add("ok", "checks", "交付前检查可核对。");
    return r;
  }

  function skillMd(d) {
    const bl = (t) => lines(t).map(x => "- " + x).join("\n");
    const ol = (t) => lines(t).map((x, i) => `${i + 1}. ${x}`).join("\n");
    return `---\nname: ${d.name}\ndescription: ${d.description.replace(/\n/g, " ")}\n---\n\n# ${d.title || d.name}\n\n## 输入\n${bl(d.input)}\n\n## 步骤\n${ol(d.steps)}\n\n## 交付\n${bl(d.output)}\n\n## 何时停下来问用户\n以下情况不要自己决定，把情况原样告诉用户，等用户答复后再继续：\n${bl(d.stop)}\n\n## 交付前检查\n全部满足才算完成；有一条不满足，先找原因，不要交付：\n${bl(d.checks)}\n`;
  }

  window.CourseApps["skill"] = function (host) {
    const KEY = "a2-skill";
    let d = Object.assign({ preset: "grade-report" }, PRESETS["grade-report"], window.CourseStore.get(KEY, {}));
    let tab = "form", preds = {};
    host.innerHTML = `<div class="a2">
      <div class="row" style="margin-bottom:8px"><label class="row" style="gap:6px;font-size:14px">从模板开始
        <select class="a2-preset" style="width:auto">${Object.entries(PRESETS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("")}</select></label>
        <span class="cite">内容自动保存在本机浏览器</span></div>
      <div class="a2-tabs row" role="tablist">
        <button class="tb-btn" data-t="form">① 填契约</button><button class="tb-btn" data-t="trig">② 触发测试</button><button class="tb-btn" data-t="md">③ 生成 SKILL.md</button></div>
      <div class="a2-body" style="margin-top:12px"></div></div>`;
    const st = document.createElement("style");
    st.textContent = `.a2-grid{display:grid;gap:14px}@media(min-width:860px){.a2-grid{grid-template-columns:minmax(0,1.4fr) minmax(0,1fr)}}
      .a2-lint li{list-style:none;margin:6px 0;padding:6px 10px;border-radius:6px;font-size:14px}
      .a2-lint ul{padding:0;margin:0}.a2-lint .err{background:color-mix(in srgb,var(--bad) 16%,transparent)}
      .a2-lint .warn{background:color-mix(in srgb,#e0b020 20%,transparent)}.a2-lint .ok{background:color-mix(in srgb,var(--ok) 14%,transparent)}
      .a2-lint li b{font-size:12px;margin-right:6px}
      .a2-budget{font-size:13.5px;border:1px solid var(--line);border-radius:8px;padding:8px 10px;margin-top:10px}
      .a2-budget .bar{height:8px;border-radius:4px;background:var(--surface-2);margin:4px 0 8px;overflow:hidden}.a2-budget .bar i{display:block;height:100%;background:var(--hl)}
      .a2-trig td{vertical-align:middle}.a2-trig input[type=text]{min-width:160px}
      .a2-sum{font-weight:650;margin:8px 0}`;
    host.appendChild(st);
    const sel = host.querySelector(".a2-preset"); sel.value = d.preset in PRESETS ? d.preset : "grade-report";
    const bodyEl = host.querySelector(".a2-body");
    function save() { window.CourseStore.set(KEY, d); }
    sel.addEventListener("change", () => {
      if (!confirm("换模板会覆盖当前填写的内容，继续吗？")) { sel.value = d.preset; return; }
      d = Object.assign({ preset: sel.value }, JSON.parse(JSON.stringify(PRESETS[sel.value]))); preds = {}; save(); render();
    });
    host.querySelectorAll(".a2-tabs button").forEach(b => b.addEventListener("click", () => { tab = b.dataset.t; render(); }));

    const FIELDS = [
      ["name", "name（名字）", "小写字母、数字、连字符，如 grade-report", "input"],
      ["description", "description（描述：做什么 + 什么时候用）", "这一段始终常驻上下文，决定它会不会被想起来", "ta"],
      ["input", "要什么（输入）", "文件、格式、必须有的字段；可用 $ARGUMENTS 接收命令后面的参数", "ta"],
      ["steps", "怎么做（步骤，一行一步）", "", "ta"],
      ["output", "交什么（交付物与路径）", "", "ta"],
      ["stop", "何时停（一行一条）", "哪些情况不许它自己决定", "ta"],
      ["checks", "交付前检查（一行一条）", "第 5 讲的验收清单可以直接搬进来", "ta"]];

    function renderLint(box) {
      const r = lint(d);
      const meta = estTokens(d.name + d.description), md = skillMd(d), bodyT = estTokens(md) - meta;
      const nerr = r.filter(x => x.lvl === "err").length, nwarn = r.filter(x => x.lvl === "warn").length;
      box.innerHTML = `<div class="a2-sum">${nerr ? `❌ ${nerr} 处必须改` : "✅ 没有必须改的"}　${nwarn ? `⚠️ ${nwarn} 处建议改` : ""}</div>
        <ul>${r.map(x => `<li class="${x.lvl}"><b>${{ err: "必须改", warn: "建议", ok: "通过" }[x.lvl]}</b>${x.msg}</li>`).join("")}</ul>
        <div class="a2-budget"><div>平时常驻上下文（名字 + 描述）：约 <b>${meta}</b> tokens<span class="cite">　规范参考约 100</span></div>
          <div class="bar"><i style="width:${Math.min(100, meta / 2)}%"></i></div>
          <div>调用时加载（正文）：约 <b>${bodyT}</b> tokens，${md.split("\n").length} 行<span class="cite">　规范建议 &lt;5000 tokens、&lt;500 行</span></div>
          <div class="bar"><i style="width:${Math.min(100, bodyT / 50)}%"></i></div>
          <div class="cite">token 数为粗略估算（中文按每字 0.7 计）。</div></div>`;
    }

    function render() {
      host.querySelectorAll(".a2-tabs button").forEach(b => b.setAttribute("aria-pressed", b.dataset.t === tab ? "true" : "false"));
      if (tab === "form") {
        bodyEl.innerHTML = `<div class="a2-grid"><div>${FIELDS.map(([k, lab, hint, t]) => `<label class="field"><span>${lab} ${hint ? `<small>${hint}</small>` : ""}</span>
          ${t === "input" ? `<input type="text" data-k="${k}" autocomplete="off" spellcheck="false">` : `<textarea data-k="${k}" rows="${k === "steps" ? 5 : 3}"></textarea>`}</label>`).join("")}</div>
          <div class="a2-lint" aria-live="polite"></div></div>`;
        bodyEl.querySelectorAll("[data-k]").forEach(el => {
          el.value = d[el.dataset.k] || "";
          el.addEventListener("input", () => { d[el.dataset.k] = el.value; save(); renderLint(bodyEl.querySelector(".a2-lint")); });
        });
        renderLint(bodyEl.querySelector(".a2-lint"));
      } else if (tab === "trig") {
        const dg = bigrams(d.name.replace(/-/g, " ") + " " + d.description);
        bodyEl.innerHTML = `<p style="margin-top:0">先在「你的判断」一栏选：这句话<b>应该</b>让它加载这个 Skill 吗？再点「运行模拟」。句子可以改成你学生、同事真实会说的话。</p>
          <div class="tbl"><table class="a2-trig"><thead><tr><th>用户说</th><th>你的判断</th><th>模拟结果</th></tr></thead><tbody>
          ${d.triggers.map((t, i) => `<tr><td><input type="text" data-i="${i}" value="${(t[0] || "").replace(/"/g, "&quot;")}"></td>
            <td><select data-p="${i}" style="width:auto"><option value="">—</option><option value="1">应该触发</option><option value="0">不该触发</option></select></td>
            <td class="a2-res" data-r="${i}"></td></tr>`).join("")}</tbody></table></div>
          <div class="row"><button class="btn a2-run" type="button">运行模拟</button><span class="cite">模拟方法：用户的话与 name、description 共有的词数 ≥ 2 视为触发；用 /${d.name || "名字"} 开头则一定触发。真实由模型判断，模拟只反映「用户会说的词，描述里有没有」。</span></div>
          <div class="a2-tsum" style="margin-top:8px"></div>`;
        bodyEl.querySelectorAll("input[data-i]").forEach(el => el.addEventListener("input", () => { d.triggers[+el.dataset.i][0] = el.value; save(); }));
        bodyEl.querySelectorAll("select[data-p]").forEach(el => { el.value = preds[el.dataset.p] ?? ""; el.addEventListener("change", () => preds[el.dataset.p] = el.value); });
        bodyEl.querySelector(".a2-run").addEventListener("click", () => {
          let agree = 0, judged = 0, misses = [];
          d.triggers.forEach((t, i) => {
            const u = t[0] || ""; const cell = bodyEl.querySelector(`[data-r="${i}"]`);
            if (!u.trim()) { cell.textContent = ""; return; }
            const slash = d.name && u.trim().startsWith("/" + d.name);
            const hits = [...bigrams(u)].filter(g => dg.has(g));
            const fire = slash || hits.length >= 2;
            cell.innerHTML = `${fire ? "<span class='pill ok'>触发</span>" : "<span class='pill'>不触发</span>"} <span class="cite">${slash ? "斜杠命令" : (hits.length ? "共有：" + hits.slice(0, 6).join("、") : "没有共有词")}</span>`;
            const p = preds[i];
            if (p !== undefined && p !== "") { judged++; if ((p === "1") === fire) agree++; else misses.push({ u, should: p === "1" }); }
          });
          const sum = bodyEl.querySelector(".a2-tsum");
          sum.innerHTML = judged ? `<b>模拟结果与你的判断一致 ${agree}/${judged}。</b>` + (misses.length ? `<ul>${misses.map(m => `<li>「${m.u}」${m.should ? "你认为应该触发，但描述里缺少用户会用的词：把这句话里的关键词加进 description。" : "你认为不该触发，但描述里有重叠的词：description 可能写得太宽，或要写清它不处理什么。"}</li>`).join("")}</ul>` : "") : "在「你的判断」一栏选好再运行，能看出描述哪里写窄了、哪里写宽了。";
        });
      } else {
        const md = skillMd(d), r = lint(d), nerr = r.filter(x => x.lvl === "err").length;
        bodyEl.innerHTML = `${nerr ? `<p style="color:var(--bad)">还有 ${nerr} 处必须改的问题，回到「① 填契约」看红色提示。也可以先生成看看。</p>` : ""}
          <p style="margin-top:0">保存位置：<code>my-lab/.claude/skills/${d.name || "名字"}/SKILL.md</code>（文件夹名必须和 name 一致，文件名必须是大写的 SKILL.md）</p>
          <pre><code class="a2-md"></code></pre>
          <div class="row"><button class="btn a2-dl" type="button">下载 SKILL.md</button><button class="btn ghost a2-cp" type="button">复制全文</button></div>`;
        bodyEl.querySelector(".a2-md").textContent = md;
        bodyEl.querySelector(".a2-dl").addEventListener("click", () => {
          const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
          a.download = "SKILL.md"; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
        });
        bodyEl.querySelector(".a2-cp").addEventListener("click", e => {
          const b = e.target; const done = () => { b.textContent = "已复制"; setTimeout(() => b.textContent = "复制全文", 1400); };
          if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(md).then(done);
          else { const ta = document.createElement("textarea"); ta.value = md; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); done(); }
        });
      }
    }
    render();
  };
})();
