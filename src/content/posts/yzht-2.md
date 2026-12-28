---
title: "YZHT Ep.2 少见的三分"
slug: "yzht-2"
publishedAt: "2024-05-17T18:33:00.000+08:00"
updatedAt: "2024-05-17T18:33:00.000+08:00"
languages:
  - "中文"
tags:
  - "Algorithm"
  - "CP"
notionId: "440000f0-b096-81d8-b4db-ef0d684dade1"
---

题目：给出一个圆和两点，求这两点间最短路线的距离，要求路线经过圆内部或边上的任意一点。

链接：[104871G](https://codeforces.com/gym/104871/problem/G)

如果两个点有一个在圆内（上）就好了……

如果两个都在圆外，设经过的圆上一点有仰角$\alpha$，那么注意到答案关于$\alpha$一定只有一个极小值。就可以三分了！

难度不高，但是可以复习一下三分法。<br />三分法的分析：[OI-wiki](https://oi-wiki.org/basic/binary/#%E4%B8%89%E5%88%86%E6%B3%95)

听说也可以分析凹凸性用二分就可以完成？
