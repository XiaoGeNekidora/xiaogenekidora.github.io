---
title: "2019 多校(MUTC) Diary Round 8"
slug: "mutc-2019-diary-round-8"
publishedAt: "2019-08-16T08:08:00.000+08:00"
updatedAt: "2019-08-16T08:08:00.000+08:00"
languages:
  - "中文"
tags:
  - "Diary"
  - "CP"
notionId: "440000f0-b096-81ca-b96d-e034847adf37"
---

大家好，我是许久不见的XGN。今天早上闲着没事干，就决定把Blog给<s>糊</s>写了。

# Before Start

12：00，比赛正式开始。可是我们队仍然在讨论某教练请我们吃饭的问题。<s>白送饭，当然恰</s>。但是只有SYR一人应邀前往。为什么？MK在老家，当然不能；我又不可能在6点之前赶到餐馆，教练也说6点截止。所以就Bye了\~<br />先看的是1011和1010。

# 1010

1010是一个大模拟。写起来也没有什么难度。XGN作死的使用了double但实际上是可以过的。所以很快的1010就pass了。

# 1011

<s>据说</s> SYR和MK讨论出来了一个贪心，每次选最近的，结果就是WA啊，数据也非常好找：

> 1<br />4<br />100 10<br />100 1000<br />10 10<br />100 10

答案很明显是240.但是gj的贪心和我们的贪心全部输出220.<s>gj的程序是怎么过的？？</s> 这个时候，我们还发了一条Clarification来<s>指责出题人数据太弱</s>友情提醒出题人。得到的回复是：

> thank you very much<br />we might investigate it after the contest ends

<s>明摆着不负责的样子吗</s> 但是我不关心他们改不改数据了<s>反正都过不去</s>。<br />结果是到最后1011都没有过。<br /><i>Tension Point:20%</i>

# 1003

1003我一看：输入两个数，输出一个数。明摆的打表题。于是自己打了一个表看了一下1e6以下的数据，发现只有d=1的时候有解！那d=1的时候怎么办？OEIS:Hello,Boy\~


<figure class="notion-figure">

![oeis](../../assets/posts/mutc-2019-diary-round-8/6c2560fe990d.webp)

<figcaption>

oeis

</figcaption>
</figure>


我再一看


<figure class="notion-figure">

![seq](../../assets/posts/mutc-2019-diary-round-8/08c8db440d98.webp)

<figcaption>

seq

</figcaption>
</figure>


太好了！是时候抄抄抄！！然后就WA了。<br />这时候，我才发现$d\neq 1$ 的时候也有解，不过大于1e6罢了……于是我再一看！


<figure class="notion-figure">

![oeis2](../../assets/posts/mutc-2019-diary-round-8/007334a6fd45.webp)

<figcaption>

oeis2

</figcaption>
</figure>


太爽啦！不仅如此，d=3到9都有！<br />最后程序写出来就成了这个样子：


<figure class="notion-figure">

![prog](../../assets/posts/mutc-2019-diary-round-8/1c48335a644d.webp)

<figcaption>

prog

</figcaption>
</figure>


最后AC成功。

# 1009

看上去就是分类讨论，SYR：分类讨论肯定是WAWAWA。不分类讨论怎么做了？当然是离散化+建图啦！于是写了一发WAWAWA。经过长时间调试，SYR找出了一堆BUG但是还是WAWAWA……XGN决定帮助她，便写了一个分类讨论，还是WAWAWA，调试后XGN自闭了，把题丢了。这时候MK又来凑热闹，写写写，然后就轻松AC。


<figure class="notion-figure">

![skype](../../assets/posts/mutc-2019-diary-round-8/6f34ff1b965e.webp)

<figcaption>

skype

</figcaption>
</figure>


<i>Tension Point:50%</i>

# 1006

1006非常明显是个树DP，仍然交给SYR来写，然后写写写，TLETLETLE。调了几发还是TTT。于是准备抛弃之前的DP，换root-change DP。结果写写写，WAWAWA，非常的高兴！然后又batch了一会，找了几个错，但没有时间改了，然后就爆了……<br /><i>Tension Point:100%</i>

# 1004

题目都没看就被MK迅速的AC了。

# 队员心理交流


<figure class="notion-figure">

![blob](../../assets/posts/mutc-2019-diary-round-8/0cb4e232e629.webp)

<figcaption>

blob

</figcaption>
</figure>



<figure class="notion-figure">

![blob](../../assets/posts/mutc-2019-diary-round-8/8b62e9a91613.webp)

<figcaption>

blob

</figcaption>
</figure>



<figure class="notion-figure">

![blob](../../assets/posts/mutc-2019-diary-round-8/0fac56de3c42.webp)

<figcaption>

blob

</figcaption>
</figure>



<figure class="notion-figure">

![blob](../../assets/posts/mutc-2019-diary-round-8/22aad19c4b27.webp)

<figcaption>

blob

</figcaption>
</figure>



<figure class="notion-figure">

![blob](../../assets/posts/mutc-2019-diary-round-8/59cd99832f8b.webp)

<figcaption>

blob

</figcaption>
</figure>
