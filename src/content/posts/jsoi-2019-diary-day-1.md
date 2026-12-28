---
title: "JSOI 2019 Diary Day 1"
slug: "jsoi-2019-diary-day-1"
publishedAt: "2019-04-06T18:42:00.000+08:00"
updatedAt: "2019-04-06T18:42:00.000+08:00"
languages:
  - "中文"
tags:
  - "Diary"
  - "CP"
notionId: "440000f0-b096-8176-a35f-f01ab0b5b037"
---

应XZM要求，这次改用中文

> I told you there was nothing wrong with %I64d and %lld!<br />— XGN

<i><b>预言：6题省选题中至少有3题和数据结构有关</b></i>

## Problem A

给出长度为N的整数数组A。求出A中区间异或值最大的K个的异或和。

好吧，其实60分很好拿（N小于等于1000）。但是忘开LL了，然后萎了……顺便提一下，ZKY也忘开LL了……SYR写成%I64d了……100分的做法是堆+可持久化Trie

| 我和 神犇 | 分数 | 预计分数 |
| --- | --- | --- |
| XGN | 0 | 60 |
| ZKY | 0 | 60 |
| SYR | 0 | 60 |
| Dummy Rong. | 80 | 80 |
| Chairman Jing. | 0 | 100 |
| Golden Jin. | 0 | 60 |

## Problem B

给出一个字符串S和NA个字符串A，NB个字符串B。已知Ai=S\[LAi:RAi\],Bi=S\[LBi,RBi\]和M个对应关系：A\[x\]->B\[y\]。

求最长的T使得T=T1+T2+T3+...+Tq，使得Ti=Aj且A\[j\]->B\[x\]且B\[x\]是A\[T\[i+1\]\]的前缀 for at least one j,x and any i.

40分做法为Hash+图论。满分要用线段树辅助构图和SA/SAM。<s>一看就不可做，所以直接跳过</s>

| 我和神犇 | 分数 | 期望分数 |
| --- | --- | --- |
| XGN | 0 | 0 |
| ZKY | 0 | ? |
| SYR | 10 | 40 |
| Chairman Jing | 0 | ? |

## Problem C

毒瘤题，<s>然而我花了4个小时在做他</s>

| 我和神犇 | 分数 | 期望分数 |
| --- | --- | --- |
| XGN | 25 | 29 |
| SYR | 16 | 16 |
| Chairman Jin. | 14 | ? |
| ZKY | 12 | ? |

## Conclusion

<s>毒瘤比赛</s> 我太菜了

## Afternoon

中午在today的带领下前往汉堡王饱餐一顿，结果一个?没人吃……带到了下午讲题。

下午讲题老师暴力迟到20分钟<s>还看不懂解法要请同学就跟JKL一个样</s>然后就出成绩了……然后爆了……然后，就没有然后了

简单复测后草率吃完饭（在TOM牛排餐厅）回酒店了。

> <b>神秘♂信息1</b>：下午SYR神犇一直在?自己连%I64d都不知道

> <b>神秘♂信息2</b>：其实下午看到了可爱的橘猫，不怕人哦(●'◡'●)
