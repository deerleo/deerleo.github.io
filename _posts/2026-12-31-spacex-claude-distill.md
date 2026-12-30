---
title: "收着它的租金，抄着它的卷子"
description: "SpaceX 一年多来偷偷用 Claude 训练 Grok，被封了就换号、换通道。一边每月收着 Anthropic 31 亿美元的租金，一边给客户立着同行最严的「不许拿我的输出训模型」条款。"
tags: [AI, 蒸馏, SpaceX, Anthropic, 行业观察]
series: "哟哟鹿鸣"
podcast: /assets/audio/2026-12-31-spacex-claude-distill.mp3
---

![头图：系列名与标题，标题分两行，黑字「收着它的租金」、红字「抄着它的卷子」，底部三个数字：31 亿美元、1205 亿美元、10 万个。](/assets/images/2026-12-31-spacex-claude-distill/img0.png)

老话讲，拿人手短。

十二月三十日（美东），美股开盘没多久，SpaceX 跌了三个点。跌的理由不是火箭，是一份报道。

《纽约时报》说，这家公司的工程师，一年多来一直在偷偷拿 Anthropic 的模型，训练自家的 Grok。

说白了，一边收着它的租金，一边抄着它的卷子。

先说公道话。

Anthropic 缺算力，SpaceX 有算力。孟菲斯那座 Colossus 1，二十二万张英伟达卡。Anthropic 五月签下的合同，把这座机房整个包了下来。按它十一月披露的招股书，到 2029 年最多要付 1205 亿美元，全部交付之后每月大约 31 亿美元。

房东和房客，各取所需，没什么可指摘的。

Grok 确实难。六月 Anthropic 放出 Fable 5，七月八日 SpaceX 才把 Grok 4.5 端上来，综合榜第九，代码分垫底。七月九日，马斯克自己在 X 上认了：

“I was clearly wrong about Anthropic. They are obviously currently the leader in AI.”

我之前显然看错了 Anthropic。他们目前显然是 AI 领域的领跑者。

他在同一串回复里还补了一句，更漂亮：

“I would never cut them off in a way that hurt them badly, even as a competitor. That's not my style.”

就算是对手，我也不会用切断供应的方式把它伤得很重。这不是我的风格。

有人拱火，说他随时能掐掉 Anthropic 的算力。该认的得认：这个人清楚分寸在哪，也愿意把分寸讲给所有人听。

问题在于，公开讲话是一条线，机房里干活的是另一条线。

## 封一次，换一条路进去

这不是失手，是一条跑了一年多的路线。

Grok 出自 xAI，今年二月被并进了 SpaceX。今年一月，Anthropic 第一次切断了马斯克旗下 AI 团队的访问权限。报道提到，SpaceX AI 部门联合创始人 Tony Wu 发过内部备忘录，通知工程师权限被切。

随后有人改用个人账号。个人账号也被停了，就去找第三方服务，比如 Blackbox AI，从别人家的通道里接着调 Claude。

路透社把这种做法叫蒸馏：用一个模型的答案，去训练另一个模型。

四月那场官司里，马斯克被问到 xAI 有没有拿 OpenAI 的模型这么干，他先答 “partly”，部分是；追问下去说得更直白：

“Generally AI companies distill other AI companies.”

一般来说，AI 公司都会蒸馏别的 AI 公司。

蒸馏在这个圈子里跟抄笔记差不多，人人都干，区别只在于有的人拿到授权，有的人没拿。分野不在技术，在那张纸上有没有签字。

![双向对照：上为 SpaceX 租给 Anthropic 的算力，写在招股书里；下为 SpaceX 取自 Anthropic 的模型输出，只有一行内部通知。](/assets/images/2026-12-31-spacex-claude-distill/img1.png)

这条路线还有指标。报道说，SpaceX 有个项目要收集一百万个 Claude 逐步完成编程任务的示例，用来训练 Grok 的编程能力。做到十万个的时候停了。这批样本照 Anthropic 的标准价买，要花几百万美元。

四月，双方关系缓和，权限跟着恢复。十月，Grok Bot 上线，把任务分给外部模型，Claude 很快成了主要的那一个，这一步是付钱的，每调用一次结一次账。

不到一个月，Anthropic 高管开始担心另一件事：这条路会让 SpaceX 拿到 Claude 完成任务的详细记录，正好当训练材料。

十一月，权限停了。内部备忘录的原话是 “disabled effective immediately”，立即停用，落款理由是 “per executive leadership”，按高管层的意思。数百名给 Grok 做数据标注的人，也被要求停用外部模型。

一个人偶尔犯规，可以叫失手。一个项目做到十万个样本、几百号人参与、封了还能绕，那叫安排。

![时间线：1 月首次切断、4 月缓和、7 月 9 日公开认错、10 月接入 Grok Bot、11 月全员停用、12 月 7 日合并谈崩；下方为 100 万对 10 万的比例条。](/assets/images/2026-12-31-spacex-claude-distill/img2.png)

## 这条规矩，它自己写得比谁都严

另一面写在它自己的合同里。SpaceX Super Intelligence 的企业服务条款，3.2 节写着：

“Customer will not, and will not permit any third party to: (i) use any Output to train any foundation models, large language models, or other artificial intelligence systems except as may be expressly permitted in an Order Form”

