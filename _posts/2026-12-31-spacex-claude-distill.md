---
title: "收着它的租金，抄着它的卷子"
description: "SpaceX 一年多来偷偷用 Claude 训练 Grok，被封了就换个人账号、换第三方通道。同一家公司，一边每月收着 Anthropic 31 亿美元的算力租金，一边给客户立着「不许拿我的输出训模型」的牌子。"
tags: [AI, 蒸馏, SpaceX, Anthropic, 行业观察]
series: "哟哟鹿鸣"
---

![头图：左上是「哟哟鹿鸣」，标题分两行，黑字「收着它的租金」、红字「抄着它的卷子」。下方两句交代事件，底部三个数字：31 亿美元、1205 亿美元、10 万个。](/assets/images/2026-12-31-spacex-claude-distill/img0.png)

老话讲，拿人手短。

十二月三十日（美东），美股开盘没多久，SpaceX 跌了三个点。跌的理由不是火箭，是一份报道。北京时间的第二天凌晨，国内几家财经媒体把这条消息转了过来。

《纽约时报》说，这家公司的工程师，一年多来一直在偷偷拿 Anthropic 的模型，训练自家的 Grok。

说白了，它一边收着 Anthropic 的租金，一边抄着 Anthropic 的卷子。

得先把公道话说完。

Anthropic 缺算力，SpaceX 有算力。孟菲斯那座 Colossus 1，二十二万张英伟达卡，三百兆瓦。Anthropic 五月签下的合同，把这座机房整个包了下来。按它十一月披露的招股书，到 2029 年最多要付 1205 亿美元，全部交付之后每月大约 31 亿美元。

房东和房客，各取所需。这没什么可指摘的。

Grok 也确实难。六月 Anthropic 放出 Fable 5，七月八日 SpaceX 才把 Grok 4.5 端上来，综合榜第九，代码分垫底。七月九日，马斯克自己在 X 上认了：

“I was clearly wrong about Anthropic. They are obviously currently the leader in AI.”

我之前显然看错了 Anthropic。他们目前显然是 AI 领域的领跑者。

这话说得漂亮。一个竞争对手，公开认自己看走了眼，还顺手夸了对方的模型。他在同一串回复里还补了一句，更漂亮：

“I would never cut them off in a way that hurt them badly, even as a competitor. That's not my style.”

就算是对手，我也不会用切断供应的方式把它伤得很重。这不是我的风格。

有人在那条帖子下面拱火，说只要他愿意，随时能掐掉 Anthropic 的算力。他回的就是这句。

所以该认的得认：这个人清楚分寸在哪，也愿意把分寸讲给所有人听。

问题在于，公开讲话是一条线，机房里干活的是另一条线。

## 封一次，换一条路进去

据《纽约时报》报道，这不是一次失手，是一条跑了一年多的路线。

Grok 出自 xAI，今年二月被并进了 SpaceX。今年一月，Anthropic 第一次切断了马斯克旗下 AI 团队的访问权限。报道里提到，SpaceX AI 部门的联合创始人 Tony Wu 发过一份内部备忘录，通知工程师权限被切。

随后有人改用个人账号。个人账号也被停了，就去找第三方服务，比如 Blackbox AI，从别人家的通道里接着调 Claude。

路透社把这种做法叫蒸馏：用一个模型的答案，去训练另一个模型。

这件事在行业里不算秘密。四月那场官司里，马斯克被问到 xAI 有没有拿 OpenAI 的模型这么干，他先答“partly”，部分是；追问下去说得更直白：

“Generally AI companies distill other AI companies.”

一般来说，AI 公司都会蒸馏别的 AI 公司。

这话大概是真的。蒸馏在这个圈子里跟抄笔记差不多，人人都干，区别只在于有的人拿到了授权，有的人没拿。分野不在技术，在那张纸上有没有签字。

![双向对照：上面是 SpaceX 租给 Anthropic 的算力，写在招股书里的正式生意，1205 亿美元、每月 31 亿美元；下面是 SpaceX 取自 Anthropic 的模型输出，没有合同，只有一行内部通知。底部是 Anthropic 政策说明里的原话。](/assets/images/2026-12-31-spacex-claude-distill/img1.png)

这条路线还有指标。报道说，SpaceX 有个项目要收集一百万个 Claude 逐步完成编程任务的示例，用来训练 Grok 的编程能力。做到十万个的时候停了。报道里估算，这批量如果按 Anthropic 的标准价老老实实买，要花几百万美元。

四月，双方关系缓和。SpaceX 同意把算力租给 Anthropic，很多工程师的权限也跟着恢复了。

十月，Grok Bot 上线，把任务按需分给外部模型，Claude 是其中之一，很快成了主要的那一个。这一步是要付钱的，SpaceX 每调用一次就结一次账。

结果不到一个月，Anthropic 的高管开始担心另一件事：这条路会让 SpaceX 拿到 Claude 完成任务的详细记录，而这些记录，正好可以当训练材料。

十一月，权限停了。内部备忘录的原话是“disabled effective immediately”，立即停用，落款理由是“per executive leadership”，按高管层的意思。数百名给 Grok 做数据标注的人，也被要求停用外部模型。

一年多，封了两次，绕了两次。第一次用个人账号，第二次用第三方通道。

