/* 第六讲授课版引擎 */
(function () {
  const deck = document.getElementById('deck');
  const stage = document.getElementById('stage');
  const modal = document.getElementById('modal');
  const modalPanel = modal.querySelector('.panel');
  let current = 0, step = 0, modalOpen = false, lastClick = 0;
  const STORE_KEY = 'leike6-courseware-v2-state';
  const LOGO = 'assets/img/leike-logo.png';

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function titleCls(t) { const n = (t || '').length; return n > 28 ? 'xlong' : n > 21 ? 'long' : ''; }
  function logo() { return `<div class="corner-logo"><img src="${LOGO}" alt="雷课"></div>`; }

  function renderCover(s) {
    return `<section class="slide" id="slide-${s.id}" data-id="${s.id}">
      <div class="cover-bg">${s.coverBg || ''}</div>
      <div class="cover-series">${s.meta.series || ''}</div>
      <div class="cover-band">
        <div class="cover-title">${s.id === 's01' ? '第六讲：科研智能体能力工程化<br>Harness Engineering、REA 逆向与专用模型训练' : (s.coverTitle || s.title)}</div>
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


  function renderSplit(s) {
    return `<section class="slide s-${s.id}${s.compact?' compact':''}" id="slide-${s.id}" data-id="${s.id}">
      <div class="slide-head"><h1 class="${titleCls(s.title)}">${s.title}</h1></div>
      <div class="slide-body"><div class="split-layout"><div class="split-left">${s.subtitle ? `<div class="subtitle">${s.subtitle}</div>` : ''}${s.bodyHTML}</div><div class="split-right">${s.figuresHTML.join('')}</div></div></div>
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
    if (s.hasApp) {
      return `<section class="slide s-${s.id}${s.compact?' compact':''}" id="slide-${s.id}" data-id="${s.id}">
        <div class="slide-head"><h1 class="${titleCls(s.title)}">${s.title}</h1></div>
        <div class="slide-body"><div class="app-layout"><div class="app-side">${s.appHTML}</div><div class="app-content">${s.subtitle ? `<div class="subtitle">${s.subtitle}</div>` : ''}${s.bodyHTML}${s.figuresHTML.length ? `<div class="figures ${figClass}">${s.figuresHTML.join('')}</div>` : ''}${s.note ? `<div class="page-note">${s.note}</div>` : ''}</div></div></div>
        ${logo()}
      </section>`;
    }
    return `<section class="slide s-${s.id}${s.compact?' compact':''}" id="slide-${s.id}" data-id="${s.id}">
      <div class="slide-head"><h1 class="${titleCls(s.title)}">${s.title}</h1></div>
      <div class="slide-body">${body}</div>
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
    if (s.layout === 'split') return renderSplit(s);
    return renderDefault(s);
  }

  deck.innerHTML = SLIDES.map(renderSlide).join('');
  const slideEls = Array.from(deck.querySelectorAll('.slide'));


  /* ---------- v2.0 互动演示 ---------- */
  const APPS = {};
  function appShell(title, sub, body, controls) {
    return `<div class="app" data-interactive="1"><div class="app-head"><div class="app-title">${title}</div><div class="app-sub">${sub||''}</div></div>${controls?`<div class="app-controls">${controls}</div>`:''}<div class="app-body">${body||''}</div></div>`;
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

  APPS['agent-loop'] = mount => {
    const steps = [
      ['读取数据','read_csv','feedback.csv → 200 行','成功'],
      ['清洗与去重','clean.py','剔除 7 条空白/测试数据 → 193 行','成功'],
      ['分类','classify','五类标签 + 置信度','成功'],
      ['统计','statistics.py','各类数量、占比、交叉表','成功'],
      ['质检','validate.py','数量守恒、标签合法、图表一致','成功'],
      ['出报告','report.md','报告 + 异常表 + 运行记录','完成']
    ];
    let i = 0, fail = false, retry = 0;
    const render = () => {
      const st = steps[i];
      const status = fail && i === 2 ? '失败：3 条输出格式不合法' : st[3];
      mount.innerHTML = appShell('Agent 执行流程','点击「下一步」，看工具、输入、输出与失败退回',
        `<div class="app-steps">${steps.map((x,k)=>`<div class="app-step ${k===i?'on':''}">${k+1}. ${x[0]}</div>`).join('')}</div>
         <div class="app-code">步骤：${st[0]}\n工具：${st[1]}\n输入：${st[2]}\n状态：${status}${retry?`\n重试：第 ${retry} 次`:''}</div>
         ${fail&&i===2?'<div class="app-warn">分类输出未通过格式门控：退回上一步，重新约束输出格式。连续失败 3 次将转人工。</div>':'<div class="app-ok">工具结果已写回上下文，模型据此判断下一步。</div>'}
         <div class="app-note">演示数据为教学模拟；失败注入用于说明退回与重试，不代表真实模型的固定行为。</div>`,
        `<button data-act="next">下一步</button><button data-act="fail">注入一次失败</button><button data-act="reset">重置</button>`);
      mount.querySelector('[data-act=next]').onclick = () => { if (fail && i === 2) { fail = false; retry++; } else if (i < steps.length-1) i++; render(); };
      mount.querySelector('[data-act=fail]').onclick = () => { fail = true; i = 2; render(); };
      mount.querySelector('[data-act=reset]').onclick = () => { i = 0; fail = false; retry = 0; render(); };
    };
    render();
  };

  APPS['context-budget'] = mount => {
    let rounds = 9, mode = 'accumulate';
    const render = () => {
      const sys = 5, proj = mode==='ondemand'?3:8, task = 5;
      let hist, tool;
      if (mode === 'accumulate') { hist = rounds*1.3; tool = rounds*1.1; }
      else if (mode === 'compact') { hist = Math.min(rounds*1.3, 8); tool = Math.min(rounds*1.1, 6); }
      else { hist = Math.min(rounds*0.7, 4); tool = Math.min(rounds*0.6, 3); }
      const total = sys+proj+hist+tool+task, rem = 100-total;
      const seg = (v,c,t) => `<div class="app-seg" style="width:${v}%;background:${c}">${v>=6?t:''}</div>`;
      mount.innerHTML = appShell('上下文预算模拟器','调节轮次与管理策略，看预算怎样被占满（教学模拟，预算 100K）',
        `<div class="app-bar">${seg(sys,'#5C626C','规则 '+sys.toFixed(0)+'K')}${seg(proj,'#0072B2','资料 '+proj.toFixed(0)+'K')}${seg(hist,'#E69F00','历史 '+hist.toFixed(1)+'K')}${seg(tool,'#CC79A7','工具 '+tool.toFixed(1)+'K')}${seg(task,'#009E73','任务 '+task+'K')}</div>
         <div class="app-grid c3"><div class="app-kpi"><b>${total.toFixed(1)}K</b><span>已占用</span></div><div class="app-kpi"><b>${rem.toFixed(1)}K</b><span>剩余预算</span></div><div class="app-kpi"><b>${rounds}</b><span>执行轮次</span></div></div>
         ${rem < 15 ? '<div class="app-warn">剩余预算低于 15K：下一步很可能装不下工具结果，应先压缩历史或把大材料落盘。</div>' : '<div class="app-ok">预算仍有余量：可以继续累积，但每轮都要检查噪声是否稀释了重点。</div>'}
         <div class="app-note">数值为教学模拟：系统规则 5K、项目资料 8K/3K、当前任务 5K；历史与工具结果按轮次线性增长或封顶。</div>`,
        `<input type="range" min="1" max="14" step="1" value="${rounds}" data-act="rounds"><div class="app-val">${rounds} 轮</div><button data-mode="accumulate" class="${mode==='accumulate'?'on':''}">直接累积</button><button data-mode="compact" class="${mode==='compact'?'on':''}">压缩摘要</button><button data-mode="ondemand" class="${mode==='ondemand'?'on':''}">按需加载</button>`);
      mount.querySelector('[data-act=rounds]').onchange = e => { rounds = +e.target.value; render(); };
      mount.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { mode = b.dataset.mode; render(); });
    };
    render();
  };

  APPS['workflow'] = mount => {
    let mode = 'serial';
    const svg = {
      serial: `<svg viewBox="0 0 800 180"><g font-family="PingFang SC" font-size="15"><rect x="20" y="60" width="150" height="60" fill="#fff" stroke="#D9DAE0"/><text x="95" y="96" text-anchor="middle">读取</text><rect x="230" y="60" width="150" height="60" fill="#fff" stroke="#D9DAE0"/><text x="305" y="96" text-anchor="middle">清洗</text><rect x="440" y="60" width="150" height="60" fill="#fff" stroke="#D9DAE0"/><text x="515" y="96" text-anchor="middle">分类</text><rect x="650" y="60" width="130" height="60" fill="#fff" stroke="#D9DAE0"/><text x="715" y="96" text-anchor="middle">统计</text><path d="M170 90H225" stroke="#5C626C" stroke-width="2" marker-end="url(#a)"/><path d="M380 90H435" stroke="#5C626C" stroke-width="2" marker-end="url(#a)"/><path d="M590 90H645" stroke="#5C626C" stroke-width="2" marker-end="url(#a)"/></g><defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#5C626C"/></marker></defs></svg>`,
      parallel: `<svg viewBox="0 0 800 240"><g font-family="PingFang SC" font-size="15"><rect x="20" y="90" width="140" height="60" fill="#fff" stroke="#D9DAE0"/><text x="90" y="126" text-anchor="middle">读取</text><rect x="300" y="20" width="150" height="50" fill="#fff" stroke="#D9DAE0"/><text x="375" y="51" text-anchor="middle">主题统计</text><rect x="300" y="95" width="150" height="50" fill="#fff" stroke="#D9DAE0"/><text x="375" y="126" text-anchor="middle">情感统计</text><rect x="300" y="170" width="150" height="50" fill="#fff" stroke="#D9DAE0"/><text x="375" y="201" text-anchor="middle">趋势统计</text><rect x="600" y="90" width="150" height="60" fill="#fff" stroke="#D9DAE0"/><text x="675" y="126" text-anchor="middle">汇总</text><path d="M160 120H230V45H295M230 120H295M230 120V195H295" stroke="#5C626C" stroke-width="2" fill="none" marker-end="url(#a)"/><path d="M450 45H540V120H595M450 120H595M450 195H540V120" stroke="#5C626C" stroke-width="2" fill="none" marker-end="url(#a)"/></g><defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#5C626C"/></marker></defs></svg>`,
      condition: `<svg viewBox="0 0 800 220"><g font-family="PingFang SC" font-size="15"><rect x="20" y="80" width="130" height="60" fill="#fff" stroke="#D9DAE0"/><text x="85" y="116" text-anchor="middle">读取</text><polygon points="300,110 390,50 480,110 390,170" fill="#fff" stroke="#FB3C31"/><text x="390" y="116" text-anchor="middle">异常多？</text><rect x="560" y="20" width="180" height="55" fill="#fff" stroke="#D9DAE0"/><text x="650" y="52" text-anchor="middle">先修数据</text><rect x="560" y="145" width="180" height="55" fill="#fff" stroke="#D9DAE0"/><text x="650" y="177" text-anchor="middle">直接分类</text><path d="M150 110H295" stroke="#5C626C" stroke-width="2" marker-end="url(#a)"/><path d="M480 110H520V48H555M520 110V172H555" stroke="#5C626C" stroke-width="2" fill="none" marker-end="url(#a)"/></g><defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#5C626C"/></marker></defs></svg>`,
      loop: `<svg viewBox="0 0 800 240"><g font-family="PingFang SC" font-size="15"><rect x="80" y="80" width="150" height="60" fill="#fff" stroke="#D9DAE0"/><text x="155" y="116" text-anchor="middle">分类</text><rect x="320" y="80" width="150" height="60" fill="#fff" stroke="#D9DAE0"/><text x="395" y="116" text-anchor="middle">校验</text><polygon points="610,110 680,70 750,110 680,150" fill="#fff" stroke="#FB3C31"/><text x="680" y="116" text-anchor="middle">通过？</text><path d="M230 110H315" stroke="#5C626C" stroke-width="2" marker-end="url(#a)"/><path d="M470 110H605" stroke="#5C626C" stroke-width="2" marker-end="url(#a)"/><path d="M680 150V205H155V145" stroke="#FB3C31" stroke-width="2" fill="none" marker-end="url(#b)"/><text x="410" y="228" text-anchor="middle" font-size="13" fill="#FB3C31">不通过：退回重做，最多 3 次</text></g><defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#5C626C"/></marker><marker id="b" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#FB3C31"/></marker></defs></svg>`
    };
    const text = { serial:'步骤严格先后：上一阶段的产物是下一阶段的输入。适合清洗→分类→统计这类有依赖的流程。', parallel:'子任务互不依赖，可以同时做；汇总时要统一分母与口径。', condition:'结果不同，后续不同；条件要写具体，否则分支会漏。', loop:'结果需要验证后再改；必须设重试上限与转人工条件。' };
    const render = () => {
      mount.innerHTML = appShell('工作流四种控制','切换控制方式，看任务路径怎样变化', `${svg[mode]}<div class="app-note">${text[mode]}</div>`, ['serial','parallel','condition','loop'].map(k=>`<button data-m="${k}" class="${mode===k?'on':''}">${({serial:'串行',parallel:'并行',condition:'条件分支',loop:'反馈循环'})[k]}</button>`).join(''));
      mount.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{mode=b.dataset.m;render();});
    };
    render();
  };

  APPS['quality-gate'] = mount => {
    const flags = { missing:false, illegal:false, low:false, chart:false };
    let retry = 0;
    const render = () => {
      const gates = [
        ['输入门','字段、空值、重复', flags.missing],
        ['过程门','标签合法、数量守恒', flags.illegal],
        ['输出门','图表与原始数据一致', flags.chart],
        ['判断门','低置信转人工', flags.low]
      ];
      const bad = gates.filter(g=>g[2]).length;
      if (bad) retry++;
      const status = retry > 3 ? '连续 3 次未通过：转人工' : bad ? `退回重跑（第 ${retry} 次）` : '全部通过，进入下一阶段';
      mount.innerHTML = appShell('质量门控','勾选异常条件，看哪道门拦住、退回几次后转人工',
        `<div class="app-grid c4">${gates.map(g=>`<div class="app-kpi" style="border-left:5px solid ${g[2]?'#FB3C31':'#009E73'}"><b style="font-size:20px">${g[2]?'拦截':'通过'}</b><span>${g[0]}｜${g[1]}</span></div>`).join('')}</div>
         <div class="${bad?'app-warn':'app-ok'}">${status}</div>
         <div class="app-note">门控顺序：输入 → 过程 → 输出 → 判断。任何一道不通过，都不进入下一阶段；同一环节连续 3 次未通过转人工。</div>`,
        `<label><input type="checkbox" data-f="missing" ${flags.missing?'checked':''}> 缺字段</label><label><input type="checkbox" data-f="illegal" ${flags.illegal?'checked':''}> 非法标签</label><label><input type="checkbox" data-f="chart" ${flags.chart?'checked':''}> 图表不一致</label><label><input type="checkbox" data-f="low" ${flags.low?'checked':''}> 低置信过多</label><button data-act="reset">清零重试</button>`);
      mount.querySelectorAll('[data-f]').forEach(c=>c.onchange=()=>{flags[c.dataset.f]=c.checked;render();});
      mount.querySelector('[data-act=reset]').onclick=()=>{Object.keys(flags).forEach(k=>flags[k]=false);retry=0;render();};
    };
    render();
  };

  APPS['skill-structure'] = mount => {
    const files = {
      'SKILL.md':'# 课程反馈分析\n适用：200–2000 条课程反馈 CSV\n输入：feedback.csv（id, course, text, submitted_at）\n输出：report.md、labeled.csv、exceptions.csv\n步骤：清洗 → 分类 → 统计 → 校验 → 报告\n停止：数量不守恒或低置信超过 10% 时转人工',
      'workflow.md':'读取 → 清洗 → 分类 → 统计 → 校验 → 报告\n异常分支：缺字段/空文本 → exceptions.csv\n低置信 → review.csv\n校验不通过 → 退回分类，最多 3 次',
      'rules/classification.md':'教学节奏：讲得快/慢、重点不清、跟不上\n作业负担：量太大、截止太紧、批改不及时\n平台工具：系统卡、导出错、登录失败\n课程内容：内容太难/太浅、与考核不一致\n其他：无法归入以上四类',
      'scripts/clean.py':'读取 CSV → 去空白 → 去测试数据 → 按 id 去重 → 写 cleaned.csv\n输出行数变化写进 run.log',
      'scripts/validate.py':'检查：标签是否在五类内；正常+异常是否等于输入总数；图表数字是否与 labeled.csv 一致\n不通过返回非零退出码',
      'tests/test_cases.csv':'10 条固定样例：5 条正常、3 条边界、2 条异常\n每次改规则后必须全部通过'
    };
    let cur = 'SKILL.md';
    const render = () => {
      mount.innerHTML = appShell('Skill 文件结构','点击文件，查看它在什么时候被读取、里面写什么',
        `<div style="display:flex;gap:16px;flex:1;min-height:0"><div class="app-filelist" style="width:230px;flex:none">${Object.keys(files).map(f=>`<button data-f="${f}" class="${cur===f?'on':''}">${f}</button>`).join('')}</div><div class="app-code" style="flex:1;min-height:0;overflow:auto">${files[cur].replace(/&/g,'&amp;').replace(/</g,'&lt;')}</div></div>`,
        '');
      mount.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>{cur=b.dataset.f;render();});
    };
    render();
  };

  APPS['rea-evidence'] = mount => {
    const data = {
      observation:['观察','页面加载了 three.js；32 个请求全部来自 lu.wiki；WebGL 2.0 可用','可直接写进能力卡：这是纯前端 3D 页面'],
      derivation:['推导','主脚本 2.53 MB，17 个脚本请求，包含 three.js 与后处理模块','推导：项目采用模块化打包，渲染与交互分离'],
      inference:['推断','章节切换时场景、遥测、知识点同步变化','推断：可能存在统一的状态管理；需运行时验证'],
      unknown:['未知','物理积分步长、阻尼系数、内部评分算法','未知：证据不足，不写死，开发时留接口或实验']
    };
    let cur = 'observation';
    const render = () => {
      const d = data[cur];
      mount.innerHTML = appShell('REA 证据分级','点击等级，看这类结论在火箭页里长什么样',
        `<div class="app-grid c4">${Object.keys(data).map(k=>`<button data-e="${k}" class="${cur===k?'on':''}" style="font-family:inherit;font-size:15px;padding:14px 10px;border:1px solid ${cur===k?'#FB3C31':'#D9DAE0'};background:${cur===k?'#FDE7E5':'#fff'};cursor:pointer"><b>${data[k][0]}</b></button>`).join('')}</div>
         <div class="app-code">结论：${d[1]}\n用法：${d[2]}</div>
         <div class="app-note">每条结论后面标注证据等级；没有标签的结论默认不可信。未知项不因为没找到就认定不存在。</div>`,
        '');
      mount.querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>{cur=b.dataset.e;render();});
    };
    render();
  };

  APPS['weight-calc'] = mount => {
    let params = 7, prec = 2;
    const render = () => {
      const gb = params * prec;
      const fit = gb <= 24 ? '可放入 24 GB 内存（仅权重）' : '超过 24 GB，仅权重就放不下';
      mount.innerHTML = appShell('模型权重计算器','调参数量与精度，估算权重占用（理论值，不含 KV Cache 与运行时）',
        `<div class="app-grid c3"><div class="app-kpi"><b>${gb.toFixed(2)} GB</b><span>理论权重</span></div><div class="app-kpi"><b>${params}B</b><span>参数量</span></div><div class="app-kpi"><b>${prec===2?'FP16':prec===1?'INT8':'INT4'}</b><span>权重精度</span></div></div>
         <div class="app-row"><div class="lbl">24 GB 内存</div><div class="track"><div class="fill" style="width:${Math.min(100,gb/24*100)}%;background:${gb<=24?'#009E73':'#FB3C31'}"></div></div><div class="num">${(gb/24*100).toFixed(0)}%</div></div>
         <div class="${gb<=24?'app-ok':'app-warn'}">${fit}。实际部署还要加 KV Cache、框架与上下文开销。</div>
         <div class="app-note">公式：权重 GB ≈ 参数量（B）× 每参数字节（FP16=2，INT8=1，INT4=0.5）。MoE 模型总参数决定存储，激活参数不等于权重。</div>`,
        `<button data-p="0.6" class="${params===0.6?'on':''}">0.6B</button><button data-p="4" class="${params===4?'on':''}">4B</button><button data-p="7" class="${params===7?'on':''}">7B</button><button data-p="14" class="${params===14?'on':''}">14B</button><button data-p="35" class="${params===35?'on':''}">35B</button><button data-p="70" class="${params===70?'on':''}">70B</button><span style="width:16px"></span><button data-q="2" class="${prec===2?'on':''}">FP16</button><button data-q="1" class="${prec===1?'on':''}">INT8</button><button data-q="0.5" class="${prec===0.5?'on':''}">INT4</button>`);
      mount.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>{params=+b.dataset.p;render();});
      mount.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>{prec=+b.dataset.q;render();});
    };
    render();
  };

  APPS['moe'] = mount => {
    let moe = true;
    const render = () => {
      const active = moe ? 2 : 8;
      mount.innerHTML = appShell('稠密模型与混合专家模型','切换架构，看每次推理激活多少专家（示例：8 个专家）',
        `<div class="app-grid c3"><div class="app-kpi"><b>8</b><span>总专家数</span></div><div class="app-kpi"><b>${active}</b><span>每次激活</span></div><div class="app-kpi"><b>${(active/8*100).toFixed(0)}%</b><span>计算量占比</span></div></div>
         <div style="display:flex;gap:8px">${Array.from({length:8},(_,i)=>`<div style="flex:1;height:56px;display:flex;align-items:center;justify-content:center;border:1px solid ${i<active?'#FB3C31':'#D9DAE0'};background:${i<active?'#FDE7E5':'#fff'};font-size:13px">专家 ${i+1}</div>`).join('')}</div>
         <div class="${moe?'app-ok':'app-warn'}">${moe?'混合专家：每次只激活部分专家，总参数决定存储，激活参数决定部分计算成本。':'稠密模型：每次推理激活全部参数，计算量与参数量基本同步增长。'}</div>
         <div class="app-note">示例只说明激活机制，不对应任何具体模型的参数。MoE 的总参数与激活参数不能混用。</div>`,
        `<button data-m="1" class="${moe?'on':''}">混合专家 MoE</button><button data-m="0" class="${!moe?'on':''}">稠密 Dense</button>`);
      mount.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>{moe=b.dataset.m==='1';render();});
    };
    render();
  };

  APPS['data-split'] = mount => {
    let mode = 'random';
    const data = {
      random:{ train:70, val:15, test:15, overlap:49, acc:'100%', note:'同一模板同时进入训练与测试：指标被抬高，不能代表新数据。' },
      group:{ train:70, val:15, test:15, overlap:0, acc:'35.52%', note:'按文本分组切分：测试集是未见过的模板，指标回落到真实水平。' },
      time:{ train:70, val:15, test:15, overlap:0, acc:'—', note:'按时间切分：用过去预测未来，适合有明确时间顺序的数据。' }
    };
    const render = () => {
      const d = data[mode];
      mount.innerHTML = appShell('数据集切分与数据泄漏','切换切分方式，看重复样本怎样污染测试集',
        `<div class="app-split"><div style="width:${d.train}%;background:#0072B2">训练 ${d.train}%</div><div style="width:${d.val}%;background:#E69F00">验证 ${d.val}%</div><div style="width:${d.test}%;background:#009E73">测试 ${d.test}%</div></div>
         <div class="app-grid c3"><div class="app-kpi"><b>${d.overlap}</b><span>训练/测试文本重叠</span></div><div class="app-kpi"><b>${d.acc}</b><span>Accuracy（对照实验）</span></div><div class="app-kpi"><b>${mode==='random'?'有泄漏':'无泄漏'}</b><span>切分判断</span></div></div>
         <div class="${mode==='random'?'app-warn':'app-ok'}">${d.note}</div>
         <div class="app-note">对照实验数据：1,200 条教学模拟数据，仅 49 条唯一文本；随机切分 100%，按文本分组切分 35.52%。</div>`,
        `<button data-s="random" class="${mode==='random'?'on':''}">随机切分</button><button data-s="group" class="${mode==='group'?'on':''}">按文本分组</button><button data-s="time" class="${mode==='time'?'on':''}">按时间切分</button>`);
      mount.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{mode=b.dataset.s;render();});
    };
    render();
  };

  APPS['training-process'] = mount => {
    let epoch = 8;
    const loss = e => { const tr = 1.2*Math.exp(-0.28*e)+0.06, va = 1.1*Math.exp(-0.3*e)+0.10+0.012*Math.max(0,e-6)**2; return [tr,va]; };
    const render = () => {
      const W=760,H=260, pad={l:50,r:20,t:20,b:36};
      const pts = Array.from({length:20},(_,i)=>i+1);
      const maxV = 1.4;
      const x = e => pad.l + (W-pad.l-pad.r)*(e-1)/19;
      const y = v => H-pad.b - (H-pad.t-pad.b)*Math.min(v,maxV)/maxV;
      const poly = sel => pts.map(e=>`${x(e)},${y(loss(e)[sel])}`).join(' ');
      const [tr,va] = loss(epoch);
      mount.innerHTML = appShell('训练过程演示','拖动轮次，看训练损失与验证损失怎样分叉（教学模拟曲线）',
        `<div class="app-svg"><svg viewBox="0 0 ${W} ${H}"><line x1="${pad.l}" y1="${H-pad.b}" x2="${W-pad.r}" y2="${H-pad.b}" stroke="#9A9DA5"/><line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${H-pad.b}" stroke="#9A9DA5"/><polyline points="${poly(0)}" fill="none" stroke="#0072B2" stroke-width="3"/><polyline points="${poly(1)}" fill="none" stroke="#FB3C31" stroke-width="3"/><line x1="${x(6)}" y1="${pad.t}" x2="${x(6)}" y2="${H-pad.b}" stroke="#E69F00" stroke-dasharray="5 4"/><text x="${x(6)+6}" y="${pad.t+16}" font-size="13" fill="#E69F00">验证最低点≈第 6 轮</text><circle cx="${x(epoch)}" cy="${y(tr)}" r="5" fill="#0072B2"/><circle cx="${x(epoch)}" cy="${y(va)}" r="5" fill="#FB3C31"/></svg></div>
         <div class="app-grid c3"><div class="app-kpi"><b>${tr.toFixed(2)}</b><span>训练损失</span></div><div class="app-kpi"><b>${va.toFixed(2)}</b><span>验证损失</span></div><div class="app-kpi"><b>${epoch>6?'过拟合迹象':'正常学习'}</b><span>第 ${epoch} 轮</span></div></div>
         <div class="app-note">曲线为教学模拟，用于说明分叉形态，不代表真实实验的固定数值。早停取验证损失最低附近。</div>`,
        `<input type="range" min="1" max="20" step="1" value="${epoch}" data-act="e"><div class="app-val">${epoch} 轮</div>`);
      mount.querySelector('[data-act=e]').onchange=e=>{epoch=+e.target.value;render();};
    };
    render();
  };

  APPS['lora'] = mount => {
    let lora = true;
    const render = () => {
      const trainPct = lora ? 2.4 : 100, vram = lora ? 18 : 100;
      mount.innerHTML = appShell('LoRA 结构演示','切换全参数训练与低秩更新，看可训练参数与显存占用的差别',
        `<div class="app-row"><div class="lbl">可训练参数</div><div class="track"><div class="fill" style="width:${trainPct}%;background:${lora?'#009E73':'#FB3C31'}"></div></div><div class="num">${trainPct}%</div></div>
         <div class="app-row"><div class="lbl">相对显存</div><div class="track"><div class="fill" style="width:${vram}%;background:${lora?'#0072B2':'#FB3C31'}"></div></div><div class="num">${vram}%</div></div>
         <div class="app-code">${lora?'冻结 W（原始权重）\n只训练 B·A（低秩更新）\n输出 = W·x + B·A·x':'更新全部参数 W\n输出 = W′·x\n显存需要存梯度与优化器状态'}</div>
         <div class="${lora?'app-ok':'app-warn'}">${lora?'LoRA：只增加一小块可训练参数，适合个人设备做轻量微调。':'全参数训练：容量最大，但显存与数据要求高，个人电脑通常跑不动。'}</div>
         <div class="app-note">百分比为教学示例（r=16 的量级），不对应具体模型；实际显存取决于底座、序列长度、batch 与优化器。</div>`,
        `<button data-l="1" class="${lora?'on':''}">LoRA</button><button data-l="0" class="${!lora?'on':''}">全参数训练</button>`);
      mount.querySelectorAll('[data-l]').forEach(b=>b.onclick=()=>{lora=b.dataset.l==='1';render();});
    };
    render();
  };

  APPS['confusion'] = mount => {
    const labels = ['正向','中性','负向'];
    const cm = [[53,2,3],[0,71,2],[2,0,59]];
    const notes = {
      '0-0':'正向判对：53 条。','0-1':'正向被判成中性：2 条，多为语气平淡的肯定。','0-2':'正向被判成负向：3 条，语义强烈但含批评词，最值得复核。',
      '1-0':'中性被判成正面：0 条。','1-1':'中性判对：71 条，边界最稳。','1-2':'中性被判成负向：2 条，含轻微不满。',
      '2-0':'负向被判成正面：2 条，可能是反讽或引用他人正面评价。','2-1':'负向被判成中性：0 条。','2-2':'负向判对：59 条。'
    };
    let sel = '0-2';
    const render = () => {
      const cells = cm.map((row,i)=>row.map((v,j)=>`<button data-c="${i}-${j}" style="font-family:inherit;font-size:22px;font-weight:700;padding:16px 8px;border:1px solid ${sel===`${i}-${j}`?'#FB3C31':'#D9DAE0'};background:${i===j?'#E8F5F0':'#FDE7E5'};cursor:pointer;color:${i===j?'#006B4F':'#8A1F18'}">${v}</button>`).join('')).join('');
      mount.innerHTML = appShell('混淆矩阵','点击任意格，看这类错误意味着什么（本讲实测，测试集 192 条）',
        `<div style="display:grid;grid-template-columns:70px repeat(3,1fr);gap:4px;align-items:center"><div></div>${labels.map(l=>`<div style="text-align:center;font-size:13px;color:#5C626C">预测 ${l}</div>`).join('')}${cm.map((row,i)=>`<div style="font-size:13px;color:#5C626C">真实 ${labels[i]}</div>${row.map((v,j)=>`<button data-c="${i}-${j}" style="font-family:inherit;font-size:22px;font-weight:700;padding:16px 8px;border:1px solid ${sel===`${i}-${j}`?'#FB3C31':'#D9DAE0'};background:${i===j?'#E8F5F0':'#FDE7E5'};cursor:pointer;color:${i===j?'#006B4F':'#8A1F18'}">${v}</button>`).join('')}`).join('')}</div>
         <div class="app-ok">${notes[sel]}</div>
         <div class="app-grid c3"><div class="app-kpi"><b>95.31%</b><span>Accuracy</span></div><div class="app-kpi"><b>9</b><span>错误总数</span></div><div class="app-kpi"><b>3</b><span>正向→负向（重点复核）</span></div></div>`,
        '');
      mount.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{sel=b.dataset.c;render();});
    };
    render();
  };

  APPS['threshold'] = mount => {
    let t = 0.80;
    const items = [];
    let seed = 42;
    const rnd = () => { seed = (seed*1664525+1013904223)%4294967296; return seed/4294967296; };
    for (let i=0;i<1000;i++) { const c = 0.5+0.49*Math.pow(rnd(),0.55); const pOk = 0.52+0.46*c; items.push([c,rnd()<pOk]); }
    const render = () => {
      let pass=0, review=0, err=0, ok=0;
      items.forEach(([c,good])=>{ if(c>=t){pass++; if(good)ok++; else err++;} else review++; });
      const acc = pass? (ok/pass*100):0;
      mount.innerHTML = appShell('置信度阈值与人工复核','拖动阈值，看自动处理比例、准确率与复核量怎样变化（1,000 条教学模拟预测）',
        `<div class="app-bar"><div class="app-seg" style="width:${pass/10}%;background:#009E73">自动 ${pass}</div><div class="app-seg" style="width:${review/10}%;background:#E69F00">复核 ${review}</div></div>
         <div class="app-grid c4"><div class="app-kpi"><b>${(pass/10).toFixed(1)}%</b><span>自动处理</span></div><div class="app-kpi"><b>${acc.toFixed(1)}%</b><span>自动处理准确率</span></div><div class="app-kpi"><b>${(review/10).toFixed(1)}%</b><span>人工复核</span></div><div class="app-kpi"><b>${err}</b><span>放行错误</span></div></div>
         <div class="app-note">阈值越高，自动处理越少、放行错误越少，但人工量上升。模拟数据用于说明权衡，真实阈值需用独立验证集确定。</div>`,
        `<input type="range" min="0.50" max="0.95" step="0.01" value="${t}" data-act="t"><div class="app-val">${t.toFixed(2)}</div>`);
      mount.querySelector('[data-act=t]').onchange=e=>{t=+e.target.value;render();};
    };
    render();
  };

  APPS['calibration'] = mount => {
    let after = false;
    const before = [[0.55,0.66],[0.65,0.73],[0.75,0.80],[0.85,0.87],[0.95,0.92]];
    const aft = [[0.55,0.58],[0.65,0.67],[0.75,0.76],[0.85,0.86],[0.95,0.94]];
    const render = () => {
      const bins = after?aft:before;
      const ece = bins.reduce((s,[c,a])=>s+Math.abs(c-a),0)/bins.length;
      const W=700,H=250, pad={l:50,r:20,t:20,b:36};
      const x = v => pad.l+(W-pad.l-pad.r)*v, y = v => H-pad.b-(H-pad.t-pad.b)*v;
      const pts = bins.map(([c,a])=>`${x(c)},${y(a)}`).join(' ');
      mount.innerHTML = appShell('模型概率校准','切换校准前后，看置信度与实际正确率是否对齐（教学模拟曲线）',
        `<div class="app-svg"><svg viewBox="0 0 ${W} ${H}"><line x1="${pad.l}" y1="${H-pad.b}" x2="${W-pad.r}" y2="${H-pad.b}" stroke="#9A9DA5"/><line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${H-pad.b}" stroke="#9A9DA5"/><line x1="${x(0.5)}" y1="${y(0.5)}" x2="${x(1)}" y2="${y(1)}" stroke="#9A9DA5" stroke-dasharray="5 4"/><polyline points="${pts}" fill="none" stroke="${after?'#009E73':'#FB3C31'}" stroke-width="3"/>${bins.map(([c,a])=>`<circle cx="${x(c)}" cy="${y(a)}" r="5" fill="${after?'#009E73':'#FB3C31'}"/>`).join('')}<text x="${x(0.7)}" y="${y(0.7)-12}" font-size="13" fill="#8E9199">理想校准线</text></svg></div>
         <div class="app-grid c3"><div class="app-kpi"><b>${ece.toFixed(3)}</b><span>平均校准误差（示意）</span></div><div class="app-kpi"><b>${after?'校准后':'校准前'}</b><span>当前状态</span></div><div class="app-kpi"><b>${after?'0.2222':'0.2287'}</b><span>本讲实测测试 NLL</span></div></div>
         <div class="app-note">曲线为教学模拟；右下角 NLL 为本讲实测（T=0.75）。校准改变概率，不改变分类排序。</div>`,
        `<button data-c="0" class="${!after?'on':''}">校准前</button><button data-c="1" class="${after?'on':''}">校准后</button>`);
      mount.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{after=b.dataset.c==='1';render();});
    };
    render();
  };

  APPS['integration'] = mount => {
    let route = 'replace';
    const render = () => {
      const isReplace = route === 'replace';
      mount.innerHTML = appShell('模型集成架构','切换两条接入路线，看数据流向与风险点',
        `<div class="app-grid c3">
           <div class="app-kpi"><b style="font-size:19px">${isReplace?'Agent Harness':'Agent Harness'}</b><span>任务规划与执行</span></div>
           <div class="app-kpi"><b style="font-size:19px">${isReplace?'本地通用模型':'云端通用模型'}</b><span>${isReplace?'理解与生成都在本地':'规划与报告'}</span></div>
           <div class="app-kpi"><b style="font-size:19px">${isReplace?'本地文件与工具':'本地专用模型工具'}</b><span>${isReplace?'数据不出本机':'分类在本地'}</span></div>
         </div>
         <div class="${isReplace?'app-ok':'app-warn'}">${isReplace?'替换底层模型：整条链路在本机，适合原始材料完全不能出本机的任务。注意逐个检查工具是否有网络请求。':'接入专业工具：通用模型在云端，分类工具在本地；原始文本与工具返回仍可能进入云端上下文，数据流向要看整条链路。'}</div>
         <div class="app-note">判断标准不是「工具在哪」，而是「原始文本、工具参数、工具返回、日志分别去了哪里」。</div>`,
        `<button data-r="replace" class="${isReplace?'on':''}">替换底层模型</button><button data-r="tool" class="${!isReplace?'on':''}">接入专业工具</button>`);
      mount.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>{route=b.dataset.r;render();});
    };
    render();
  };

  initApps(document);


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
    initApps(root);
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
