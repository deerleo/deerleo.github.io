---
title: "报告交给政府，表格留给学界"
description: "12 月 5 日，两家公司把发现的加密弱点报给了美国政府，方法不公开，建议尽快迁移，这些都对。紧接着他们做了第四件事：开始决定别人还能不能继续查。发现可以辩护，接管不行。"
tags: [密码学, Anthropic, OpenAI, AI 安全, 前沿模型]
series: "哟哟鹿鸣"
podcast: /assets/audio/2026-12-25-cryptography-gatekeeping.mp3
---

![时间轴上五个节点，从 12 月 5 日两家联合报信，到 12 月 23 日 OpenAI 把密码学试点写进公告，中间隔了十八天。下半部分把信息分成三列：公开的（弱点存在、迁移时间表）、没公开的（哪个算法、怎么攻击）、待定的（继续查的资格）。这三列正好对上全文的判断：报信那部分敞着，准入那部分关着。](/assets/images/2026-12-25-cryptography-gatekeeping/01-timeline.jpg)

十二月的头三个星期，两家最会讲安全故事的公司，把同一件事做成了两半。

12 月 5 日，Anthropic 和 OpenAI 联合发布声明。他们在测试没发布的模型时，各自发现了互联网加密算法里的弱点。原话是 "The weaknesses are in the underlying mathematics and have always existed"，弱点在底层数学里，一直就在。他们通报了美国政府，建议尽快迁到后量子密码，也写明这些发现不影响 NIST 的后量子标准，不构成对公众的即时威胁。

报信、给建议、不公布方法。这三件事都做对了。

问题在第四件。报完信之后，他们开始决定别人还能不能继续找。

报信的人是可辩护的。设卡的人不是。这两件事在同一个月里由同一批人完成，中间只隔了三天。

## 先把他们做对的部分说清楚

12 月 8 日，Anthropic 更新使用政策，明确禁止用 Claude 去 "develop novel or improved methods to break widely used cryptography"，也就是开发新的或改良的破解广泛使用加密的方法。同一天的政策还写清了三条不限制的边界：给应用加加密可以，找加密代码里的漏洞可以，非加密类的量子算法可以。修过期密码套件、修弱随机种子，这些也都能做。

政策里给了一个数字：这些限制预计影响 Opus 上不到 0.006% 的会话。

12 月 5 日的声明里还有一条：两家把自己系统的后量子迁移，从"数年之后"提前到了 2027 年上半年，关键系统更早完成。

这是真抬。找出了真东西，报了该报的人，自己的系统还先动。放在任何一个行业，这都算体面。

而且他们给了理由。12 月 21 日的发布页原话是 "since a single successful jailbreak could compromise privacy across the internet"，一次成功的越狱就可能危及整个互联网的隐私。这个理由是真的。前沿模型能算的东西，落到错的人手里，代价不由犯错的人承担。

所以这篇不是要他们放开。是要问一句：放开与不放开之间，那道线是谁画的，画线的人又在线的哪一边。

## 一张卡能解，一张卡不能

12 月 21 日，Opus 5.6 和 Sonnet 5.6 的系统卡第 1.5 节，有一句话写得很坦白：`these classifiers currently block most defensive security work as well`，这些分类器目前连大部分防御性安全工作也一起拦。

同一句话的后半截是：这项工作可以通过 Cyber Verification Program 解封。也就是说，写漏洞利用的人进不来，做防御的人交材料、过审核，可以进来。

听上去是个正常的设计。

问题是另一张卡不能解。12 月 8 日那份政策里有一句，把这条路堵死了：`the safeguards apply to all customers, including those in the Cyber Verification Program`，这些限制适用于所有用户，包括已经通过网络安全验证计划的成员。

同一家公司，两套闸机。防漏洞利用那套，认证过的防御方能刷卡通过。反密码分析那套，连自己认证过的防御方也一起拦在外面。

一个机构如果只拦坏人，那叫门禁。如果连持证的自己人也拦，那就不只是在拦坏人了，是在管这个领域里还有没有人能干活。

12 月 8 日那次，被禁的是"破解广泛使用加密的新方法"。听上去边界清楚，冲着攻击去的。

但同一份政策的后半段已经写了：限制可能误伤一些不违规的工作，包括新密码的设计，以及和它重叠的数学研究，比如数论和计算复杂性理论。

到 12 月 21 日，系统卡把这句写得更具体：`often block research in cryptography, number theory, complexity theory, and quantum algorithms, and sometimes in fields like algebraic geometry and combinatorics`。

密码学、数论、计算复杂性、量子算法，经常拦。代数几何、组合数学，有时拦。

这几样不是"破解加密"。这是基础数学。数论是两千多年的东西，组合数学在中学课本里就有。12 月 21 日那份说明自己解释了为什么要拦：几十年前代数几何里的结果，后来被用来攻破了 SIDH 这个密钥交换方案。这个理由不假，数学确实连着。

可连着的意思不是同一件事。按这个逻辑，凡是可能通向密码学的东西都该拦，那最后就是全部数学。

系统卡也没藏着，它自己承认会误伤：`We expect these classifiers to block some benign use in these areas, and we hope to reduce the classifiers' scope over time`。预计会拦掉这些领域里一些无害的用法，希望以后能把范围收窄。

承诺给了。"以后"没给日期。