一个人偶尔犯规，可以叫失手。一个项目做到十万个样本、几百号人参与、封了还能绕，那叫安排。

![时间线：1 月首次切断、换个人账号、4 月关系缓和、7 月 9 日公开认错、10 月 Grok Bot 接入、11 月全员停用、12 月 7 日合并谈崩。下方一条比例条：计划 100 万个示例，实际收集 10 万个。](/assets/images/2026-12-31-spacex-claude-distill/img2.png)

## 这条规矩，它自己也写给客户

这里有个细节，比上面所有数字都扎人。

据 The Next Web 报道，SpaceX 对自己的客户也有同一套规矩：未经许可，不许拿 Grok 的输出训练任何 AI 系统。它那篇报道的标题写得直白，SpaceX 禁止客户对它做它自己做过的事。

也就是说，这块牌子它认得，认得比谁都清楚，清楚到要写进自己的合同里。它只是默认，这块牌子是给别人立的。

再看 Anthropic 那头。商业条款 D.4 节「使用限制」写得很硬：

“Customer may not and must not attempt to (a) access the Services to build a competing product or service, including to train competing AI models ... (c) support any third party's attempt at any of the conduct restricted in this sentence.”

客户不得、也不得尝试：(a) 访问本服务以构建竞争性产品或服务，包括训练具有竞争关系的 AI 模型……(c) 支持任何第三方从事本句所限制的行为。

它连「找别人代劳」都堵上了。这条 (c)，正好是个人账号和第三方通道的靶心。

Anthropic 自己那篇政策说明里还有一句，我觉得是整件事的注脚：

“When customers use Claude to generate Outputs that then train competing models, they're essentially using our infrastructure and investment to build direct competitors to our service.”

当客户用 Claude 生成输出、再拿去训练竞争模型时，他们本质上是在用我们的基础设施和我们的投入，来造我们服务的直接对手。

这话站在 Anthropic 的立场上，当然有它的算盘。但道理不假：你付的是调用费，买的是这一次回答，不是这支笔以后能写什么。

![左栏是 Anthropic 商业条款 D.4 的原文与中译，右栏是 SpaceX 对自家客户的同类条款。下面是三行对照：两句话的意思一样，唯一差别在签字的人是谁。](/assets/images/2026-12-31-spacex-claude-distill/img3.png)

## 倒霉的是隔壁那家公司的人

整件事里最实在的代价，落在了一群没做错任何事的人身上。

特斯拉的工程师。报道没有指认他们做错什么，一个字都没有。

七月，特斯拉给员工的 AI 支出设了上限，每人每周 200 美元，超出要审批。Anthropic、OpenAI、谷歌的模型都算在内，Grok 的测试版不算。几天后，马斯克发备忘录让员工「尽可能地」改用 Grok，理由是 token 便宜。

结果没换成。四位知情人士说，特斯拉工程师日常开发还是更愿意用 Claude。内部看板上，有些工程师一周在 Anthropic 模型上花掉几千美元，是上限的十几倍。

十一月权限一停，这批人跟着断供了几天。他们的工具，是被另一家公司的项目拿走的。

这两家公司当时正在谈合并。特斯拉一月份给 xAI 投了二十亿美元，几周后 SpaceX 把 xAI 买了下来。十一月，两边的特别委员会在谈条款，十二月七日谈崩，卡在估值上。

谈崩了，工具还是要用。只是用谁家的、什么时候能停，轮不到工程师说话。

十二月，SpaceX 把口子收得更紧，禁止大多数员工使用 OpenAI 的模型，还警告说，尝试用 OpenAI 或 Anthropic 的人会被监控，可能面临纪律处分。堵的方向很清楚：不是让员工别用外面的模型，是让员工只用自家的。

![左右对照：左边是七月设的每周 200 美元上限，Grok 测试版被豁免在外；右边是同期内部看板上的实际用量，部分工程师每周数千美元。下方一句：报道没有指认特斯拉工程师做错任何事。](/assets/images/2026-12-31-spacex-claude-distill/img4.png)

所以问题到底出在哪？

如果这条规矩只是个摆设，为什么 SpaceX 自己要写给客户？

如果这条规矩真的算数，为什么轮到自己，处理方式是封了就换个号？

一家公司连「我们抄了」这几个字都不肯说，只在另一场官司的证人席上答一句“Generally AI companies distill other AI companies”，一般来说 AI 公司都会蒸馏别的 AI 公司。那它守的到底是规矩，还是只守被抓住的概率？

这不是一家公司手脚干不干净的问题。

是一家公司把「不许抄」写进自己的合同，然后把「抄」算成追赶路上的一项成本。规矩是出口产品，不是内部纪律。

Anthropic 后来的动作也说明它明白这个区别。它拿到了审查 SpaceX 模型使用的权利，还在一批新模型里加了分类器，专门去筛大规模预训练这类活。规矩只有配上能查的手，才算规矩。

咱不是马斯克，也不是 Anthropic 的当家人 Dario Amodei。但咱每天都在签同一种合同：点同意，买 API，把公司最要紧的活交给别人家的模型。

这场戏真正教人的，不是谁对谁错。

是那句写在纸上、没人细看的话，其实是一条止损线。止损线在谁手里，取决于谁有能力查你。

租金可以谈，算力可以租，模型可以买。能决定「你的输出还能拿去干什么」的那支笔，一直在房东手里。
