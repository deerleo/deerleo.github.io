---
title: "一个人做药，一人公司的边界松了"
description: "Mithril Medicine 全职员工只有创始人一个，靠 Claude 协调 11 家外部实验室，不到 18 个月把一种儿童罕见病候选药推到小鼠实验出积极数据，然后被 Anthropic 收购。我把那份 38 页技术报告拆了一遍，最值钱的不是结果，是他们把分工和错误都写清楚了。"
tags: [Anthropic, Claude, 一人公司, AI制药, OPC]
series: "Agent 商业化基建"
podcast: https://ailu-vault.tos-cn-beijing.volces.com/milulab/assets/audio/2026-10-28-one-person-drug-company-mithril.mp3
---

![实验室里，一只黑色小鼠待在戴紫色手套的手心。这个故事的分水岭，最终落在这一层动物实验上。](/assets/images/2026-10-28-one-person-drug-company-mithril/hero-lab-mice.jpg)

<video data-vsrc="https://ailu-vault.tos-cn-beijing.volces.com/milulab/assets/videos/2026-10-28-one-person-drug-company-mithril-v.mp4" data-vposter="/assets/videos/2026-10-28-one-person-drug-company-mithril-v-cover.jpg" controls preload="metadata" style="display:block;max-width:100%;width:720px;margin:0 auto;" poster="/assets/images/2026-10-28-one-person-drug-company-mithril/hero-lab-mice.jpg" src="https://ailu-vault.tos-cn-beijing.volces.com/milulab/assets/videos/mithril-video.mp4"></video>

*视频版《一个人做药》：四段混合形态——真人开场收尾、实验室实拍图 Ken Burns、数据动画对比，45 秒讲完整个故事。*

上周 Anthropic 说自己收购了一家公司。这家公司做罕见病药物研发，全职员工数量：1。

创始人 Cody Tranbarger，团队就是他加一个 Claude。不到 18 个月，一种儿童罕见肌营养不良症的候选疗法，从纸面设想推到了小鼠活体实验出积极数据。

配着博客，Anthropic 还发了一份 38 页的技术报告。我把 PDF 拉下来拆了一遍，里面有整整一周的工作实录：逐封邮件、每个决策、每次改稿，都记了时间戳。新闻稿给的是结果，报告给的是过程。过程比结果有信息量。

先说清楚这事为什么值得看。

一人公司这个词大家都熟：独立开发者、自媒体、咨询顾问。共同点是不碰运营密集的行当。你一个人没法同时盯 11 家实验室的进度、签合同、追物流，还要做科学判断。协调这件事的成本随人头线性涨，传统药企动辄几百人的研发团队，很大一块人力就花在这上面。

Mithril 把这个结构拆了。

顺带说清一个容易搞混的数字。Anthropic 博客说 Mithril 全程协调 11 家外部实验室；技术报告里那一周实录，涉及的是 5 家 CRO。11 是整个项目，5 是那一周。

## 一周里，Claude 到底干了什么

报告有一整节叫 "Working with Claude"，另外还有方法节专门量化它干了多少活。我挑几组硬的。

第 1 天，两个细胞学检测（细胞黏附、流式细胞术）要交接，同时有 11 个问题卡在检测 CRO 那边没答复。Cody 用两句话把活儿派给 Claude：看一遍离任检测负责人和 CRO 的最新邮件往来，给出下一步建议，附上交接文件夹的链接。

96 秒后，Claude 给了结论。18 分钟后，给了完整计划和 5 封起草好的邮件。这中间它读了 6 个邮件线程、交接文件夹、两份幻灯片、两份报告。

4 个工作日后，11 个问题里 9 个有了书面答案，另 2 个转做预实验。

第 4 天，生产 CRO 交来 341 页数据包。Cody 转发过去，也是两句话。Claude 先给结论，用了 2 分 40 秒；读完全部页面做出可视化综合，用了 7 分 53 秒：113 个抗体变体排成 14×8 的矩阵，82 个直接进筛选，24 个因为三个臂的生产指标不合格被扣下，待打磨的名单从 41 个缩到 7 个。每个变体都有明确去向。

第 7 天有个细节我特别喜欢。Cody 质疑了一处计划建议，Claude 用 27 秒为自己的方案辩护。Cody 还是否了，理由是生产指标。4 分 5 秒后，备忘录、工作页、运行单、三份还没发出去的邮件草稿全部改完，变体从 113 改成 89，连下游依赖步骤都同步改了，每处改动都标出来等人复核。

关键在于当时那些邮件全是草稿。错误的方案一步都没落到物理世界。

一整周：Claude 起草 17 封邮件，Cody 发出 12 封，每封都改过。十份草稿合计 4,938 词。起草时 Claude 列了 41 个自己没找到书面依据的点，逐条等人确认。

![一周实录的四个节点与三方分工。最右一列是重点：Claude 起草 17 封邮件，一封都没发出去，所有出站通信都过了人的手。](/assets/images/2026-10-28-one-person-drug-company-mithril/diag-collaboration-loop.png)

![线性刻度下看得更清楚：96 秒和 10 分钟，在 8.5 小时面前几乎是一条线。](/assets/images/2026-10-28-one-person-drug-company-mithril/diag-response-time.png)

速度对比是这样的：Claude 首次给判断的中位数 96 秒，给完整答案的中位数 10 分钟，CRO 回第一封邮件的中位数 8.5 小时。整条流水线的节奏由 CRO 的回复和 Cody 的决策决定，Claude 那一环基本不占时间。

