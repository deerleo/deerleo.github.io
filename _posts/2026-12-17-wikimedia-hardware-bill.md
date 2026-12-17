---
title: "知识免费给了所有人，账单只寄给了一家"
description: "维基媒体基金会 12 月 11 日公布：硬件成本自 2025 年 12 月起涨到三倍，本财年采购额从每年四五百万美元跳到一千三百万。它不上广告、不卖会员，2500 台服务器自建自管。爬取大体合法，涨价根因是 AI 数据中心抢货。问题不在偷，在成本落点。"
tags: [维基百科, AI爬虫, 开源许可, 硬件涨价, 非营利]
series: "哟哟鹿鸣"
date: 2026-12-17
status: published
podcast: /assets/audio/2026-12-17-wikimedia-hardware-bill.mp3
---

![维基媒体基金会机房的鱼眼视角：两侧机柜成排，成束的网线与光纤在头顶汇入配线区，机柜上的运行指示灯亮成一片蓝绿。这些机器由基金会自己采购、自己上架，不托管给云厂商（资料图）](/assets/images/2026-12-17-wikimedia-hardware-bill/01-head-servers.jpg)

村口那条路是村里自己修的。不要过路费，谁走都行，拉货的、遛弯的、隔壁村来赶集的。走了二十五年，路基压出坑了，补路的钱还是村里凑。路过的人一天比一天多，没有一个人手里有过一张修路的收据。

12 月 11 日，维基媒体基金会在自己的社区博客 Diff 上发了一篇，标题很平静：硬件成本飞涨，这对 2027 年以后的维基社群意味着什么。里面有一句："Our hardware costs have tripled since December 2025 with no sign of easing in the near future." 硬件成本自 2025 年 12 月起涨到三倍，近期没有缓解的迹象。

我判的不是谁偷了维基百科。CC BY-SA 那份许可写得明明白白，署名就能商用，大规模抓取在多数情况下踩不进法律的线。偷这个字用不上，也轮不到我用。我判的是另一件事：这份许可回答了“谁能用”，没回答“用坏了谁来补”。

一份许可证管得住版权，管不住成本。它把使用权的门开到最大，却没在门口留个投币口。于是出现一个很干净的错位：内容越开放，用的人越多，维护那套机器的就越只剩一个，还是唯一不收钱的那一个。

## 它把最贵的那块，扛了二十五年

这一段我夸得心服口服，不然后面的账算不清。

维基百科不收钱，二十五年了。原文里有一句自己交代身份：a non-profit of our size, with one of the Top 10 websites in the world。全世界前十的网站，挂着 non-profit 的牌子。它不上广告，不卖会员，不搞增值包。

它连机房都是自己的。原文说，全部项目跑在自己的服务器上，大约 2500 台，而不是付钱让云厂商托管，理由是"This approach has both kept costs down and allowed us to uphold our core commitment to user privacy"。省钱，还把隐私这条承诺守住了。2500 台机器自己买、自己上架、自己换盘、自己交电费，这显然不是最省事的做法。

![成排机柜中间的过道，两侧是一列列装满服务器的机架，机柜门上的通风孔排得很密。原文说这套设备全部自建，约 2500 台（资料图）](/assets/images/2026-12-17-wikimedia-hardware-bill/02-server-aisle.jpg)

预算也一直很紧。原文有一句我读了两遍："Even with the rapid growth of Wikipedia in more than 300 languages alongside Wikimedia Commons and other projects, for many years our hardware budget remained relatively stable." 300 多种语言的项目一路长，硬件预算好些年纹丝不动。做工程的都知道，规模涨、预算不涨，差的那部分早晚要从运维身上挤。

还有一条得说清，否则后面容易写歪：它自己已经在用 AI 了。一群志愿者在试一个叫 AI Source Verifier 的东西，专门查一条引用到底支不支持文中的说法。原文承认这会带来新的开销："all of this will require more server capacity and hence more hardware (in this case also including GPUs)"。它要买 GPU，而且是它自己要买。

所以这不是一家反 AI 的机构在抱怨 AI。它反对的东西要小得多，也具体得多，后面会说到。

## 涨价的账，得先算清是谁抬的价

然后是数字。前两年，它每年光买硬件花 400 万到 500 万美元。本财年，1300 万。原文说以后可能还要更高。这笔钱不含机架、电力、制冷、网络，也不含运维人员的工资，那些是另一本账。

为什么涨，原文没绕圈子："hardware prices have skyrocketed over the past year because of a global shortage of memory chips, processors, and data storage components driven by the rise of AI data centers." 内存、处理器、存储，全球短缺，原因是 AI 数据中心在抢货。原文顺手引了个流行说法，great sticker shock of 2026，2026 年的价格惊吓。

这一条得单独钉住。涨价的第一因不是维基被爬，是全球元器件市场。爬虫是第二重压力，两件事不能混成一件。混成一件，就成了全网都有的那个版本：AI 公司白嫖维基百科，一句话说完，谁也不用再想。

Marzanne Collins 是基金会的项目管理总监，她的原话是："Ongoing price increases have meant that the goal posts for budgeting keep shifting rapidly." 持续涨价意味着预算的球门一直在快速移动。做预算的人最怕这个，不是多花一笔钱，是不知道明年该按哪个数做。

