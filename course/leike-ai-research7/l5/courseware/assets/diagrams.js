/* 第五课专业图形库：全部内联 SVG，离线可用。 */
(function () {
  const F = 'PingFang SC, Hiragino Sans GB, Noto Sans SC, Microsoft YaHei, sans-serif';
  const INK = '#17181C', SUB = '#5C626C', LINE = '#C9CBD2', LIGHT = '#ECEDF0', RED = '#FB3C31', REDS = '#FDE7E5', WHITE = '#FFFFFF';

  function defs(id) {
    return `<defs>
      <marker id="${id}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0,0 L10,5 L0,10 z" fill="${INK}"/>
      </marker>
      <marker id="${id}-arrow-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0,0 L10,5 L0,10 z" fill="${RED}"/>
      </marker>
      <marker id="${id}-dot" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="6" markerHeight="6">
        <circle cx="4" cy="4" r="3" fill="${RED}"/>
      </marker>
    </defs>`;
  }

  const D = {};

  D['opening-map'] = `<svg viewBox="0 0 980 520" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${defs('om')}
    <text x="30" y="30" font-size="15" fill="${SUB}" letter-spacing="1">输入</text>
    <text x="385" y="30" font-size="15" fill="${SUB}" letter-spacing="1">链路</text>
    <text x="790" y="30" font-size="15" fill="${SUB}" letter-spacing="1">交付</text>
    <g>
      <rect x="30" y="55" width="230" height="104" fill="${WHITE}" stroke="${LINE}"/>
      <text x="52" y="88" font-size="19" font-weight="600" fill="${INK}">120 份 PDF</text>
      <text x="52" y="116" font-size="15" fill="${SUB}">论文、扫描件、古籍影印</text>
      <text x="52" y="140" font-size="15" fill="${SUB}">格式与版面各不相同</text>
      <rect x="30" y="183" width="230" height="104" fill="${WHITE}" stroke="${LINE}"/>
      <text x="52" y="216" font-size="19" font-weight="600" fill="${INK}">一个研究问题</text>
      <text x="52" y="244" font-size="15" fill="${SUB}">结论要落到文献与页码</text>
      <rect x="30" y="311" width="230" height="104" fill="${WHITE}" stroke="${LINE}"/>
      <text x="52" y="344" font-size="19" font-weight="600" fill="${INK}">一套筛选规则</text>
      <text x="52" y="372" font-size="15" fill="${SUB}">时间窗、主题、文献类型</text>
    </g>
    <path d="M262 107 C295 107 295 205 320 205" fill="none" stroke="${LINE}" stroke-width="2" marker-end="url(#om-arrow)"/>
    <path d="M262 235 L320 235" fill="none" stroke="${LINE}" stroke-width="2" marker-end="url(#om-arrow)"/>
    <path d="M262 363 C295 363 295 265 320 265" fill="none" stroke="${LINE}" stroke-width="2" marker-end="url(#om-arrow)"/>
    <g>
      ${[['01','原始页','扫描件 / 双栏 / 竖排'],['02','结构化文本','Markdown + 版面块'],['03','字段表','值 + 引句 + 页码'],['04','统计与标签','可复算、可复核'],['05','页面与工具','可访问、可重跑']].map((r,i)=>{
        const y=55+i*86;
        const accent = i===2;
        return `<rect x="330" y="${y}" width="300" height="66" fill="${accent?REDS:WHITE}" stroke="${accent?RED:LINE}"/>
        <text x="348" y="${y+28}" font-size="13" fill="${RED}" font-weight="700">${r[0]}</text>
        <text x="384" y="${y+28}" font-size="19" font-weight="600" fill="${INK}">${r[1]}</text>
        <text x="384" y="${y+52}" font-size="14" fill="${SUB}">${r[2]}</text>
        ${i<4?`<path d="M480 ${y+66} L480 ${y+86}" stroke="${LINE}" stroke-width="2" marker-end="url(#om-arrow)"/>`:''}`;
      }).join('')}
    </g>
    <path d="M632 235 L700 235" fill="none" stroke="${LINE}" stroke-width="2" marker-end="url(#om-arrow)"/>
    <g>
      <rect x="710" y="70" width="240" height="80" fill="${WHITE}" stroke="${LINE}"/>
      <text x="730" y="102" font-size="18" font-weight="600" fill="${INK}">可检索正文</text>
      <text x="730" y="128" font-size="14" fill="${SUB}">每条记录带页码，可回原页</text>
      <rect x="710" y="170" width="240" height="80" fill="${WHITE}" stroke="${LINE}"/>
      <text x="730" y="202" font-size="18" font-weight="600" fill="${INK}">字段表与统计图</text>
      <text x="730" y="228" font-size="14" fill="${SUB}">每个数字能追到行</text>
      <rect x="710" y="270" width="240" height="80" fill="${WHITE}" stroke="${LINE}"/>
      <text x="730" y="302" font-size="18" font-weight="600" fill="${INK}">可访问页面</text>
      <text x="730" y="328" font-size="14" fill="${SUB}">手机能开，断网能开</text>
      <rect x="710" y="370" width="240" height="80" fill="${INK}" stroke="${INK}"/>
      <text x="730" y="402" font-size="18" font-weight="600" fill="${WHITE}">可重跑的工具</text>
      <text x="730" y="428" font-size="14" fill="#C9CBD2">三个月后换批输入仍能用</text>
    </g>
  </svg>`;

  D['five-loop'] = `<svg viewBox="0 0 760 560" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${defs('fl')}
    <circle cx="380" cy="285" r="205" fill="none" stroke="${LIGHT}" stroke-width="1.5" stroke-dasharray="3 7"/>
    <circle cx="380" cy="285" r="78" fill="${INK}"/>
    <text x="380" y="276" text-anchor="middle" font-size="20" font-weight="600" fill="${WHITE}">判断完成</text>
    <text x="380" y="303" text-anchor="middle" font-size="13" fill="#B9BCC4">循环，不自动停</text>
    <g>
      ${[
        ['01','任务理解',380,120,''],
        ['02','计划生成',528,228,''],
        ['03','工具调用',471,412,'red'],
        ['04','执行反馈',289,412,''],
        ['05','结果交付',232,228,'']
      ].map(n=>{
        const [num,label,cx,cy,tone]=n;
        const w=150,h=62,x=cx-w/2,y=cy-h/2;
        const isRed=tone==='red';
        return `<g class="loop-node" id="loop-${num}">
          <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${isRed?RED:WHITE}" stroke="${isRed?RED:LINE}"/>
          <text x="${x+14}" y="${y+24}" font-size="12" font-weight="700" fill="${isRed?WHITE:RED}">${num}</text>
          <text x="${x+w/2}" y="${y+42}" text-anchor="middle" font-size="19" font-weight="600" fill="${isRed?WHITE:INK}">${label}</text>
        </g>`;
      }).join('')}
    </g>
    <g fill="none" stroke="${RED}" stroke-width="2">
      <path d="M452 150 A190 190 0 0 1 522 196" marker-end="url(#fl-arrow-red)"/>
      <path d="M548 262 A190 190 0 0 1 517 376" marker-end="url(#fl-arrow-red)"/>
      <path d="M425 458 A190 190 0 0 1 335 458" marker-end="url(#fl-arrow-red)"/>
      <path d="M243 376 A190 190 0 0 1 212 262" marker-end="url(#fl-arrow-red)"/>
      <path d="M238 196 A190 190 0 0 1 308 150" marker-end="url(#fl-arrow-red)"/>
    </g>
    <text x="380" y="540" text-anchor="middle" font-size="14" fill="${SUB}">失败会回到计划或工具调用，不一定走直线</text>
  </svg>`;

  D['five-layers'] = `<svg viewBox="0 0 760 560" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    <text x="28" y="30" font-size="14" fill="${SUB}">从下往上支撑</text>
    <path d="M28 50 L28 520" stroke="${LINE}" stroke-width="1.5" marker-end="url(#none)"/>
    <g>
      ${[
        ['交付层','数据 · 图表 · 报告 · 脚本 · 页面',700,'#FFFFFF',INK,''],
        ['控制层','顺序 · 分支 · 重试 · 人工确认',640,'#FFFFFF',INK,''],
        ['工具层','文件 · 终端 · Python · 检索 · API',580,'#FFFFFF',INK,''],
        ['运行层 Harness','上下文 · 工具 · 状态 · 权限 · 恢复',520,RED,WHITE,'red'],
        ['模型层','理解 · 判断 · 生成',460,'#FFFFFF',INK,'']
      ].map((r,i)=>{
        const [name,desc,w,fill,color,tone]=r;
        const y=62+i*96, x=(760-w)/2;
        return `<rect x="${x}" y="${y}" width="${w}" height="80" fill="${fill}" stroke="${tone==='red'?RED:LINE}"/>
          <text x="${x+24}" y="${y+34}" font-size="19" font-weight="700" fill="${color}">${name}</text>
          <text x="${x+24}" y="${y+61}" font-size="14" fill="${tone==='red'?'#FFD9D5':SUB}">${desc}</text>`;
      }).join('')}
    </g>
    <text x="500" y="32" text-anchor="middle" font-size="14" fill="${SUB}">越往上越接近交付，越往下越接近能力</text>
  </svg>`;

  D['data-chain'] = `<svg viewBox="0 0 1200 300" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${defs('dc')}
    <g>
      ${[
        ['01','PDF 原始页','含页码与版面'],
        ['02','结构化文本','Markdown + middle_json'],
        ['03','字段表','值 + 引句 + 页码'],
        ['04','统计与标签','可复算、可复核'],
        ['05','互动页面','时间轴 / 实验台'],
        ['06','CLI 与 Skill','换输入可复跑']
      ].map((r,i)=>{
        const x=18+i*196, y=54, w=168, h=96;
        const isRed=i===2||i===3;
        return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${isRed?REDS:WHITE}" stroke="${isRed?RED:LINE}"/>
          <text x="${x+14}" y="${y+25}" font-size="12" font-weight="700" fill="${RED}">${r[0]}</text>
          <text x="${x+w/2}" y="${y+52}" text-anchor="middle" font-size="17" font-weight="600" fill="${INK}">${r[1]}</text>
          <text x="${x+w/2}" y="${y+77}" text-anchor="middle" font-size="12.5" fill="${SUB}">${r[2]}</text>
          ${i<5?`<path d="M${x+w} 102 L${x+w+24} 102" stroke="${LINE}" stroke-width="2" marker-end="url(#dc-arrow)"/>`:''}`;
      }).join('')}
    </g>
    <path d="M102 190 L1098 190" stroke="${LINE}" stroke-width="1.5" stroke-dasharray="5 5"/>
    <path d="M186 190 L186 154" stroke="${RED}" stroke-width="2" marker-end="url(#dc-arrow-red)"/>
    <path d="M578 190 L578 154" stroke="${RED}" stroke-width="2" marker-end="url(#dc-arrow-red)"/>
    <text x="600" y="224" text-anchor="middle" font-size="15" fill="${INK}">每条记录可追溯：字段 → 行 → 页 → 原文</text>
    <text x="600" y="252" text-anchor="middle" font-size="13" fill="${SUB}">任一阶段换实现，其他阶段不受影响；任一阶段丢了出处，整条记录就无法追溯</text>
  </svg>`;

  D['mineru-tiers'] = `<svg viewBox="0 0 760 440" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    <line x1="40" y1="372" x2="730" y2="372" stroke="${LINE}" stroke-width="1.5"/>
    <path d="M40 372 L40 60" stroke="${LINE}" stroke-width="1.5"/>
    <text x="28" y="52" font-size="13" fill="${SUB}" transform="rotate(-90 28 52)">精度 / 成本</text>
    <text x="700" y="402" font-size="13" fill="${SUB}">文档难度</text>
    <g>
      ${[
        ['Flash',['电子版','文字可选中'],['不需重 OCR'],80,300,'#F7F7F9',INK],
        ['Basic',['扫描件','拍照件'],['需要真 OCR'],240,236,'#F1F1F4',INK],
        ['Standard',['双栏 · 表格','公式与结构还原'],['需版面分析'],400,172,REDS,RED],
        ['Advanced',['竖排繁体','夹注 · 复杂插图'],['必须人工抽核'],560,108,'#17181C',WHITE]
      ].map(r=>{
        const [name,use,why,x,y,fill,tone]=r;
        const c2 = (tone==='#FFFFFF'||tone===WHITE)?'#C9CBD2':SUB;
        return `<g>
          <rect x="${x}" y="${y}" width="152" height="${372-y}" fill="${fill}" stroke="${tone===RED?RED:(tone===WHITE?'#17181C':LINE)}"/>
          <text x="${x+16}" y="${y+34}" font-size="20" font-weight="700" fill="${tone}">${name}</text>
          ${use.map((t,k)=>`<text x="${x+16}" y="${y+62+k*19}" font-size="12.5" fill="${c2}">${t}</text>`).join('')}
          <text x="${x+16}" y="${y+62+use.length*19+6}" font-size="12.5" fill="${c2}">${why[0]}</text>
        </g>`;
      }).join('')}
    </g>
    <path d="M70 410 L700 410" stroke="${RED}" stroke-width="1.5" marker-end="url(#none)"/>
    <text x="385" y="430" text-anchor="middle" font-size="13" fill="${SUB}">按文档难度选档；档位越高，成本越高</text>
  </svg>`;

  D['mvp-iteration'] = `<svg viewBox="0 0 760 440" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${defs('mv')}
    <path d="M60 380 L700 380" stroke="${LINE}" stroke-width="1.5"/>
    <path d="M60 380 L60 70" stroke="${LINE}" stroke-width="1.5"/>
    <g>
      ${[
        ['1','窄链路','1 份电子版 → 1 个字段','字段值能回原页',40,270,'#FFFFFF',INK],
        ['2','加宽','扫描件 + 批量 + 异常','成功数 + 异常数 = 输入数',255,180,'#F7F7F9',INK],
        ['3','交付','统计图 + 互动页 + CLI','换批输入能复跑，三档全过',470,90,REDS,RED]
      ].map(r=>{
        const [n,name,desc,acc,x,y,fill,tone]=r;
        return `<g>
          <rect x="${x}" y="${y}" width="220" height="76" fill="${fill}" stroke="${tone===RED?RED:LINE}"/>
          <text x="${x+16}" y="${y+28}" font-size="12" font-weight="700" fill="${RED}">0${n}</text>
          <text x="${x+44}" y="${y+28}" font-size="19" font-weight="700" fill="${INK}">${name}</text>
          <text x="${x+16}" y="${y+52}" font-size="13" fill="${SUB}">${desc}</text>
          <text x="${x+16}" y="${y+98}" font-size="12.5" fill="${tone===RED?RED:SUB}">验收：${acc}</text>
        </g>`;
      }).join('')}
    </g>
    <path d="M160 260 L330 200" stroke="${LINE}" stroke-width="2" marker-end="url(#mv-arrow)"/>
    <path d="M380 170 L540 110" stroke="${LINE}" stroke-width="2" marker-end="url(#mv-arrow)"/>
    <text x="380" y="420" text-anchor="middle" font-size="14" fill="${SUB}">每级只加一件事；每加一件，都用真实样例验收</text>
  </svg>`;

  D['case-a-pipeline'] = `<svg viewBox="0 0 1200 300" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${defs('cp')}
    <g>
      ${[
        ['1','素材','古籍扫描件','竖排 · 夹注 · 异体字','原图'],
        ['2','解析','Advanced 模式，跑 1 页','Markdown + middle_json','MD+JSON'],
        ['3','抽取','字段表','值 + 引句 + 页码','字段表'],
        ['4','入应用','字段表转数据','一城一年一条','切片'],
        ['5','成品','时间轴 + 地图','点城溯源、出处回链','页面']
      ].map((r,i)=>{
        const x=18+i*237, y=50, w=204, h=112;
        const live=i===1||i===2;
        return `<g>
          <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${WHITE}" stroke="${live?RED:LINE}" stroke-width="${live?2:1}"/>
          <text x="${x+16}" y="${y+26}" font-size="12" font-weight="700" fill="${RED}">0${r[0]}</text>
          <text x="${x+42}" y="${y+26}" font-size="18" font-weight="700" fill="${INK}">${r[1]}</text>
          <text x="${x+16}" y="${y+56}" font-size="15" fill="${INK}">${r[2]}</text>
          <text x="${x+16}" y="${y+80}" font-size="12.5" fill="${SUB}">${r[3]}</text>
          <rect x="${x+16}" y="${y+92}" width="64" height="20" fill="${LIGHT}"/>
          <text x="${x+48}" y="${y+106}" text-anchor="middle" font-size="11" fill="${SUB}">${r[4]}</text>
          ${i<4?`<path d="M${x+w} ${y+56} L${x+w+30} ${y+56}" stroke="${LINE}" stroke-width="2" marker-end="url(#cp-arrow)"/>`:''}
        </g>`;
      }).join('')}
    </g>
    <line x1="30" y1="205" x2="1170" y2="205" stroke="${LINE}" stroke-width="1" stroke-dasharray="4 6"/>
    <text x="600" y="235" text-anchor="middle" font-size="14" fill="${INK}">每个阶段结束都有可检查的产物</text>
    <text x="600" y="262" text-anchor="middle" font-size="13" fill="${SUB}">缺少产物或未通过检查，不进入下一阶段</text>
  </svg>`;

  D['case-b-layout'] = `<svg viewBox="0 0 900 520" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    <rect x="24" y="36" width="852" height="446" fill="${WHITE}" stroke="${LINE}"/>
    <rect x="24" y="36" width="852" height="44" fill="#F7F7F9" stroke="${LINE}"/>
    <text x="44" y="64" font-size="16" font-weight="600" fill="${INK}">显微镜实验台</text>
    <text x="760" y="64" font-size="12" fill="${SUB}">专注模式 · 主题 · 测验</text>
    <rect x="24" y="80" width="214" height="402" fill="#FAFAFB" stroke="${LINE}"/>
    <text x="44" y="108" font-size="13" fill="${SUB}">课程大纲 16 章</text>
    ${Array.from({length:6}).map((_,i)=>`<rect x="40" y="${124+i*44}" width="182" height="30" fill="${i===0?REDS:'#FFFFFF'}" stroke="${i===0?RED:'#E4E5E9'}"/><text x="52" y="${144+i*44}" font-size="12.5" fill="${i===0?RED:SUB}">0${i+1}  ${['认识显微镜','规范操作','成像特点','低倍换高倍','判断污点','植物细胞'][i]}</text>`).join('')}
    <rect x="250" y="80" width="398" height="402" fill="#22252B"/>
    <ellipse cx="449" cy="330" rx="150" ry="34" fill="#3A3E46"/>
    <rect x="405" y="228" width="88" height="104" fill="#D8D9DD"/>
    <rect x="420" y="196" width="58" height="40" fill="#ECEDF0"/>
    <circle cx="449" cy="188" r="18" fill="#F7F7F9" stroke="#9CA0A8"/>
    <rect x="430" y="300" width="38" height="16" fill="#7C8088"/>
    <circle cx="449" cy="330" r="30" fill="#F1E7D8"/>
    <text x="449" y="458" text-anchor="middle" font-size="12" fill="#9CA0A8">three.js 3D 舞台</text>
    <rect x="660" y="80" width="216" height="402" fill="#FAFAFB" stroke="${LINE}"/>
    ${['知识点详解','实验控件','数据读数'].map((t,i)=>`<rect x="674" y="${96+i*128}" width="188" height="112" fill="${WHITE}" stroke="#E4E5E9"/><text x="688" y="${122+i*128}" font-size="14" font-weight="600" fill="${INK}">${t}</text><text x="688" y="${146+i*128}" font-size="11.5" fill="${SUB}">${['部件名称与作用','物镜 / 光圈 / 反光镜','总倍数与提示'][i]}</text>`).join('')}
    <path d="M238 280 L250 280" stroke="${RED}" stroke-width="2" marker-end="url(#none)"/>
    <text x="130" y="506" text-anchor="middle" font-size="12" fill="${SUB}">课堂顺序</text>
    <text x="449" y="506" text-anchor="middle" font-size="12" fill="${SUB}">实物</text>
    <text x="768" y="506" text-anchor="middle" font-size="12" fill="${SUB}">讲解 + 操作 + 反馈</text>
  </svg>`;

  D['case-b-state'] = `<svg viewBox="0 0 760 460" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${defs('cs')}
    <g>
      ${['物镜','光圈','反光镜','准焦'].map((t,i)=>`<rect x="30" y="${50+i*96}" width="170" height="66" fill="${WHITE}" stroke="${LINE}"/><text x="115" y="${80+i*96}" text-anchor="middle" font-size="13" fill="${SUB}">状态</text><text x="115" y="${102+i*96}" text-anchor="middle" font-size="18" font-weight="600" fill="${INK}">${t}</text>`).join('')}
    </g>
    <circle cx="380" cy="230" r="72" fill="${INK}"/>
    <text x="380" y="224" text-anchor="middle" font-size="18" font-weight="600" fill="${WHITE}">状态</text>
    <text x="380" y="250" text-anchor="middle" font-size="12" fill="#B9BCC4">单一数据源</text>
    <g>
      ${['3D 场景','目镜视野','数据读数'].map((t,i)=>`<rect x="562" y="${64+i*120}" width="168" height="78" fill="${REDS}" stroke="${RED}"/><text x="646" y="${100+i*120}" text-anchor="middle" font-size="17" font-weight="600" fill="${INK}">${t}</text><text x="646" y="${124+i*120}" text-anchor="middle" font-size="11.5" fill="${SUB}">随状态同步</text>`).join('')}
    </g>
    ${[0,1,2,3].map(i=>`<path d="M200 ${83+i*96} L306 230" stroke="${LINE}" stroke-width="1.5" marker-end="url(#cs-arrow)"/>`).join('')}
    ${[0,1,2].map(i=>`<path d="M452 230 L560 ${103+i*120}" stroke="${RED}" stroke-width="1.8" marker-end="url(#cs-arrow-red)"/>`).join('')}
    <text x="380" y="440" text-anchor="middle" font-size="13" fill="${SUB}">任一状态变化，三处必须同步；不同步就是状态流有缺口</text>
  </svg>`;

  D['debug-order'] = `<svg viewBox="0 0 760 420" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${defs('dbg')}
    <rect x="24" y="150" width="170" height="92" fill="${REDS}" stroke="${RED}"/>
    <text x="109" y="182" text-anchor="middle" font-size="14" fill="${RED}">现象</text>
    <text x="109" y="208" text-anchor="middle" font-size="15" font-weight="600" fill="${INK}">切换年份后</text>
    <text x="109" y="230" text-anchor="middle" font-size="15" font-weight="600" fill="${INK}">旧标记残留</text>
    <g>
      ${['筛选条件','数据年份区间','状态更新'].map((t,i)=>`<rect x="240" y="${70+i*104}" width="210" height="72" fill="${WHITE}" stroke="${LINE}"/><text x="258" y="${98+i*104}" font-size="12" font-weight="700" fill="${RED}">0${i+1}</text><text x="288" y="${98+i*104}" font-size="17" font-weight="600" fill="${INK}">${t}</text><text x="258" y="${124+i*104}" font-size="12" fill="${SUB}">${['过滤条件是否漏了旧年份','数据里到底有哪些年份','图层是否在切换时清空'][i]}</text>${i<2?`<path d="M345 ${142+i*104} L345 ${174+i*104}" stroke="${LINE}" stroke-width="2" marker-end="url(#dbg-arrow)"/>`:''}`).join('')}
    </g>
    <path d="M196 196 L238 196" stroke="${LINE}" stroke-width="2" marker-end="url(#dbg-arrow)"/>
    <g>
      ${['数据错','映射错','界面错'].map((t,i)=>`<rect x="520" y="${70+i*104}" width="210" height="72" fill="${WHITE}" stroke="${LINE}"/><text x="538" y="${98+i*104}" font-size="16" font-weight="600" fill="${INK}">${t}</text><text x="538" y="${124+i*104}" font-size="12" fill="${SUB}">${['回到原始页核对','检查字段到图层的对应','检查切换时的清空逻辑'][i]}</text>`).join('')}
    </g>
    <path d="M452 340 L518 340" stroke="${LINE}" stroke-width="2" marker-end="url(#dbg-arrow)"/>
    <text x="380" y="402" text-anchor="middle" font-size="13" fill="${SUB}">先按顺序排查，再归因；不要一上来就改页面</text>
  </svg>`;

  D['iteration-loop'] = `<svg viewBox="0 0 760 460" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${defs('it')}
    <circle cx="380" cy="230" r="160" fill="none" stroke="${LIGHT}" stroke-width="1.5" stroke-dasharray="3 7"/>
    <circle cx="380" cy="230" r="62" fill="${INK}"/>
    <text x="380" y="224" text-anchor="middle" font-size="18" font-weight="600" fill="${WHITE}">一轮</text>
    <text x="380" y="248" text-anchor="middle" font-size="12" fill="#B9BCC4">只加约束，不推倒</text>
    <g>
      ${[
        ['写规则',380,62],
        ['让智能体实现',538,160],
        ['按清单验',498,344],
        ['记不符合项',262,344],
        ['改规则',222,160]
      ].map(n=>`<g><rect x="${n[1]-88}" y="${n[2]-30}" width="176" height="60" fill="${WHITE}" stroke="${LINE}"/><text x="${n[1]}" y="${n[2]+6}" text-anchor="middle" font-size="16" font-weight="600" fill="${INK}">${n[0]}</text></g>`).join('')}
    </g>
    <g fill="none" stroke="${RED}" stroke-width="2">
      <path d="M446 88 A150 150 0 0 1 500 128" marker-end="url(#it-arrow-red)"/>
      <path d="M546 206 A150 150 0 0 1 524 300" marker-end="url(#it-arrow-red)"/>
      <path d="M440 372 A150 150 0 0 1 320 372" marker-end="url(#it-arrow-red)"/>
      <path d="M236 300 A150 150 0 0 1 214 206" marker-end="url(#it-arrow-red)"/>
      <path d="M260 128 A150 150 0 0 1 314 88" marker-end="url(#it-arrow-red)"/>
    </g>
  </svg>`;

  D['tool-ladder'] = `<svg viewBox="0 0 760 420" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${defs('tl')}
    <g>
      ${[
        ['01','脚本','一次性逻辑','跑一次','scripts/xxx.py',260,'#FFFFFF',INK,''],
        ['02','工具','带参数、可被调用','跑两次','CLI + --help',150,'#F7F7F9',INK,''],
        ['03','技能','说明何时用、怎么用、何时停','跑三次','SKILL.md + 脚本',40,REDS,RED,'red']
      ].map(r=>{
        const [num,name,what,when,carrier,y,fill,tone,tag]=r;
        return `<g>
          <rect x="24" y="${y}" width="684" height="92" fill="${fill}" stroke="${tag==='red'?RED:LINE}"/>
          <text x="42" y="${y+30}" font-size="12" font-weight="700" fill="${RED}">${num}</text>
          <text x="72" y="${y+32}" font-size="23" font-weight="700" fill="${INK}">${name}</text>
          <text x="190" y="${y+31}" font-size="14" fill="${SUB}">${what}</text>
          <text x="190" y="${y+59}" font-size="13" fill="${tag==='red'?RED:SUB}">${when}</text>
          <text x="430" y="${y+31}" font-size="13" fill="${SUB}">载体</text>
          <text x="430" y="${y+57}" font-size="13" fill="${tag==='red'?RED:INK}">${carrier}</text>
        </g>`;
      }).join('')}
    </g>
    <path d="M728 306 L728 262" stroke="${RED}" stroke-width="2" marker-end="url(#tl-arrow-red)"/>
    <path d="M728 196 L728 152" stroke="${RED}" stroke-width="2" marker-end="url(#tl-arrow-red)"/>
    <text x="380" y="398" text-anchor="middle" font-size="13" fill="${SUB}">判断标准看同一流程跑第几遍，不看代码写得多不多</text>
  </svg>`;

  D['three-gates'] = `<svg viewBox="0 0 900 360" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${defs('tg')}
    <line x1="30" y1="270" x2="870" y2="270" stroke="${LINE}" stroke-width="1.5"/>
    ${[
      ['01','回答正确','抽一条回原页核对','幻觉 / 资料不对',120],
      ['02','运行成功','正常 / 边界 / 异常','流程有缺口',400],
      ['03','结果可靠','换人同口径重算','口径 / 方法问题',680]
    ].map(r=>{
      const [n,t,how,fail,x]=r;
      return `<g>
        <path d="M${x-70} 270 L${x-70} 110 A70 70 0 0 1 ${x} 40 A70 70 0 0 1 ${x+70} 110 L${x+70} 270" fill="${WHITE}" stroke="${LINE}"/>
        <text x="${x}" y="86" text-anchor="middle" font-size="12" font-weight="700" fill="${RED}">${n}</text>
        <text x="${x}" y="118" text-anchor="middle" font-size="19" font-weight="700" fill="${INK}">${t}</text>
        <text x="${x}" y="146" text-anchor="middle" font-size="12" fill="${SUB}">${how}</text>
        <text x="${x}" y="196" text-anchor="middle" font-size="11.5" fill="${RED}">不通过：${fail}</text>
      </g>`;
    }).join('')}
    <path d="M210 270 L300 270" stroke="${LINE}" stroke-width="2" marker-end="url(#tg-arrow)"/>
    <path d="M490 270 L580 270" stroke="${LINE}" stroke-width="2" marker-end="url(#tg-arrow)"/>
    <text x="450" y="330" text-anchor="middle" font-size="13" fill="${SUB}">三档不可互替：跑通不等于答对，答对不等于结论可靠</text>
  </svg>`;

  D['task-chain'] = `<svg viewBox="0 0 1100 300" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${defs('tc')}
    <g>
      ${[
        ['解析','raw.md','middle_json',30],
        ['抽取','fields.csv','exceptions.csv',240],
        ['清洗','clean.csv','口径说明',450],
        ['分析','stats.png','labels.csv',660],
        ['交付','report.md','页面 / CLI',870]
      ].map((r,i)=>{
        const [t,a,b,x]=r;
        return `<g>
          <rect x="${x}" y="62" width="170" height="82" fill="${i===4?REDS:WHITE}" stroke="${i===4?RED:LINE}"/>
          <text x="${x+16}" y="90" font-size="12" font-weight="700" fill="${RED}">0${i+1}</text>
          <text x="${x+44}" y="90" font-size="18" font-weight="700" fill="${INK}">${t}</text>
          <text x="${x+16}" y="116" font-size="12" fill="${SUB}">${a}</text>
          <text x="${x+16}" y="134" font-size="12" fill="${SUB}">${b}</text>
          ${i<4?`<path d="M${x+170} 103 L${x+198} 103" stroke="${LINE}" stroke-width="2" marker-end="url(#tc-arrow)"/>`:''}
        </g>`;
      }).join('')}
    </g>
    <g>
      ${[200,410,620,830].map((x,i)=>`<path d="M${x} 158 L${x} 196" stroke="${LINE}" stroke-width="1.5"/><rect x="${x-9}" y="196" width="18" height="18" fill="${WHITE}" stroke="${RED}" transform="rotate(45 ${x} 205)"/>`).join('')}
    </g>
    <text x="515" y="252" text-anchor="middle" font-size="13" fill="${SUB}">每个节点之间是检查点：产物齐、数量对、能回原页，才进下一步</text>
  </svg>`;

  D['knowledge-map'] = `<svg viewBox="0 0 1100 600" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    <text x="30" y="28" font-size="13" fill="${SUB}">同一套能力，沿数据链的五个位置各管一个阶段</text>
    <g>
      ${['解析','抽取','分析','呈现','复用'].map((t,i)=>`<text x="${255+i*168}" y="66" text-anchor="middle" font-size="15" font-weight="600" fill="${INK}">${t}</text>`).join('')}
      ${['模型层','运行层','工具层','控制层','交付层'].map((t,i)=>`<text x="30" y="${130+i*96}" font-size="14" font-weight="600" fill="${SUB}">${t}</text>`).join('')}
    </g>
    <g stroke="${LINE}" stroke-width="1">
      ${Array.from({length:6}).map((_,i)=>`<line x1="170" y1="${88+i*96}" x2="1050" y2="${88+i*96}"/>`).join('')}
      ${Array.from({length:6}).map((_,i)=>`<line x1="${190+i*168}" y1="88" x2="${190+i*168}" y2="568"/>`).join('')}
    </g>
    <g font-size="12.5" fill="${INK}">
      ${[
        [0,1,'字段语义判断'],
        [0,2,'主题 / 方法归类'],
        [1,0,'Claude Code / Codex / WorkBuddy（贯穿）'],
        [1,4,'SKILL.md'],
        [2,0,'MinerU'], [2,1,'抽取脚本'], [2,2,'Pandas'], [2,3,'两个互动应用'], [2,4,'CLI + --help'],
        [3,0,'异常清单'], [3,1,'字段契约'], [3,2,'抽样复核'], [3,3,'质检清单'], [3,4,'三档验收'],
        [4,0,'Markdown'], [4,1,'fields.csv'], [4,2,'统计图 / 标签表'], [4,3,'页面'], [4,4,'Skill 包']
      ].map(r=>{
        const [row,col,label]=r;
        const x=190+col*168+8, y=88+row*96+8;
        if(row===1&&col===0){return `<rect x="${x}" y="${y}" width="150" height="76" fill="${INK}"/><text x="${x+10}" y="${y+28}" font-size="12" fill="${WHITE}">Claude Code</text><text x="${x+10}" y="${y+46}" font-size="12" fill="${WHITE}">Codex</text><text x="${x+10}" y="${y+64}" font-size="12" fill="${WHITE}">WorkBuddy</text>`;}
        return `<rect x="${x}" y="${y}" width="150" height="76" fill="${WHITE}" stroke="#E4E5E9"/><text x="${x+10}" y="${y+44}" font-size="12.5" fill="${INK}">${label}</text>`;
      }).join('')}
    </g>
    <text x="550" y="590" text-anchor="middle" font-size="12" fill="${SUB}">横向是数据链，纵向是五层；每个格子都能指回本讲的一个页面与一件产物</text>
  </svg>`;

  D['failure-quadrant'] = `<svg viewBox="0 0 760 500" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    <line x1="380" y1="40" x2="380" y2="440" stroke="${LINE}" stroke-width="1.5"/>
    <line x1="40" y1="240" x2="720" y2="240" stroke="${LINE}" stroke-width="1.5"/>
    <g>
      <rect x="55" y="55" width="300" height="165" fill="${WHITE}" stroke="${LINE}"/>
      <text x="75" y="88" font-size="13" font-weight="700" fill="${RED}">01</text>
      <text x="105" y="88" font-size="19" font-weight="700" fill="${INK}">规则没写清？</text>
      <text x="75" y="120" font-size="13.5" fill="${SUB}">补判据与反例</text>
      <text x="75" y="150" font-size="12" fill="${SUB}">“总结得准确”不能当规则</text>
      <text x="75" y="172" font-size="12" fill="${SUB}">“每条结论带页码与引句”才是</text>
      <rect x="405" y="55" width="300" height="165" fill="${WHITE}" stroke="${LINE}"/>
      <text x="425" y="88" font-size="13" font-weight="700" fill="${RED}">02</text>
      <text x="455" y="88" font-size="19" font-weight="700" fill="${INK}">流程缺一步？</text>
      <text x="425" y="120" font-size="13.5" fill="${SUB}">加检查点或状态记录</text>
      <text x="425" y="150" font-size="12" fill="${SUB}">没有异常清单，就不知道少了谁</text>
      <text x="425" y="172" font-size="12" fill="${SUB}">没有状态文件，就只能整批重跑</text>
      <rect x="55" y="260" width="300" height="165" fill="${WHITE}" stroke="${LINE}"/>
      <text x="75" y="293" font-size="13" font-weight="700" fill="${RED}">03</text>
      <text x="105" y="293" font-size="19" font-weight="700" fill="${INK}">工具不够？</text>
      <text x="75" y="325" font-size="13.5" fill="${SUB}">换工具或补脚本</text>
      <text x="75" y="355" font-size="12" fill="${SUB}">解析器不支持 OFD，就换入口</text>
      <text x="75" y="377" font-size="12" fill="${SUB}">不要用更强的模型硬补格式问题</text>
      <rect x="405" y="260" width="300" height="165" fill="${WHITE}" stroke="${LINE}"/>
      <text x="425" y="293" font-size="13" font-weight="700" fill="${RED}">04</text>
      <text x="455" y="293" font-size="19" font-weight="700" fill="${INK}">模型判断不了？</text>
      <text x="425" y="325" font-size="13.5" fill="${SUB}">拆任务、换模型或加人工</text>
      <text x="425" y="355" font-size="12" fill="${SUB}">先抽名称再归类，比一步到位稳</text>
      <text x="425" y="377" font-size="12" fill="${SUB}">高风险判断保留人工确认</text>
    </g>
    <text x="380" y="482" text-anchor="middle" font-size="12" fill="${SUB}">先判断问题落在哪一类，再决定改什么；不要用“再生成一次”代替诊断</text>
  </svg>`;

  D['independent-check'] = `<svg viewBox="0 0 760 420" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${defs('ic')}
    <rect x="30" y="170" width="150" height="76" fill="${WHITE}" stroke="${LINE}"/>
    <text x="105" y="202" text-anchor="middle" font-size="15" font-weight="600" fill="${INK}">字段表</text>
    <text x="105" y="226" text-anchor="middle" font-size="12" fill="${SUB}">值 + 引句 + 页码</text>
    <rect x="250" y="70" width="180" height="72" fill="${WHITE}" stroke="${LINE}"/>
    <text x="340" y="100" text-anchor="middle" font-size="14" font-weight="600" fill="${INK}">主路径：脚本计算</text>
    <text x="340" y="124" text-anchor="middle" font-size="12" fill="${SUB}">Pandas / 固定口径</text>
    <rect x="250" y="274" width="180" height="72" fill="${REDS}" stroke="${RED}"/>
    <text x="340" y="304" text-anchor="middle" font-size="14" font-weight="600" fill="${INK}">复核路径：另一会话</text>
    <text x="340" y="328" text-anchor="middle" font-size="12" fill="${SUB}">只给字段表与口径</text>
    <rect x="510" y="170" width="130" height="76" fill="${WHITE}" stroke="${LINE}"/>
    <text x="575" y="202" text-anchor="middle" font-size="14" font-weight="600" fill="${INK}">差异表</text>
    <text x="575" y="226" text-anchor="middle" font-size="12" fill="${SUB}">逐项比对</text>
    <path d="M182 200 C215 200 215 106 248 106" fill="none" stroke="${LINE}" stroke-width="2" marker-end="url(#ic-arrow)"/>
    <path d="M182 216 C215 216 215 310 248 310" fill="none" stroke="${RED}" stroke-width="2" marker-end="url(#ic-arrow-red)"/>
    <path d="M432 106 C470 106 470 196 508 196" fill="none" stroke="${LINE}" stroke-width="2" marker-end="url(#ic-arrow)"/>
    <path d="M432 310 C470 310 470 220 508 220" fill="none" stroke="${RED}" stroke-width="2" marker-end="url(#ic-arrow-red)"/>
    <text x="380" y="386" text-anchor="middle" font-size="13" fill="${SUB}">两条路径必须独立：同一上下文里“再算一遍”等于自我确认</text>
  </svg>`;

  D['section-mark'] = `<svg viewBox="0 0 520 520" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    <circle cx="260" cy="260" r="190" fill="none" stroke="${RED}" stroke-width="1.5" opacity="0.35"/>
    <circle cx="260" cy="260" r="130" fill="none" stroke="${RED}" stroke-width="1" opacity="0.2"/>
    <line x1="70" y1="260" x2="450" y2="260" stroke="${RED}" stroke-width="1" opacity="0.25"/>
    <line x1="260" y1="70" x2="260" y2="450" stroke="${RED}" stroke-width="1" opacity="0.25"/>
    <rect x="180" y="180" width="160" height="160" fill="none" stroke="${RED}" stroke-width="1" opacity="0.15" transform="rotate(45 260 260)"/>
  </svg>`;

  D['cover-bg'] = `<svg viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    <g opacity="0.55">
      <circle cx="1690" cy="210" r="300" fill="none" stroke="#D9DAE0" stroke-width="1.2"/>
      <circle cx="1690" cy="210" r="210" fill="none" stroke="#D9DAE0" stroke-width="1"/>
      <circle cx="1690" cy="210" r="120" fill="none" stroke="#D9DAE0" stroke-width="1"/>
      <path d="M0 860 L560 860 L760 1040 L0 1040 Z" fill="#EDEEF2" opacity="0.55"/>
      <path d="M0 930 L470 930 L620 1060 L0 1060 Z" fill="#E4E5EA" opacity="0.5"/>
      <line x1="120" y1="0" x2="120" y2="1080" stroke="#E7E8EC" stroke-width="1"/>
      <line x1="0" y1="120" x2="1920" y2="120" stroke="#E7E8EC" stroke-width="1"/>
    </g>
  </svg>`;

  window.DIAGRAMS = D;
  if (typeof module !== 'undefined') module.exports = D;
})();