报告自己把这个分工总结成了一句话：

> "The size of a screen need not be limited by the size of the team that directs it."

筛选的规模，不必受制于指挥它的团队规模。这是整篇报告的题眼，也是"一人公司能不能碰重活"这个问题的正面回答。

## 报告自己把错误列出来了

这是我最意外的地方。它没有停在"AI 很强"，而是专门开了一段，逐条分析 Claude 犯的错，一共详查 6 处。

Claude 自己发现 5 处，其中 1 处是 CRO 反问出来的，2 处在邮件发出前拦下。1 处是 Cody 补的漏，涉及一个有伤评估有效性的统计问题。还有 2 处藏在对生产数据的复核陈述里，4 天多没人发现，其中 1 处到报告提交时仍没定论。

原文这么写：

> "These cases suggest that our editing tests the decisions in an email more reliably than the details and premises that it carries."

翻过来是：我们的编辑环节，对邮件里的决定把关比较可靠，对邮件承载的细节和前提就没那么可靠。

同一节还有一句四词的短句，比任何论证都清楚：

> "Claude sent no email."

我这边做企业 Agent 平台，被问得最多的一句就是"它自己发出去的消息算谁的"。这份报告给的答案，不是让模型别犯错，是把最后一步永远留在人手上。十七封草稿，零封自动发出。这个设计比模型能力更值得抄。

有个缺口得说：报告没披露成本口径。Claude 的调用花了多少、那 8 位成员和顾问的开销怎么算，一个字没有。所以"一个人做药到底省了多少钱"，现在谁也答不了。

## 药本身做到了哪一步

病是 LAMA2 相关先天性肌营养不良症，一种儿童罕见病。有个队列研究的数据很扎心：42 个完全缺失的孩子里，只有 1 个能独立行走，约一半需要夜间通气，六分之一没活到成年。目前没有疾病修饰类治疗。

Mithril 的思路是双特异性桥接抗体。病人肌肉里缺 laminin-α2，但会代偿性保留一种近亲 laminin-α4，后者自己撑不起基底膜。那就造一个抗体，一头抓 laminin-α4，一头抓肌膜上的 β-dystroglycan，把两头重新接上，替 laminin-α2 干这段活。

结果：在 dyW 小鼠模型上，2+2 价的构造让前肢峰值力和握力达到对照组的 1.96 到 2.23 倍。研究者自己留了余地，这是 pilot study，分组没随机化，还需要设盲的独立重复。报告 Limitations 一节写得规矩。

![资料图：LAMA2-CMD 小鼠模型的股直肌 H&E 染色，左列野生型，右列 dy3K/dy3K 模型，从胚胎 18.5 天到出生 21 天。肌纤维坏死、炎症浸润与纤维化随日龄加重，这就是要拦下的进程。](/assets/images/2026-10-28-one-person-drug-company-mithril/lama2-muscle-he.jpg)

时间线我核了一遍。收购发生在 2026 年 7 月，写在报告的利益声明里，比博客早了三个月。技术报告 10 月 26 日挂出，明确标着 not peer reviewed。博客说的"最早 2028 年底进人体临床"，前提是候选药物一切顺利。

## 所以这件事该怎么看

**这是一份精心准备的能力广告，但它把错误也一起摊开了。** 买一家公司当活的案例，这种叙事比任何 benchmark 都有效，这点不用装看不见。区别在于它没停在博客：同步放出的报告里有错误自审、有局限声明、有整周的过程数据，连"1 处至今没定论"都写了。宣传成分打了折。我不确定这是行业自觉还是竞争压力，但这个形态本身值得同行学。

**能复制的不是"AI 做药"，是"协调密集 + 判断稀缺"这个结构。** 判据就一条：工作里有多大比例花在读写、算料、追踪、对齐上，而不是判断本身。药物研发的早期恰好符合：协调占大头，真正稀缺的科学判断集中在少数节点，湿实验天然能外包，CRO 行业又足够成熟。材料、合成生物、医疗器械的早期研发，甚至一些律所业务，结构上都成立。反过来，判断密集的环节，比如临床试验设计，现在还不是这个结构的舒适区。

**别把它读成"一个人就是一家药企"。** Cody 不是孤胆天才。报告致谢里列了 8 位 Mithril 成员，战略、抗体工程、转化医学、科学顾问各管一块，他们是付费顾问或前同事。湿实验全部由 CRO 的科学家做。Cody 之前在 Anthropic 待过，平台和模型都是最新的。一个人加 Claude 是这故事的表壳，一个人加顶级 AI 加顶级行业网络加不差的钱，才是机芯。

打了这些折扣，结论还是站得住：以前说一人公司，默认是数字轻资产。现在有人证明这个结构能碰重运营、强监管、长周期的行业。边界的松动，比单个案例的成功更有信息量。

上一次类似的松动，是独立开发者证明一个人能做出服务百万用户的产品。这次量级不一样。药从小鼠到人体临床之间隔着著名的死亡之谷，18 个月只是刚出发。2028 年底如果真进了临床，我再来写一篇。

数据来源：[Anthropic 博客](https://www.anthropic.com/research/early-progress-drug-development)（2026-10-27）；[技术报告 PDF](https://www-cdn.anthropic.com/52e1f5d50c47ca3818f56704c27cf19e59b62e77.pdf)（2026-10-26，Preclinical Characterization of a Bispecific Bridging Antibody for the Treatment of LAMA2-Related Congenital Muscular Dystrophy，未同行评审）。