![六行对照：给应用加加密、修过期密码套件、找代码里的 bug 这三项，Anthropic 都明确说不拦，也没人因此被挡在门外；新密码的设计、数论与计算复杂性、代数几何与组合数学这三项，被拦的对象分别是密码学研究者、数学研究者、基础数学研究者。右边一列专门标"被挡在门外的是谁"，因为拦住的是学科，落在人身上是具体的一批研究者。](/assets/images/2026-12-25-cryptography-gatekeeping/02-scope.jpg)

真正让这条线露出形状的，是系统卡紧接着的一段。

它写，Anthropic 内部对同类用途也设了严格限制。例外是 `a small team of our researchers who continue their work for defensive purposes, testing which encryption methods remain secure and helping to fix those that don't. This team consults closely with the US government`。

一小队自己的研究员，继续做防御性工作，测哪些加密方法还站得住，帮着修站不住的那些。这队人和美国政府密切协商。

能力没有消失。它换了地址。从"所有用户"搬到了"自己那一小队人加美国政府"。

![四层人，四种进门方式。最里面是内部小队，照常做还配政府协商；往外是过了 Cyber Verification Program 审核的防御方，能解网络安全那套拦截，解不了密码学这套；再往外是普通付费用户，被拦了只看到回复降级到旧模型；最外面是学界和独立研究者，要填表，标准没公开。颜色深浅按"能不能直接干活"排，不按人数排。](/assets/images/2026-12-25-cryptography-gatekeeping/03-who.jpg)

12 月 18 日那篇讲预训练限制的文章，逻辑一模一样：对外发布的模型加限制，内部研究模型不加，作者自己写 "Our internal research models do not have these limits"。

对外收紧，对内放开。这个组合不新鲜，很多公司都这么干。新鲜的是它被写进了公开文档，还配了一个理由：自己管得住自己的发现，管不住别人的。

这话有一半是真的。它管得住自己那队人。它管不住的是：别人还有没有机会找到第二个、第三个。

12 月 21 日，OpenAI 网络安全负责人 Fouad Matin 在 X 上说了个试点，叫 Daybreak for Cryptography。同一份 GPT-6.2 Cyber 公告的末尾写着：`we plan to iteratively extend trusted access through a pilot program`，计划通过一个试点项目逐步扩大受信任访问。

入口是一张报名表。据公开报道，表里要填背景、研究计划、有没有做过 Daybreak 验证、ChatGPT 账户有没有开硬件安全密钥。

这至少是一道门。门后面有没有人，什么时候开，给哪些模型，OpenAI 自己说还没定。它的帮助中心写着 `Approval is not automatic`，批准不是自动的。

两家不是一回事。一家在门上装锁，一家在门边摆了张登记表。登记表不等于进门，但登记表至少承认了门外有人。

12 月 11 日，密码学界先说了话。公开信要求两家"change course"，在 `narrow safeguards against misuse` 的前提下，给密码学界开放前沿模型。信里那句最要命：因为对手可以换别的模型去找同样的漏洞，限制防御方反而会给攻击方优势。

截至 12 月 25 日，这封信有 347 个签名。学术教研 209 人，业界 75 人，学生和博士后 63 人。名单里有 Dan Boneh、Mihir Bellare、Bruce Schneier、Martin Hellman 这些名字。

这封信没有要求全面放开。它承认防止攻击者利用前沿模型符合公共利益，只要求窄口径下的访问。这不是一封要拆墙的信，是一封要钥匙的信。

而 12 月 5 日那份联合声明里，两家自己引了图灵奖得主 Shafi Goldwasser 的话：`slowing legitimate research will not prevent adversaries from making similar discoveries`，拖慢正当研究，挡不住对手做出同样的发现。

这句话是他们自己选的，印在他们自己的公告里。三天后，锁装上了。

## 谁来判断谁是防御者

据路透社 12 月 6 日报道，Google 在 11 月基本停掉了相关研究，Anthropic 从 10 月起就处于暂停状态。报道还说，美国国家安全局在考虑要求做敏感密码学研究的人持有政府安全许可，并考虑对 AI 辅助的重大破解发现保留先行审阅权。这是报道，不是官方文件，但方向和时间对得上。

把这个背景放回去，那条线就更清楚了。

一个做安全研究的机构，和一个发牌照的机构，是两种身份。前者靠公开的攻防存活，后者靠准入名单存活。

密码学这一行能信到今天，靠的就是谁都能来试。算法公开，论文公开，攻击方法公开，谁都能拿锤子敲一敲，敲不碎才算数。这就是同行评议的意思：不是几个人点头，是所有人都有权来拆。

现在这条路变成了填表。填表的人是被审的对象，审的人是自己人，最终点头的在政府那边。

那么问题就来了。

谁来判断谁是防御者？一个在读博士生想复现一篇公开论文里的攻击，和一个人想真的去打银行的密钥交换，请求文本可能一字不差。分类器分得出来吗？

填表的人自己就是被审的对象，这算哪门子同行评议？

如果继续查下去的资格，最后只剩两家公司和它们的政府，那下一个弱点，谁会先知道？

这篇写到这儿，该说的都说完了。

咱大多数人不会拿 Opus 去算数论，也进不了那张表。可你的银行转账、你的聊天记录、你手机上那张 SIM 卡，靠的全是这套加密。这套东西之所以还能用，不是因为哪家公司替咱看着，是因为一直有人在公开地敲它。

敲的人少了，不等于它变结实了。只等于没人告诉你它哪儿裂了。

发现可以辩护。接管不行。
