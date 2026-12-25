---
title: "2019 多校(MUTC) Diary Round 4"
slug: "mutc-2019-diary-round-4"
publishedAt: "2019-07-31T23:06:00.000+08:00"
updatedAt: "2019-07-31T23:06:00.000+08:00"
languages:
  - "中文"
tags:
  - "Diary"
  - "CP"
notionId: "440000f0-b096-81a9-952f-d4bfe26ce096"
---

大家好，我是（这场比赛里啥都没干的）XGN。今天的BLOG由我来<s>糊</s>写。

# 赛前

由于昨天的CF，我和MK早上起的都不早，大概都是11点左右吧。正当我在玩TH的时候，SYR的“I AM READY”到了，我才发现已经11：59了。于是匆忙没吃午饭便开始了。SYR从1001开始，我从1005开始，MK在恰饭……<br />这时：


<figure class="notion-figure">

![start.jpg](../../assets/posts/mutc-2019-diary-round-4/c51652cf39da.webp)

<figcaption>

start.jpg

</figcaption>
</figure>


# 1005

不会做……

# 1006

做你?（Horse）呢……

# 1001


<figure class="notion-figure">

![accept.jpg](../../assets/posts/mutc-2019-diary-round-4/0456c21a784d.webp)

<figcaption>

accept.jpg

</figcaption>
</figure>


这个时候，MK回来了，和SYR讨论了一下1001，SYR便开始coding，随手A掉。MK说“1010”很可做。真的吗？答案马上揭晓。

# 1007

1007发现图出问题了，不过可以做。原图在此（滑稽）：

![](https://blog.hellholestudios.club/wp-content/uploads/2019/07/weirdProb-300x184.png)

然后MK说这道题他会群论的做法，于是就开始写了，然后就WA了……我在网上瞎看了一点东西（奇偶性），看MK WA了，也开始胡写，然后也WA了……这时候，又到了Grandbatcher的时候了！


<figure class="notion-figure">

![grandbatcher.jpg](../../assets/posts/mutc-2019-diary-round-4/7092bc9413f6.webp)

<figcaption>

grandbatcher.jpg

</figcaption>
</figure>


我随便造了一组数据：

```javascript
1 2 3 4
5 6 7 8
9 10 11 12
13 14 0 15
```

YES，很显然对不对？结果我们两个都WA了…… (facepalm)


<figure class="notion-figure">

![accept.jpg](../../assets/posts/mutc-2019-diary-round-4/4a110a84f0a3.webp)

<figcaption>

accept.jpg

</figcaption>
</figure>


然后MK AC了，我也AC了……

# 1008

就在刚刚我们在做1007时，SYR已经开始切1008了。其实，在那之前，我们对的“钢筋”（插进来的两个人）已经RE了……SYR结果跟随他们的脚步，也RE了。在经过一番TLE和WA的斗争后，包括MK的帮助下，通过了1008.


<figure class="notion-figure">

![accept.jpg](../../assets/posts/mutc-2019-diary-round-4/41d80894eaab.webp)

<figcaption>

accept.jpg

</figcaption>
</figure>


# 1010

MK曾说过很可做的题目想了半天却没有想法。用了Rho却TLE。然后MK就和SYR讨论出来了一种神秘做法……然后WA了……不用说：


<figure class="notion-figure">

![grandbatcher.jpg](../../assets/posts/mutc-2019-diary-round-4/fcafff197395.webp)

<figcaption>

grandbatcher.jpg

</figcaption>
</figure>


拿“钢筋”的AC程序对拍，果然发现了错误。<br />MK一番修正后通过了。


<figure class="notion-figure">

![accept.jpg](../../assets/posts/mutc-2019-diary-round-4/bbe0ccf56878.webp)

<figcaption>

accept.jpg

</figcaption>
</figure>


# 1003

最后看上去最可做的就是这题了。此时外面已经开始下雨了。首先先是SYR推了一点结论，将N和K按奇偶性分类，但是却无法处理N,K都为奇数的情况。这时MK在此基础上又推出了新的理论，经过了这样那样我也不知道的推理和递推式找到了通解。然后一写，WA了……你肯定在想：<br />GRANDBATCHER TIME<br />然而并没有 :P<br />结果就没做出来。


<figure class="notion-figure">

![clear.jpg](../../assets/posts/mutc-2019-diary-round-4/2d7fef100df0.webp)

<figcaption>

clear.jpg

</figcaption>
</figure>


# Conslusion

Day4果然做出来了4题呢。<br />不过我好像又在摸鱼呢，果然是该队最菜呢\~ （笑）<br />啊，说起来，是该玩TH的时候了呢。<br />不过，这一篇BLOG技术含量差了许多\~还是应该SYR来写好啊，有写BLOG的天赋。
