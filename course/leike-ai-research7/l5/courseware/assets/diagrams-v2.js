/* 第五讲 v2.0 新增图形库：全部内联 SVG，离线可用。与 diagrams.js 合并使用。 */
(function () {
  const F = 'PingFang SC, Hiragino Sans GB, Noto Sans SC, Microsoft YaHei, sans-serif';
  const INK = '#17181C', SUB = '#5C626C', LINE = '#C9CBD2', LIGHT = '#ECEDF0', RED = '#FB3C31', REDS = '#FDE7E5', WHITE = '#FFFFFF';

  function marker(id) {
    return `<defs><marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${INK}"/></marker>
    <marker id="${id}-r" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${RED}"/></marker></defs>`;
  }
  function box(x, y, w, h, title, desc, opts = {}) {
    const fill = opts.red ? RED : (opts.soft ? REDS : WHITE);
    const stroke = opts.red || opts.soft ? RED : LINE;
    const tcolor = opts.red ? WHITE : INK;
    const dcolor = opts.red ? '#FFD9D5' : SUB;
    const num = opts.num ? `<text x="${x + 12}" y="${y + 20}" font-size="12" font-weight="700" fill="${opts.red ? WHITE : RED}">${opts.num}</text>` : '';
    const titleY = opts.num ? y + 42 : y + 32;
    const descY = opts.num ? y + 68 : y + 58;
    return `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}"/>
      ${num}<text x="${x + 16}" y="${titleY}" font-size="${opts.fs || 18}" font-weight="600" fill="${tcolor}">${title}</text>
      ${desc ? `<text x="${x + 16}" y="${descY}" font-size="${opts.dfs || 13}" fill="${dcolor}">${desc}</text>` : ''}</g>`;
  }
  function arrow(x1, y1, x2, y2, red) {
    return `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${red ? RED : LINE}" stroke-width="2" marker-end="url(#${red ? 'arr-r' : 'arr'})"/>`;
  }
  function curve(mu, sigma, W, H, xmin, xmax) {
    let d = '';
    for (let i = 0; i <= 160; i++) {
      const x = xmin + (xmax - xmin) * i / 160;
      const y = Math.exp(-((x - mu) ** 2) / (2 * sigma * sigma)) / (sigma * Math.sqrt(2 * Math.PI));
      const px = (x - xmin) / (xmax - xmin) * W;
      const py = H - y * H / 0.85;
      d += (i ? ' L' : 'M') + px.toFixed(1) + ' ' + py.toFixed(1);
    }
    return d;
  }

  const D = {};

  D['cover-bg-v2'] = `<svg viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    <g opacity="0.5"><circle cx="1640" cy="230" r="320" fill="none" stroke="#D9DAE0" stroke-width="1.2"/>
    <circle cx="1640" cy="230" r="220" fill="none" stroke="#D9DAE0"/>
    <circle cx="1640" cy="230" r="120" fill="none" stroke="#D9DAE0"/>
    <path d="M0 880 L620 880 L820 1060 L0 1060 Z" fill="#EDEEF2" opacity="0.5"/>
    <line x1="120" y1="0" x2="120" y2="1080" stroke="#E7E8EC"/></g></svg>`;

  D['work-modes'] = `<svg viewBox="0 0 920 500" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${marker('wm')}
    <text x="24" y="30" font-size="14" fill="${SUB}" letter-spacing="1">能力边界</text>
    ${box(24, 54, 272, 300, '对话生成', '回文字，结果留在聊天记录', { num: '01' })}
    ${box(324, 54, 272, 300, '工具辅助', '查、算、画，不直接碰文件夹', { num: '02' })}
    ${box(624, 54, 272, 300, '自主执行', '读写文件、运行命令、按报错修改', { num: '03', red: true })}
    <g font-size="13" fill="${SUB}">
      <text x="40" y="150">输入：粘贴的文字</text><text x="40" y="178">输出：一段回答</text><text x="40" y="206">交付：对话记录</text>
      <text x="340" y="150">输入：文字 + 工具返回</text><text x="340" y="178">输出：答案、图表、附件</text><text x="340" y="206">交付：对话里的文件</text>
      <text x="640" y="150" fill="#FFD9D5">输入：授权目录里的文件</text><text x="640" y="178" fill="#FFD9D5">输出：文件、命令结果、日志</text><text x="640" y="206" fill="#FFD9D5">交付：硬盘上的产物</text>
    </g>
    <g font-size="13" font-weight="600">
      <text x="640" y="262" fill="${WHITE}">读文件</text><text x="748" y="262" fill="${WHITE}">写文件</text><text x="856" y="262" fill="${WHITE}">跑命令</text>
    </g>
    <path d="M40 296 H880" stroke="${LINE}" stroke-width="1"/>
    <text x="24" y="340" font-size="13" fill="${SUB}">配置成本低</text>
    <path d="M120 332 H860" stroke="${RED}" stroke-width="2" marker-end="url(#wm-r)"/>
    <text x="784" y="340" font-size="13" fill="${RED}">验收成本高</text>
    <text x="24" y="420" font-size="15" fill="${INK}" font-weight="600">判断只看三条：能读指定文件、能把结果写成文件、能运行命令并根据返回继续。</text>
    <text x="24" y="452" font-size="14" fill="${SUB}">只做一次、只出文字的任务，用对话产品更省事。</text>
  </svg>`;

  D['code-run'] = `<svg viewBox="0 0 920 420" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${marker('cr')}
    <text x="24" y="28" font-size="14" fill="${SUB}">你负责</text><text x="430" y="28" font-size="14" fill="${SUB}">工具负责</text>
    ${box(24, 54, 190, 96, '需求文本', '目标、输入、输出、验收', { num: '01' })}
    ${box(244, 54, 190, 96, 'AI 生成文件', 'index.html / 脚本', { num: '02' })}
    ${box(464, 54, 190, 96, '运行环境', '浏览器 / Python / 终端', { num: '03', soft: true })}
    ${box(684, 54, 190, 96, '运行结果', '页面、输出文件、报错', { num: '04' })}
    ${arrow(214, 102, 240, 102)}${arrow(434, 102, 460, 102, true)}${arrow(654, 102, 680, 102)}
    <line x1="214" y1="26" x2="214" y2="170" stroke="${LIGHT}" stroke-width="1" stroke-dasharray="3 5"/>
    <line x1="434" y1="26" x2="434" y2="170" stroke="${LINE}" stroke-width="1" stroke-dasharray="3 5"/>
    <line x1="654" y1="26" x2="654" y2="170" stroke="${LIGHT}" stroke-width="1" stroke-dasharray="3 5"/>
    <rect x="24" y="210" width="850" height="150" fill="${WHITE}" stroke="${LINE}"/>
    <text x="48" y="244" font-size="15" font-weight="600" fill="${INK}">生成的是文本，运行的是环境</text>
    <text x="48" y="276" font-size="14" fill="${SUB}">AI 写字，浏览器解析 HTML、执行 JavaScript，再把结果显示出来。</text>
    <text x="48" y="304" font-size="14" fill="${SUB}">Python 脚本由解释器执行，读文件、算结果、写文件。</text>
    <text x="48" y="332" font-size="14" fill="${RED}">常见错误：把“能生成代码”当成“能运行代码”。</text>
  </svg>`;

  D['app-types'] = `<svg viewBox="0 0 780 560" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${marker('at')}
    ${box(120, 90, 270, 160, '参数交互型', '拖参数，看公式结果变化', { dfs: 13 })}
    ${box(420, 90, 280, 160, '数据可视化型', '筛选、点击，查看数据与出处', { dfs: 13 })}
    ${box(120, 290, 270, 170, '规则仿真型', '按步骤操作，看规则反馈', { dfs: 13 })}
    ${box(420, 290, 280, 170, '3D 场景交互型', '旋转、缩放、拆解部件', { dfs: 13, red: true })}
    <text x="440" y="430" font-size="12" fill="#FFD9D5">显微镜实验台</text>
    <text x="130" y="430" font-size="12" fill="${SUB}">正态分布演示</text>
    <text x="430" y="230" font-size="12" fill="${SUB}">江山时序</text>
    <text x="130" y="230" font-size="12" fill="${SUB}">函数图像、复利</text>
  </svg>`;

  D['dev-cycle'] = `<svg viewBox="0 0 920 440" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${marker('dc')}
    ${box(24, 70, 160, 120, '需求', '一页说明', { num: '01' })}
    ${box(204, 70, 160, 120, '生成', '第一版文件', { num: '02' })}
    ${box(384, 70, 160, 120, '运行', '页面 / 输出', { num: '03', soft: true })}
    ${box(564, 70, 160, 120, '修改', '新版本 + 记录', { num: '04' })}
    ${box(744, 70, 152, 120, '验收', '验收记录', { num: '05', red: true })}
    ${arrow(184, 130, 200, 130)}${arrow(364, 130, 380, 130)}${arrow(544, 130, 560, 130, true)}${arrow(724, 130, 740, 130)}
    <path d="M820 194 C820 300 120 300 104 198" fill="none" stroke="${RED}" stroke-width="2" marker-end="url(#dc)"/>
    <text x="390" y="292" font-size="14" fill="${RED}">验收不通过，回到需求或修改</text>
    <text x="24" y="360" font-size="15" font-weight="600" fill="${INK}">三条纪律</text>
    <text x="24" y="390" font-size="14" fill="${SUB}">验收标准先写；每次只改一件事；改完必须重新运行。</text>
  </svg>`;

  D['content-vs-app'] = `<svg viewBox="0 0 900 480" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${marker('cva')}
    <rect x="30" y="60" width="250" height="330" fill="${WHITE}" stroke="${LINE}"/>
    <text x="52" y="96" font-size="18" font-weight="600" fill="${INK}">内容</text>
    <text x="52" y="126" font-size="13" fill="${SUB}">讲义、摘要、报告</text>
    <g fill="${LIGHT}"><rect x="52" y="150" width="200" height="8"/><rect x="52" y="174" width="180" height="8"/><rect x="52" y="198" width="210" height="8"/><rect x="52" y="222" width="160" height="8"/><rect x="52" y="246" width="190" height="8"/></g>
    <text x="52" y="300" font-size="13" fill="${SUB}">读者阅读后理解</text>
    <rect x="620" y="60" width="250" height="330" fill="${WHITE}" stroke="${RED}"/>
    <rect x="638" y="82" width="214" height="24" fill="${RED}"/>
    <g fill="#E7E8EC"><rect x="638" y="122" width="214" height="8"/><rect x="638" y="150" width="120" height="10"/><rect x="638" y="190" width="214" height="50"/></g>
    <text x="638" y="270" font-size="13" fill="${SUB}">用户改参数，看结果</text>
    <text x="638" y="300" font-size="13" fill="${SUB}">换一组输入仍能运行</text>
    <g font-size="14" fill="${INK}">
      <text x="330" y="120" font-weight="600">应用多出四样东西</text>
      <text x="330" y="156">输入：参数、文件</text>
      <text x="330" y="188">状态：当前取值</text>
      <text x="330" y="220">规则：公式、判断</text>
      <text x="330" y="252">重复运行：换输入仍可用</text>
    </g>
    <text x="330" y="320" font-size="13" fill="${RED}">验收方式也不同</text>
    <text x="330" y="346" font-size="13" fill="${SUB}">内容看事实与表达</text>
    <text x="330" y="370" font-size="13" fill="${SUB}">应用看功能、边界与复现</text>
  </svg>`;

  D['file-formats'] = `<svg viewBox="0 0 920 500" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${box(24, 40, 210, 190, 'Markdown', '人读：文档与笔记', { num: '01' })}
    ${box(250, 40, 210, 190, 'CSV', '表读：行与列', { num: '02' })}
    ${box(476, 40, 210, 190, 'JSON', '程序读：键值对', { num: '03', soft: true })}
    ${box(702, 40, 194, 190, 'HTML', '浏览器读：页面', { num: '04' })}
    <g font-size="12" fill="${SUB}" font-family="SF Mono, Menlo, monospace">
      <text x="40" y="140">## 方法</text><text x="40" y="162">- 样本 1284</text><text x="40" y="184">- 年份 2026</text>
      <text x="266" y="140">id,value</text><text x="266" y="162">L017,1284</text><text x="266" y="184">L018,356</text>
      <text x="492" y="140">{"year": -156,</text><text x="492" y="162"> "place": "长安"}</text>
      <text x="718" y="140">&lt;p&gt;正文&lt;/p&gt;</text><text x="718" y="162">&lt;button&gt;重置&lt;/button&gt;</text>
    </g>
    <text x="24" y="280" font-size="15" font-weight="600" fill="${INK}">选择标准</text>
    <text x="24" y="312" font-size="14" fill="${SUB}">要读用 Markdown；要算用 CSV；要给程序用 JSON；要给浏览器看用 HTML。</text>
    <text x="24" y="344" font-size="14" fill="${RED}">CSV 是工作数据，JSON 是应用数据。JSON 由脚本从 CSV 生成，不手工维护两份。</text>
    <text x="24" y="390" font-size="13" fill="${SUB}">常见错误：CSV 逗号未加引号导致列错位；JSON 用中文引号；Markdown 表格当数据源。</text>
  </svg>`;

  D['model-agent'] = `<svg viewBox="0 0 820 520" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    <rect x="30" y="40" width="760" height="430" fill="${WHITE}" stroke="${LINE}"/>
    <rect x="60" y="70" width="700" height="370" fill="#FAFAFB" stroke="${LINE}"/>
    <text x="78" y="96" font-size="14" fill="${SUB}">编程智能体</text>
    <rect x="300" y="190" width="220" height="120" fill="${RED}"/>
    <text x="410" y="238" text-anchor="middle" font-size="22" font-weight="700" fill="${WHITE}">大语言模型</text>
    <text x="410" y="268" text-anchor="middle" font-size="13" fill="#FFD9D5">理解、判断、生成</text>
    <g font-size="14" fill="${INK}">
      <rect x="90" y="140" width="170" height="54" fill="${WHITE}" stroke="${LINE}"/><text x="108" y="173">项目文件与规则</text>
      <rect x="90" y="230" width="170" height="54" fill="${WHITE}" stroke="${LINE}"/><text x="108" y="263">工具与命令</text>
      <rect x="90" y="320" width="170" height="54" fill="${WHITE}" stroke="${LINE}"/><text x="108" y="353">状态与日志</text>
      <rect x="560" y="140" width="170" height="54" fill="${WHITE}" stroke="${LINE}"/><text x="578" y="173">权限与确认</text>
      <rect x="560" y="230" width="170" height="54" fill="${WHITE}" stroke="${LINE}"/><text x="578" y="263">执行循环</text>
      <rect x="560" y="320" width="170" height="54" fill="${WHITE}" stroke="${LINE}"/><text x="578" y="353">结果写回文件</text>
    </g>
    <g stroke="${LINE}" stroke-width="1.5">
      <path d="M260 168 L298 220"/><path d="M260 257 L298 257"/><path d="M260 347 L298 292"/>
      <path d="M522 220 L558 168"/><path d="M522 257 L558 257"/><path d="M522 292 L558 347"/>
    </g>
    <text x="410" y="450" text-anchor="middle" font-size="13" fill="${SUB}">模型只生成文本；读写文件、运行命令由外层完成。</text>
  </svg>`;

  D['normal-dist'] = `<svg viewBox="0 0 780 480" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    <line x1="70" y1="400" x2="730" y2="400" stroke="${LINE}" stroke-width="1.5"/>
    <line x1="400" y1="60" x2="400" y2="400" stroke="${LIGHT}" stroke-width="1" stroke-dasharray="4 5"/>
    <path d="${curve(0, 1, 660, 330, -3.4, 3.4)}" transform="translate(70,40)" fill="none" stroke="${INK}" stroke-width="2.5"/>
    <path d="${curve(1.4, 0.62, 660, 330, -3.4, 3.4)}" transform="translate(70,40)" fill="none" stroke="${RED}" stroke-width="2.5"/>
    <path d="M70 400 L70 370" stroke="${INK}"/>
    <text x="400" y="432" text-anchor="middle" font-size="14" fill="${SUB}">x</text>
    <text x="70" y="448" font-size="13" fill="${SUB}">μ = 0，σ = 1</text>
    <text x="560" y="448" font-size="13" fill="${RED}">μ = 1.4，σ = 0.62</text>
    <text x="400" y="80" text-anchor="middle" font-size="13" fill="${SUB}">均值决定位置，标准差决定宽窄</text>
    <path d="M70 400 L70 200" stroke="${RED}" stroke-width="1" stroke-dasharray="4 4"/>
    <text x="80" y="196" font-size="12" fill="${RED}">±1σ 区间约 68%</text>
  </svg>`;

  D['debug-flow'] = `<svg viewBox="0 0 920 360" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${marker('df')}
    ${box(20, 60, 135, 100, '打开', '页面或脚本', { num: '01', fs: 17 })}
    ${box(173, 60, 135, 100, '看画面', '白屏 / 错位', { num: '02', fs: 17 })}
    ${box(326, 60, 135, 100, '看控制台', '第一条报错', { num: '03', fs: 17, soft: true })}
    ${box(479, 60, 135, 100, '定位', '文件与行号', { num: '04', fs: 17 })}
    ${box(632, 60, 135, 100, '修改', '一次一处', { num: '05', fs: 17 })}
    ${box(785, 60, 115, 100, '重跑', '同一组检查', { num: '06', fs: 17, red: true })}
    ${arrow(155, 110, 169, 110)}${arrow(308, 110, 322, 110)}${arrow(461, 110, 475, 110, true)}${arrow(614, 110, 628, 110)}${arrow(767, 110, 781, 110)}
    <text x="20" y="230" font-size="15" font-weight="600" fill="${INK}">顺序不能反</text>
    <text x="20" y="262" font-size="14" fill="${SUB}">先读第一条报错，再做最小复现；不要一次改十处。</text>
    <text x="20" y="292" font-size="14" fill="${SUB}">结果对了也要记录原因与修法，下一次才能复用。</text>
  </svg>`;

  D['data-types'] = `<svg viewBox="0 0 920 480" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${marker('dt')}
    <text x="20" y="30" font-size="14" fill="${SUB}">从难到易</text>
    ${box(20, 60, 270, 250, '非结构化', '', { num: '01' })}
    ${box(325, 60, 270, 250, '半结构化', '', { num: '02', soft: true })}
    ${box(630, 60, 270, 250, '结构化', '', { num: '03' })}
    ${arrow(290, 185, 321, 185)}${arrow(595, 185, 626, 185, true)}
    <g font-size="13" fill="${SUB}">
      <text x="36" y="130">PDF 正文、书影、访谈录音</text><text x="36" y="158">处理：OCR、解析、抽取</text><text x="36" y="186">难点：版面与阅读顺序</text>
      <text x="341" y="130">带标题的 Markdown</text><text x="341" y="158">处理：解析标记、按字段抽取</text><text x="341" y="186">难点：层级与定位</text>
      <text x="646" y="130">一行一条记录</text><text x="646" y="158">处理：统计、筛选、绘图</text><text x="646" y="186">难点：字段定义与口径</text>
    </g>
    <text x="20" y="360" font-size="15" font-weight="600" fill="${INK}">结构化不是“转成文字”，而是“文字 + 字段 + 位置”。</text>
    <text x="20" y="392" font-size="14" fill="${SUB}">本讲主线：非结构化 PDF → 半结构化 Markdown/JSON → 结构化字段表 → 应用数据。</text>
  </svg>`;

  D['ocr-flow'] = `<svg viewBox="0 0 920 420" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${marker('of')}
    ${box(16, 60, 138, 110, '图像', '扫描页 / 照片', { num: '01', fs: 17 })}
    ${box(170, 60, 138, 110, '预处理', '去噪、纠偏', { num: '02', fs: 17 })}
    ${box(324, 60, 138, 110, '检测', '找文字区域', { num: '03', fs: 17 })}
    ${box(478, 60, 138, 110, '识别', '图像转文字', { num: '04', fs: 17, soft: true })}
    ${box(632, 60, 138, 110, '版面分析', '阅读顺序与块', { num: '05', fs: 17 })}
    ${box(786, 60, 118, 110, '结构化', '页 + 块 + 坐标', { num: '06', fs: 17, red: true })}
    ${arrow(154, 115, 166, 115)}${arrow(308, 115, 320, 115)}${arrow(462, 115, 474, 115)}${arrow(616, 115, 628, 115, true)}${arrow(770, 115, 782, 115)}
    <text x="16" y="236" font-size="15" font-weight="600" fill="${INK}">识别出字只是第一步</text>
    <text x="16" y="268" font-size="14" fill="${SUB}">版面分析决定标题、正文、表格、页眉页脚的边界，以及阅读顺序。</text>
    <text x="16" y="300" font-size="14" fill="${RED}">字符准确率高，不代表字段准确率高；字段值必须回原图核对。</text>
    <text x="16" y="344" font-size="13" fill="${SUB}">常见错误：只看文字通顺，不核对页码与版面；把识别结果直接当最终数据。</text>
  </svg>`;

  D['parse-output'] = `<svg viewBox="0 0 900 500" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${marker('po')}
    <rect x="30" y="50" width="230" height="360" fill="${WHITE}" stroke="${LINE}"/>
    <text x="50" y="82" font-size="15" font-weight="600" fill="${INK}">PDF 第 17 页</text>
    <g fill="${LIGHT}"><rect x="50" y="104" width="190" height="10"/><rect x="50" y="128" width="150" height="8"/><rect x="50" y="148" width="180" height="8"/><rect x="50" y="172" width="190" height="60"/><rect x="50" y="246" width="160" height="8"/><rect x="50" y="266" width="190" height="8"/><rect x="50" y="286" width="120" height="8"/></g>
    <rect x="50" y="172" width="190" height="60" fill="none" stroke="${RED}" stroke-width="2"/>
    <text x="50" y="386" font-size="12" fill="${SUB}">块坐标：bbox [120, 430, 980, 720]</text>
    ${arrow(262, 150, 328, 120)}${arrow(262, 230, 328, 230)}${arrow(262, 310, 328, 350)}
    ${box(340, 70, 520, 100, 'Markdown', '按阅读顺序的标题、段落、表格；给人读', { num: '01', fs: 18 })}
    ${box(340, 190, 520, 100, 'middle_json', '页号、块类型、bbox、文本；给程序定位', { num: '02', fs: 18, soft: true })}
    ${box(340, 310, 520, 100, '图片与表格', '单独资源文件，正文中以引用出现', { num: '03', fs: 18 })}
    <text x="30" y="458" font-size="14" fill="${RED}">只保留 Markdown，丢掉页码与坐标，后面无法回答“这句话来自哪一页”。</text>
  </svg>`;

  D['clean-flow'] = `<svg viewBox="0 0 920 380" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${marker('cf')}
    ${box(20, 60, 205, 130, '识别', '缺失 / 重复 / 异常', { num: '01' })}
    ${box(245, 60, 205, 130, '分类', '未提取 / 原文没有 / 不适用', { num: '02' })}
    ${box(470, 60, 205, 130, '处理', '标记 / 合并 / 回原页核对', { num: '03', soft: true })}
    ${box(695, 60, 205, 130, '记录', '问题类型 + 处理依据', { num: '04', red: true })}
    ${arrow(225, 125, 241, 125)}${arrow(450, 125, 466, 125, true)}${arrow(675, 125, 691, 125)}
    <text x="20" y="246" font-size="15" font-weight="600" fill="${INK}">三条底线</text>
    <text x="20" y="278" font-size="14" fill="${SUB}">缺失不用 0 填充；重复不直接删除；异常先回原页核对。</text>
    <text x="20" y="310" font-size="14" fill="${SUB}">处理结果与原始值都要留，日后才能解释改动。</text>
  </svg>`;

  D['data-app'] = `<svg viewBox="0 0 760 520" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${marker('da')}
    <rect x="270" y="40" width="220" height="90" fill="${RED}"/>
    <text x="380" y="78" text-anchor="middle" font-size="20" font-weight="700" fill="${WHITE}">数据</text>
    <text x="380" y="104" text-anchor="middle" font-size="13" fill="#FFD9D5">一份稳定的 JSON</text>
    <rect x="70" y="330" width="220" height="90" fill="${WHITE}" stroke="${LINE}"/>
    <text x="180" y="368" text-anchor="middle" font-size="20" font-weight="700" fill="${INK}">视图</text>
    <text x="180" y="394" text-anchor="middle" font-size="13" fill="${SUB}">时间轴 / 地图 / 卡片</text>
    <rect x="470" y="330" width="220" height="90" fill="${WHITE}" stroke="${LINE}"/>
    <text x="580" y="368" text-anchor="middle" font-size="20" font-weight="700" fill="${INK}">交互</text>
    <text x="580" y="394" text-anchor="middle" font-size="13" fill="${SUB}">拖年份 / 点地点 / 看来源</text>
    <g stroke="${LINE}" stroke-width="2" fill="none">
      <path d="M300 130 L220 326" marker-end="url(#da)"/><path d="M460 130 L540 326" marker-end="url(#da)"/>
      <path d="M290 375 L466 375" marker-end="url(#da)"/>
    </g>
    <text x="380" y="470" text-anchor="middle" font-size="14" fill="${SUB}">数据决定能说什么，视图决定怎么看，交互决定怎么查</text>
  </svg>`;

  D['atlas-views'] = `<svg viewBox="0 0 900 500" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${marker('av')}
    <rect x="330" y="190" width="240" height="110" fill="${RED}"/>
    <text x="450" y="232" text-anchor="middle" font-size="20" font-weight="700" fill="${WHITE}">切片 JSON</text>
    <text x="450" y="260" text-anchor="middle" font-size="13" fill="#FFD9D5">year / place / event / source</text>
    ${box(40, 50, 250, 90, '时间轴', '按年份筛选', { fs: 17 })}
    ${box(610, 50, 250, 90, '地图', '按地点画点', { fs: 17 })}
    ${box(40, 350, 250, 90, '事件卡', '古今地名、事件、出处', { fs: 17 })}
    ${box(610, 350, 250, 90, '出处', '书名、篇卷、页码/书影', { fs: 17 })}
    <g stroke="${LINE}" stroke-width="2" fill="none">
      <path d="M290 95 L340 190" marker-end="url(#av)"/><path d="M610 95 L560 190" marker-end="url(#av)"/>
      <path d="M290 395 L340 300" marker-end="url(#av)"/><path d="M610 395 L560 300" marker-end="url(#av)"/>
    </g>
    <text x="450" y="470" text-anchor="middle" font-size="14" fill="${SUB}">同一份数据，四种看法；每一处都能回到来源</text>
  </svg>`;

  D['scene-3d'] = `<svg viewBox="0 0 760 520" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${marker('s3')}
    <g transform="translate(380,250)">
      <path d="M-90 -40 L0 -90 L90 -40 L90 50 L0 100 L-90 50 Z" fill="#EDEEF2" stroke="${INK}" stroke-width="2"/>
      <path d="M-90 -40 L0 10 L90 -40 M0 10 L0 100" fill="none" stroke="${INK}" stroke-width="1.5"/>
      <text x="0" y="20" text-anchor="middle" font-size="15" fill="${INK}">模型</text>
    </g>
    <text x="70" y="90" font-size="17" font-weight="600" fill="${INK}">模型</text><text x="70" y="116" font-size="13" fill="${SUB}">几何体与结构</text>
    <text x="570" y="90" font-size="17" font-weight="600" fill="${INK}">材质</text><text x="570" y="116" font-size="13" fill="${SUB}">颜色、贴图、粗糙度</text>
    <text x="70" y="420" font-size="17" font-weight="600" fill="${INK}">相机</text><text x="70" y="446" font-size="13" fill="${SUB}">位置与视角</text>
    <text x="570" y="420" font-size="17" font-weight="600" fill="${INK}">光照</text><text x="570" y="446" font-size="13" fill="${SUB}">环境光与方向光</text>
    <text x="300" y="490" font-size="14" fill="${RED}">坐标：x 向右、y 向上、z 朝向观察者</text>
    <g stroke="${LINE}" stroke-width="1.5">
      <path d="M170 105 L285 190"/><path d="M590 105 L475 190"/><path d="M170 410 L285 310"/><path d="M590 410 L475 310"/>
    </g>
    <text x="380" y="44" text-anchor="middle" font-size="14" fill="${SUB}">五个元素决定画面里有什么、从哪里看、亮不亮</text>
  </svg>`;

  D['state-sync'] = `<svg viewBox="0 0 900 480" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    ${marker('ss')}
    <text x="20" y="34" font-size="14" fill="${SUB}">四组状态</text>
    <text x="620" y="34" font-size="14" fill="${SUB}">三处输出</text>
    ${box(20, 60, 240, 66, '当前物镜', '4× / 10× / 40× / 100×', { fs: 16, dfs: 13 })}
    ${box(20, 146, 240, 66, '光圈', '大 / 中 / 小', { fs: 16, dfs: 13 })}
    ${box(20, 232, 240, 66, '反光镜', '平面 / 凹面', { fs: 16, dfs: 13 })}
    ${box(20, 318, 240, 66, '准焦', '粗调 / 细调 / 未调', { fs: 16, dfs: 13 })}
    ${box(610, 60, 270, 90, '3D 场景', '物镜位置、载物台高度', { fs: 17 })}
    ${box(610, 190, 270, 90, '目镜视野', '图像清晰度与视野直径', { fs: 17, soft: true })}
    ${box(610, 320, 270, 90, '数据读数', '倍数、亮度、清晰度', { fs: 17, red: true })}
    <g stroke="${LINE}" stroke-width="2" fill="none">
      <path d="M260 93 L606 105" marker-end="url(#ss)"/><path d="M260 179 L606 225" marker-end="url(#ss)"/>
      <path d="M260 265 L606 235" marker-end="url(#ss)"/><path d="M260 351 L606 365" marker-end="url(#ss)"/>
    </g>
    <text x="430" y="250" font-size="13" fill="${RED}">同一状态</text>
    <text x="430" y="274" font-size="13" fill="${RED}">同一帧更新</text>
    <text x="20" y="430" font-size="14" fill="${SUB}">任何一处不同步，都是缺陷；只改读数不改画面，学生看到的是假反馈。</text>
  </svg>`;

  D['knowledge-system'] = `<svg viewBox="0 0 920 500" xmlns="http://www.w3.org/2000/svg" font-family="${F}">
    <text x="20" y="28" font-size="14" fill="${SUB}">能力的递进</text>
    ${['认知','基础','第一个应用','文档处理','数据应用','3D 应用','通用方法','复用能力'].map((t,i)=>{
      const x=20+(i%4)*222, y=50+Math.floor(i/4)*150;
      return `<rect x="${x}" y="${y}" width="202" height="112" fill="${i<3?WHITE:REDS}" stroke="${i===2?RED:LINE}"/>
      <text x="${x+16}" y="${y+30}" font-size="12" font-weight="700" fill="${RED}">0${i+1}</text>
      <text x="${x+16}" y="${y+60}" font-size="16" font-weight="600" fill="${INK}">${t}</text>`;
    }).join('')}
    <path d="M20 370 H890" stroke="${RED}" stroke-width="2"/>
    <text x="20" y="398" font-size="14" fill="${INK}" font-weight="600">方法线：需求 → 生成 → 运行 → 修改 → 验收（贯穿三个应用）</text>
    <path d="M20 420 H890" stroke="${LINE}" stroke-width="1.5" stroke-dasharray="5 5"/>
    <text x="20" y="448" font-size="14" fill="${INK}" font-weight="600">案例线：数据驱动（江山时序） / 规则驱动（显微镜）</text>
    <text x="20" y="478" font-size="13" fill="${SUB}">第八讲之后进入第六讲：执行控制、Harness、MCP、子智能体、Skill 封装与模型训练。</text>
  </svg>`;

  Object.assign(window.DIAGRAMS || (window.DIAGRAMS = {}), D);
  if (typeof module !== 'undefined') module.exports = D;
})();