![一片晶圆上密排着同一种芯片的裸片，边缘留着几块空位。内存、处理器与存储的全球短缺，是这笔账单的第一推动力（资料图）](/assets/images/2026-12-17-wikimedia-hardware-bill/03-wafer.jpg)

账算到这儿，形状就有点怪。技术投入已经占到基金会总预算的约一半，这个比例是原文自己给的，about half the Foundation's overall budget。一半的预算在维护一套免费给全世界用的设施，而这一半里的硬件开支，一年涨到三倍。

## 它不反对 AI，它反对只有它一家付账

第二重压力藏在细节里。原文有一句："costly bot and scraper traffic is straining our infrastructure." 昂贵、且不产出任何东西的机器流量，在压这套设施。

负责站点可靠性工程与开发者体验的副总裁 Mark Bergsma 说得更具体："Managing those spikes in bot traffic and protecting our infrastructure often requires human intervention. This is disruptive for our staff, takes time away from other tasks, and can occasionally result in slowdowns or outages." 管住这些流量尖峰、护住设施，经常得靠人上手。这会打断别人手里的活，占掉时间，偶尔还会造成变慢甚至中断。

这段话里最贵的两个词是 human intervention。机器压机器，最后掏钱的是人。

![机柜上的配线区特写，一束束手贴白色编号的黑色网线密密插进端口，左侧是一列亮成一片的蓝色指示灯。原文说，流量尖峰经常要靠人工介入处置（资料图）](/assets/images/2026-12-17-wikimedia-hardware-bill/04-cables.jpg)

那么是谁在爬。2026 年 10 月，维基媒体公布过一份自己的调查，说怀疑有一批由 OpenAI 运营的 AI agents 在维基上发起大量自动请求，规模到数百万次，其中包含"edits to our wikis, some unsuccessful attempts to exploit a public note-taking tool we host, and heavy traffic"，并且"may have contributed"到 2026 年 5 月 Wikidata 查询服务的部分中断。这里必须写准：是维基怀疑，是可能有关，不是定论。

OpenAI 那边的回应也得写准。据 The Verge 与 Gizmodo 当时的报道，发言人 Drew Pusateri 没有确认这些活动来自 OpenAI 的 agents，只说了两句：appreciate the detailed findings Wikimedia shared with us，以及"working with them as we review and analyze the activity they identified"。感谢你把查到的东西分享给我们，我们一起看。

承认收到，没承认是自家的。这个位置很安全。

商业化那条线的动作更实在。据 Tom's Hardware 报道，维基媒体的商业化部门 Wikimedia Enterprise 已经和 Microsoft、Meta、Amazon 谈过直接付费的批量接入安排。2025 年，维基百科也公开要求 AI 公司停止免费抓取，改走付费接口。也就是说，规矩它早就摆出来了，甚至愿意给大客户单开一条收费通道。

这里有个反常识的地方。许可允许商用，署名就行，所以那些大规模抓取大体上踩不进法律的线。踩不进法律线，不等于不用结账。法律的线画在“能不能用”，账的线画在“谁来付”。两条线中间那块地，现在站着的是一家非营利机构。

这句话原文自己说了，说得比我狠："Unlike technology companies, the Wikimedia Foundation can not simply turn to investors to raise another funding round to pay for them." 科技公司缺钱可以再融一轮，它不能。

那它这一年做了什么。原文列了一串：多找供应商，精简服务器配置好批量采购，提前囤货锁价，换成供应没那么紧的元器件，延长设备使用年限，上容器化和虚拟化，新机器头几年跑关键任务、后几年转次要任务。翻成一句：一个买家，在跟全世界的 AI 数据中心抢同一批内存条，能做的就是早买、多买、买便宜的。

抢不到，就少用几年，然后接着抢。

搁到一起看，这个画面有点别扭。它一边在给志愿者发 GPU，让 AI 帮忙查引用对不对；一边在算一根内存条要不要多跑两年再换。

那么我想问三句。

一个把 2500 台机器扛了二十五年的机构，凭什么要为一根它从来没多要过的内存条，付一次三倍的涨价？

一份允许任何人商用的许可，凭什么只写了免费用，没写半句用坏了谁补？

一个全球前十的网站，成本压到只剩一家非营利在扛，那些拿这些内容训练模型、又把查资料的人留在自己对话框里的公司，账上这一栏记在哪儿？

开放这件事，好处散在所有人身上，成本落在同一张账单上。散出去的好处不需要谁负责，那一张账单必须有个人认领。二十五年里，认领的一直只有那一个。

咱每天问聊天机器人一句“维基上怎么说”，那句回答是从 2500 台机器里出来的。机器摆在谁家机房，电费谁交，内存条涨价谁认，这些在对话框里都看不见。看不见，不等于不存在。哪天这些机器买不起了，页面会先变慢，然后少几个语种，再然后有些条目打不开了。

咱手里的免费，一直是有人先垫着的。垫钱那家，买硬件的钱从一年四五百万涨到了一千三百万。
