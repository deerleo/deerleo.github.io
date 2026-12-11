/* 第七讲授课版引擎 */
(function () {
  const deck = document.getElementById('deck');
  const stage = document.getElementById('stage');
  const modal = document.getElementById('modal');
  const modalPanel = modal.querySelector('.panel');
  let current = 0, step = 0, modalOpen = false, lastClick = 0;
  const STORE_KEY = window.COURSE_STATE_KEY || 'leike7-courseware-v1-state';
  const LOGO = 'assets/img/leike-logo.png';

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function titleCls(t) { const n = (t || '').length; return n > 28 ? 'xlong' : n > 21 ? 'long' : ''; }
  function logo() { return `<div class="corner-logo"><img src="${LOGO}" alt="雷课"></div>`; }
  function detailLink(s) { return s.modal ? `<span class="detail" data-modal="1">查看运行记录</span>` : ''; }

  function renderCover(s) {
    const t1 = s.meta.title1 || '第七讲：科研智能体系统工程';
    const t2 = s.meta.title2 || '多智能体协作、系统集成与个人 AI 科研教学助手';
    return `<section class="slide" id="slide-${s.id}" data-id="${s.id}">
      <div class="cover-bg">${s.coverBg || ''}</div>
      <div class="cover-series">${s.meta.series || ''}</div>
      <div class="cover-band">
        <div class="cover-title">${t1}<br>${t2}</div>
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

  function renderClosing(s) {
    return `<section class="slide" id="slide-${s.id}" data-id="${s.id}">
      <div class="slide-head"><h1 class="${titleCls(s.title)}">${s.title}</h1></div>
      <div class="slide-body closing-body">
        ${s.subtitle ? `<div class="subtitle">${s.subtitle}</div>` : ''}
        <div class="closing-lines">${(s.quoteLines || []).map((t, i) => `<div class="closing-line"><div class="qn">0${i + 1}</div><div class="qt">${t}</div></div>`).join('')}</div>
      </div>
      <div class="cover-logo"><img src="${LOGO}" alt="雷课教育"></div>
    </section>`;
  }

  function renderDefault(s, isPrint) {
    const figClass = s.figuresHTML.length > 1 ? 'two' : 'one';
    let main = '';
    if (s.subtitle) main += `<div class="subtitle">${s.subtitle}</div>`;
    main += s.bodyHTML;
    if (s.note) main += `<div class="page-note">${s.note}</div>`;
    if (!isPrint) main += detailLink(s);
    const figs = s.figuresHTML.length ? `<div class="figures ${figClass}">${s.figuresHTML.join('')}</div>` : '';
    if (s.hasApp && !isPrint) {
      return `<section class="slide s-${s.id}${s.compact ? ' compact' : ''}" id="slide-${s.id}" data-id="${s.id}">
        <div class="slide-head"><h1 class="${titleCls(s.title)}">${s.title}</h1></div>
        <div class="slide-body"><div class="app-layout app-wide"><div class="app-side">${s.appHTML}</div><div class="app-content">${main}</div></div></div>
        ${logo()}
      </section>`;
    }
    const figCls = s.figLayout ? ` fig-${s.figLayout}` : '';
    const inner = s.figLayout ? `<div class="body-main">${main}</div>${figs}` : main + figs;
    return `<section class="slide s-${s.id}${s.compact ? ' compact' : ''}${figCls}" id="slide-${s.id}" data-id="${s.id}">
      <div class="slide-head"><h1 class="${titleCls(s.title)}">${s.title}</h1></div>
      <div class="slide-body${figCls}">${inner}</div>
      ${logo()}
    </section>`;
  }

  function renderSlide(s, isPrint) {
    if (s.layout === 'cover') return renderCover(s);
    if (s.layout === 'chapter') return renderChapter(s);
    if (s.layout === 'closing') return renderClosing(s);
    return renderDefault(s, isPrint);
  }

  deck.innerHTML = SLIDES.map(s => renderSlide(s, false)).join('');
  const slideEls = Array.from(deck.querySelectorAll('.slide'));

  /* ---------- 互动演示 ---------- */
  const APPS = {};
  function appShell(title, sub, body, controls) {
    return `<div class="app" data-interactive="1"><div class="app-head"><div class="app-title">${title}</div><div class="app-sub">${sub || ''}</div></div>${controls ? `<div class="app-controls">${controls}</div>` : ''}<div class="app-body">${body || ''}</div></div>`;
  }
  function bindApp(mount, name, fn) {
    if (!mount || mount.dataset.ready) return;
    mount.dataset.ready = '1';
    fn(mount);
  }
  function initApps(root) {
    (root || document).querySelectorAll('.app-mount').forEach(m => {
      const name = m.dataset.app;
      if (APPS[name]) bindApp(m, name, APPS[name]);
    });
  }

  APPS['system-arch'] = mount => {
    const parts = {
      '人': ['提出任务、制定标准、确认成果', '哪些结论能对外、哪些数据不能出门，由人决定。', '四类助手不能替代人的验收。'],
      '工作台': ['统一任务入口、项目管理、专业能力与工作记录', '教师不需要在四个软件之间来回找东西。', '项目、技能、任务在一个入口。'],
      '四类助手': ['科研、教学、数据分析、应用开发', '每类助手负责一类任务，不互相替代。', '助手数量不等于能力。'],
      '底座六件': ['模型、知识库、Skill、MCP 工具、科研数据、自动化任务', '被工作台按任务调用，不直接面对教师。', '缺一件，某类任务就会停住。']
    };
    let cur = '人';
    const render = () => {
      const p = parts[cur];
      mount.innerHTML = appShell('系统组件', '点击查看每一层的作用',
        `<div class="app-steps">${Object.keys(parts).map(k => `<div class="app-step ${k === cur ? 'on' : ''}" data-act="pick" data-k="${k}">${k}</div>`).join('')}</div>
         <div class="app-code">${cur}\n${p[0]}</div>
         <div class="app-note">${p[1]}　${p[2]}</div>`,
        Object.keys(parts).map(k => `<button data-act="pick" data-k="${k}" class="${k === cur ? 'on' : ''}">${k}</button>`).join(''));
      mount.querySelectorAll('[data-act=pick]').forEach(b => b.onclick = () => { cur = b.dataset.k; render(); });
    };
    render();
  };

  APPS['merge-demo'] = mount => {
    const students = [
      ['S01', 88, 2], ['S02', 79, 5], ['S03', 92, 1], ['S04', 85, 4],
      ['S05', 76, 3], ['S06', 90, 1], ['S07', 84, 4], ['S08', 86, 1]
    ];
    const records = students.reduce((a, s) => a + s[2], 0);
    const correct = (students.reduce((a, s) => a + s[1], 0) / students.length).toFixed(2);
    const wrong = (students.reduce((a, s) => a + s[1] * s[2], 0) / records).toFixed(2);
    let mode = 'correct';
    const render = () => {
      const rows = mode === 'correct'
        ? students.map(s => `<tr><td>${s[0]}</td><td>${s[1]}</td><td>${s[2]}</td><td>1 行</td></tr>`).join('')
        : students.map(s => s[2] ? `<tr><td>${s[0]}</td><td>${s[1]}</td><td>${s[2]}</td><td>${s[2]} 行</td></tr>` : '').join('');
      const n = mode === 'correct' ? 8 : records;
      const avg = mode === 'correct' ? correct : wrong;
      mount.innerHTML = appShell('多源数据合并', '切换正确与错误合并方式，看行数与平均分',
        `<table class="app-table"><thead><tr><th>学号</th><th>总评</th><th>学习记录</th><th>合并后行数</th></tr></thead><tbody>${rows}</tbody></table>
         <div class="app-grid c3">
           <div class="app-kpi"><b>${n}</b><span>合并后行数</span></div>
           <div class="app-kpi"><b>${avg}</b><span>平均分</span></div>
           <div class="app-kpi"><b>${mode === 'correct' ? '8' : records}</b><span>分母</span></div>
         </div>
         ${mode === 'correct' ? '<div class="app-ok">先聚合到学生维度，再与成绩一对一合并；分母是 8 名学生。</div>' : '<div class="app-warn">直接合并放大行数，记录多的学生权重被放大，平均分被拉低。</div>'}
         <div class="app-note">教学模拟数据：8 名学生、21 条学习记录，不对应任何真实学生。</div>`,
        `<button data-act="correct" class="${mode === 'correct' ? 'on' : ''}">正确合并</button><button data-act="wrong" class="${mode === 'wrong' ? 'on' : ''}">错误合并</button>`);
      mount.querySelector('[data-act=correct]').onclick = () => { mode = 'correct'; render(); };
      mount.querySelector('[data-act=wrong]').onclick = () => { mode = 'wrong'; render(); };
    };
    render();
  };

  APPS['workflow-run'] = mount => {
    const stages = [
      ['输入', '四类课程数据 38 条', '数据清单', '文件齐全、字段匹配'],
      ['执行', '清洗与合并脚本', '学生维度表 8 行', '行数=唯一学号数'],
      ['处理', '统计与分类', '统计表、分类结果', '图与表一致'],
      ['检查', '复算关键数字', '检查记录', '平均分 85.00'],
      ['输出', '报告模板', '分析报告', '结论有来源']
    ];
    let i = 0;
    const render = () => {
      const st = stages[i];
      mount.innerHTML = appShell('工作流执行', '点击下一步，看每阶段的输入、产物与检查',
        `<div class="app-steps">${stages.map((x, k) => `<div class="app-step ${k === i ? 'on' : ''}">${k + 1}. ${x[0]}</div>`).join('')}</div>
         <div class="app-code">阶段：${st[0]}\n输入：${st[1]}\n产物：${st[2]}\n检查：${st[3]}</div>
         <div class="app-ok">检查通过后进入下一阶段；不通过停在当前阶段。</div>
         <div class="app-note">演示数据为教学模拟，用于说明阶段与检查点。</div>`,
        `<button data-act="next">下一步</button><button data-act="reset">重置</button>`);
      mount.querySelector('[data-act=next]').onclick = () => { if (i < stages.length - 1) i++; render(); };
      mount.querySelector('[data-act=reset]').onclick = () => { i = 0; render(); };
    };
    render();
  };

  APPS['single-multi'] = mount => {
    let mode = 'single';
    const data = {
      single: { name: '单智能体', calls: 18, time: '16 分钟', cost: '1.8', err: '前面错，后面跟着错', ctx: '一个上下文持续累积', fit: '强依赖、口径统一的任务' },
      multi: { name: '多智能体（四角色）', calls: 54, time: '11 分钟', cost: '5.6', err: '成员各自出错，汇总时暴露', ctx: '每个成员独立上下文', fit: '材料可分工、结论需复核' }
    };
    const render = () => {
      const d = data[mode];
      mount.innerHTML = appShell('单智能体与多智能体', '切换运行方式，比较调用、耗时、成本与出错方式',
        `<div class="app-grid c2">
           <div class="app-kpi"><b>${d.calls}</b><span>模型调用（次）</span></div>
           <div class="app-kpi"><b>${d.time}</b><span>端到端耗时</span></div>
           <div class="app-kpi"><b>${d.cost}</b><span>相对成本</span></div>
           <div class="app-kpi"><b>${mode === 'single' ? '1' : '4'}</b><span>独立上下文</span></div>
         </div>
         <div class="app-code">结构：${d.ctx}\n出错：${d.err}\n适合：${d.fit}</div>
         <div class="app-note">教学模拟数据：同一份 8 页课题报告任务，用于说明量级差异。</div>`,
        `<button data-act="single" class="${mode === 'single' ? 'on' : ''}">单智能体</button><button data-act="multi" class="${mode === 'multi' ? 'on' : ''}">多智能体</button>`);
      mount.querySelector('[data-act=single]').onclick = () => { mode = 'single'; render(); };
      mount.querySelector('[data-act=multi]').onclick = () => { mode = 'multi'; render(); };
    };
    render();
  };

  APPS['team-collab'] = mount => {
    const steps = [
      ['接单', '主智能体确认目标、范围、验收标准', '文献 12 篇；输出 6 页报告'],
      ['分配', '按材料分给两位文献研究员，按工序分给分析与写作', 'A：1–6 篇；B：7–12 篇'],
      ['并行执行', '成员各自独立上下文，结果写独立文件', 'A、B 各 4 行；耗时 4 分 20 秒'],
      ['汇总', '主智能体合并，处理分类不一致', '统一 1 处「混合方法」分类'],
      ['审核', '审核助手对照原文查错，退回修改', '2 处页码、1 处样本量错误']
    ];
    let i = 0;
    const render = () => {
      const st = steps[i];
      mount.innerHTML = appShell('多智能体协作', '分步看任务分配、成员执行与汇总',
        `<div class="app-steps">${steps.map((x, k) => `<div class="app-step ${k <= i ? 'on' : ''}">${k + 1}. ${x[0]}</div>`).join('')}</div>
         <div class="app-code">当前：${st[0]}\n发生：${st[1]}\n状态：${st[2]}</div>
         <div class="app-ok">成员默认不直接通信；结果回主智能体，由主智能体合并分歧。</div>
         <div class="app-note">运行记录为教学示例；角色结构按本机 WorkBuddy 团队结构整理。</div>`,
        `<button data-act="next">下一步</button><button data-act="reset">重置</button>`);
      mount.querySelector('[data-act=next]').onclick = () => { if (i < steps.length - 1) i++; render(); };
      mount.querySelector('[data-act=reset]').onclick = () => { i = 0; render(); };
    };
    render();
  };

  APPS['cap-assemble'] = mount => {
    const parts = [
      ['知识库', '学科资料、方法手册', 1], ['MCP', '文献检索、PDF 读取', 1],
      ['Skill', '筛选、提取、比较', 1], ['Python', '统计与绘图', 1],
      ['专用模型', '相关性判断', 1], ['Preset', '组合成一个角色', 1]
    ];
    const on = new Set();
    const render = () => {
      const ready = on.size;
      mount.innerHTML = appShell('能力装配', '点击组件，装配一个文献分析助手',
        `<div class="app-steps">${parts.map((p, i) => `<div class="app-step ${on.has(i) ? 'on' : ''}" data-act="toggle" data-i="${i}">${p[0]}</div>`).join('')}</div>
         <div class="app-grid c2">
           <div class="app-kpi"><b>${ready}/6</b><span>已装配能力</span></div>
           <div class="app-kpi"><b>${ready >= 5 ? '可运行' : '待补'}</b><span>任务就绪</span></div>
         </div>
         <div class="app-code">${on.size ? [...on].map(i => parts[i][0] + '：' + parts[i][1]).join('\n') : '尚未装配任何能力'}</div>
         <div class="app-note">${ready >= 5 ? '能完成一次文献提取任务；缺 Preset 时需每次手动选工具。' : '至少装配知识库、MCP、Skill、Python 与专用模型，才能完成文献分析。'}</div>`,
        `<button data-act="all">全部装配</button><button data-act="clear">清空</button>`);
      mount.querySelectorAll('[data-act=toggle]').forEach(b => b.onclick = () => { const i = +b.dataset.i; on.has(i) ? on.delete(i) : on.add(i); render(); });
      mount.querySelector('[data-act=all]').onclick = () => { parts.forEach((_, i) => on.add(i)); render(); };
      mount.querySelector('[data-act=clear]').onclick = () => { on.clear(); render(); };
    };
    render();
  };

  APPS['path-switch'] = mount => {
    let mode = 'basic';
    const paths = {
      basic: { name: '基础版 · WorkBuddy', steps: ['建科研工作区', '添加知识与资料', '配置 Skill', '使用专家团', '接入外部工具'], can: '知识库、Skill、专家团、工具接入、权限拦截', limit: '界面定制有限；深度改模型/插件受限' },
      advanced: { name: '进阶版 · DSH', steps: ['自定义模型服务', '插件扩展', '自定义 Preset', '配工具与 Skill', '配权限与运行行为', '自动化运行'], can: '模型、插件、Preset、Skill、MCP、权限均可配', limit: '需要配置与排错；预览版会变' }
    };
    const render = () => {
      const p = paths[mode];
      mount.innerHTML = appShell('工作台建设路径', '切换两条路径，看步骤与可改范围',
        `<div class="app-code">${p.name}\n${p.steps.map((s, i) => (i + 1) + '. ' + s).join('\n')}</div>
         <div class="app-ok">能改：${p.can}</div>
         <div class="app-warn">限制：${p.limit}</div>
         <div class="app-note">两条路径实现类似能力，不是两个课程方向。</div>`,
        `<button data-act="basic" class="${mode === 'basic' ? 'on' : ''}">基础版</button><button data-act="advanced" class="${mode === 'advanced' ? 'on' : ''}">进阶版</button>`);
      mount.querySelector('[data-act=basic]').onclick = () => { mode = 'basic'; render(); };
      mount.querySelector('[data-act=advanced]').onclick = () => { mode = 'advanced'; render(); };
    };
    render();
  };

  APPS['permission'] = mount => {
    let mode = 'read';
    const acts = ['读取文献', '创建报告', '修改分析程序', '覆盖原始数据', '上传外部服务', '发送邮件'];
    const allow = {
      read: [1, 0, 0, 0, 0, 0],
      write: [1, 1, 1, 0, 0, 0],
      ext: [1, 1, 1, 1, 1, 1]
    };
    const names = { read: '只读', write: '工作区写', ext: '扩展权限' };
    const render = () => {
      mount.innerHTML = appShell('权限控制', '切换权限档位，观察哪些动作被允许、哪些被拦截',
        `<table class="app-table"><thead><tr><th>动作</th><th>结果</th></tr></thead><tbody>${acts.map((a, i) => `<tr><td>${a}</td><td>${allow[mode][i] ? (mode === 'ext' && i >= 3 ? '需确认' : '允许') : '拦截'}</td></tr>`).join('')}</tbody></table>
         <div class="app-note">教学模拟矩阵；实际行为取决于工具、沙箱与配置。提示词不能替代文件系统权限。</div>`,
        `<button data-act="read" class="${mode === 'read' ? 'on' : ''}">只读</button><button data-act="write" class="${mode === 'write' ? 'on' : ''}">工作区写</button><button data-act="ext" class="${mode === 'ext' ? 'on' : ''}">扩展权限</button>`);
      mount.querySelectorAll('[data-act]').forEach(b => b.onclick = () => { mode = b.dataset.act; render(); });
    };
    render();
  };

  APPS['preset-switch'] = mount => {
    const presets = [
      { name: '科研研究助手', cfg: '学科知识库 / 文献 Skill / 检索 MCP / 引用规范', out: '综述、申报材料、引用清单', fit: '文献研究、论文分析、课题申报' },
      { name: '教学开发助手', cfg: '课程标准库 / 教学 Skill / 课件模板 / 互动开发工具', out: '教案、课件、互动页面', fit: '备课、课程资料、互动教学' },
      { name: '科研数据分析助手', cfg: '数据规范 / Python / 专用分类模型 / 报告模板', out: '数据表、图、分析报告', fit: '清洗、统计、分类、图表' }
    ];
    let i = 0;
    const render = () => {
      const p = presets[i];
      mount.innerHTML = appShell('角色 Preset', '切换角色，看配置与输出的差别',
        `<div class="app-steps">${presets.map((x, k) => `<div class="app-step ${k === i ? 'on' : ''}" data-act="pick" data-i="${k}">${x.name}</div>`).join('')}</div>
         <div class="app-code">配置：${p.cfg}\n输出：${p.out}\n适用：${p.fit}</div>
         <div class="app-note">同一个工作台的三种工作模式；按任务切换，不按心情切换。</div>`,
        presets.map((x, k) => `<button data-act="pick" data-i="${k}" class="${k === i ? 'on' : ''}">${x.name}</button>`).join(''));
      mount.querySelectorAll('[data-act=pick]').forEach(b => b.onclick = () => { i = +b.dataset.i; render(); });
    };
    render();
  };

  APPS['quality-eval'] = mount => {
    const views = [
      { name: '本轮结果', total: 20, done: 18, pass: 16, e2e: 16, time: '3.2 分钟', dist: [16, 2, 2], note: '2 项执行失败，2 项结果不合格。' },
      { name: '修复失败项', total: 20, done: 20, pass: 18, e2e: 18, time: '3.0 分钟', dist: [18, 2, 0], note: '补依赖后失败项消除，仍有 2 项结果不合格。' },
      { name: '仅正常样例', total: 10, done: 10, pass: 10, e2e: 10, time: '2.4 分钟', dist: [10, 0, 0], note: '只测正常样例，指标虚高，不能代表可靠性。' }
    ];
    let i = 0;
    const render = () => {
      const v = views[i];
      mount.innerHTML = appShell('系统质量评估', '切换不同测试结果，看三个比例怎么变',
        `<div class="app-grid c2">
           <div class="app-kpi"><b>${v.done}/${v.total}</b><span>完成（${Math.round(v.done / v.total * 100)}%）</span></div>
           <div class="app-kpi"><b>${v.pass}/${v.done}</b><span>已完成中通过（${(v.pass / v.done * 100).toFixed(1)}%）</span></div>
           <div class="app-kpi"><b>${v.e2e}/${v.total}</b><span>端到端符合（${Math.round(v.e2e / v.total * 100)}%）</span></div>
           <div class="app-kpi"><b>${v.time}</b><span>平均耗时</span></div>
         </div>
         <div class="app-bar">${v.dist.map((n, k) => `<div class="app-seg" style="flex:${n};background:${['#009E73', '#E69F00', '#D55E00'][k]}">${n}</div>`).join('')}</div>
         <div class="app-note">${v.note}　教学模拟数据，用于说明评价方法。</div>`,
        views.map((x, k) => `<button data-act="pick" data-i="${k}" class="${k === i ? 'on' : ''}">${x.name}</button>`).join(''));
      mount.querySelectorAll('[data-act=pick]').forEach(b => b.onclick = () => { i = +b.dataset.i; render(); });
    };
    render();
  };

  function autofitEl(el) {
    const body = el.querySelector('.slide-body');
    if (!body) return;
    body.style.zoom = '';
    const main = body.querySelector(':scope > .body-main');
    const split = el.classList.contains('fig-side') || el.classList.contains('fig-wide');
    const target = split && main ? main : body;
    target.style.zoom = '';
    const sh = target.scrollHeight, ch = target.clientHeight;
    if (sh > ch + 2) {
      const z = Math.max(0.62, ch / sh);
      target.style.zoom = String(z);
    }
  }
  function autofit(root) {
    (root || document).querySelectorAll('.slide').forEach(autofitEl);
  }

  initApps(document);
  autofit(document);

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
    autofitEl(el);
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
    const d = e.target.closest('.detail');
    if (d) {
      e.stopPropagation();
      const s = SLIDES[current];
      if (s && s.modal) openModal(s.modal.title, s.modal.bodyHTML);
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
      const ps = { ...s, hasApp: false, appHTML: '' };
      html += `<div class="print-page"><div class="print-canvas">${renderSlide(ps, true).replace('class="slide', 'class="slide active')}</div></div>`;
    });
    root.innerHTML = html;
    autofit(root);
    const imgs = Array.from(root.querySelectorAll('img'));
    Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; })))
      .then(() => document.fonts ? document.fonts.ready : null)
      .then(() => { autofit(root); window.__ready = true; });
  } else {
    restore();
    const imgs = Array.from(document.images);
    Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; })))
      .then(() => document.fonts ? document.fonts.ready : null)
      .then(() => { window.__ready = true; });
  }
})();