客户不得、也不得允许任何第三方：拿任何输出，去训练任何基础模型、大语言模型或其他人工智能系统，除非订单里另有许可。

写的是**任何** AI 系统，不只是竞品。

Anthropic 商业条款 D.4 节禁的是 “access the Services to build a competing product or service, including to train competing AI models”，用本服务造竞品，包括训练竞争的 AI 模型。谷歌 Gemini API 的条款也是同一个写法：“develop models that compete with the Services”。

三家摆在一起：Anthropic 限竞品，谷歌限竞品，SpaceX 不限。

![三家条款并排，「限竞品？」一行是、否、是。](/assets/images/2026-12-31-spacex-claude-distill/img3.png)

自己写得比对方更严，自己做得比对方更松。

它自己也承诺不拿客户内容训模型，Anthropic 也有这么一句。两边都签了字，破的是 SpaceX 这一边。

两家公司的招股书，都把「被别人蒸馏」写成风险。

Anthropic 那份（十一月十八日）说，竞争对手、客户和其他方 “have attempted in the past and will likely continue to attempt to replicate, distill, extract, or otherwise derive” 它的模型能力。这段话没有点名 SpaceX。

SpaceX 六月十一日那份也写了：竞争对手和 “bad actors” 可能复制它的 AI 技术，“including through model extraction or distillation techniques”。

同一张纸上，风险披露和行为对不上。

收钱那一头更实在。Anthropic 在招股书里估算，后来被认定违反使用政策或商业条款的客户，在截至九月三十日的九个月里贡献了 5% 到 7% 的营收。覆盖所有类型的违规，不只蒸馏；招股书没有按客户拆分。按这一期 332 亿美元的营收算，是 16.6 亿到 23.2 亿美元。

它的原话是，这类客户的收入在服务提供时就确认了，“before restricting or terminating their access”，在限制或终止访问之前。执法是事后的，收入是事前的。

再说法律边界。国会两院这个月通过的芯片出口法案，给商务部派了个新活：把大规模抄袭美国模型的外国主体列出来，再决定上不上实体清单。清单管的是外国实体。SpaceX 是纳斯达克上市的美国公司，不在里面。蒸馏违不违反别的法，目前没有定论。明确管住它的，只有合同。

## 倒霉的是隔壁那家公司的人

最实在的代价，落在一群没做错任何事的人身上。

特斯拉的工程师。报道没有指认他们做错什么，一个字都没有。

七月，特斯拉给员工的 AI 支出设了上限，每人每周 200 美元，超出要审批，Grok 测试版不算。几天后，马斯克发备忘录让员工「尽可能地」改用 Grok，理由是 token 便宜。

结果没换成。四位知情人士说，工程师日常开发还是更愿意用 Claude。内部看板上，有人一周就花掉几千美元。

十一月权限一停，这批人跟着断供了几天。他们的工具，是被另一家公司的项目拿走的。

两家公司当时在谈合并，十二月七日谈崩了。谈崩了，工具还是要用。只是用谁家的、什么时候能停，轮不到工程师说话。

![左右对照：左侧为七月设的每周 200 美元上限，右侧为同期内部看板的实际用量。](/assets/images/2026-12-31-spacex-claude-distill/img4.png)

十二月，SpaceX 把口子收得更紧，禁止大多数员工用 OpenAI 的模型，还警告说尝试用 OpenAI 或 Anthropic 的人会被监控，可能吃处分。堵的方向很清楚：不是让员工别用外面的模型，是让员工只用自家的。

所以问题出在哪？

如果这条规矩只是个摆设，为什么 SpaceX 自己要写给客户，还写得比同行都严？

如果这条规矩真的算数，为什么轮到自己，处理方式是封了就换个号？

十二月十八日，Anthropic 说下一代 Opus 会拒做预训练这类研究。马斯克在下面回帖：

“In the past, the blast radius of these ‘safeguards’ has been way too large, creating issues even for AI or other work that is not directly competitive with Anthropic.”

过去这些「护栏」的波及范围一直太大，连和 Anthropic 不直接竞争的工作都会被牵连。

十一月刚被停了权限，十二月他公开抱怨对方的护栏太宽。自己被挡在门外，理由是门框太大。

一家公司连「我们抄了」都不肯说，只在另一场官司的证人席上答一句「都会蒸馏」。那它守的到底是规矩，还是只守被抓住的概率？

这不是一家公司手脚干不干净的问题。

是一家公司把「不许抄」写成同行里最严的一条，然后把「抄」算成追赶路上的一项成本。规矩是出口产品，不是内部纪律。

Anthropic 后来拿到了审查 SpaceX 模型使用的权利，还在一批新模型里加分类器，专门筛预训练这类活。规矩只有配上能查的手，才算规矩。

咱不是马斯克，也不是 Anthropic 的当家人 Dario Amodei。但咱每天都在签同一种合同：点同意，买 API，把公司最要紧的活交给别人家的模型。

这场戏真正教人的，不是谁对谁错。

是那句写在纸上、没人细看的话，其实是一条止损线。止损线在谁手里，取决于谁有能力查你。

租金可以谈，算力可以租，模型可以买。能决定「你的输出还能拿去干什么」的那支笔，一直在房东手里。
