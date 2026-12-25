---
title: "reMarkable中国使用手册"
slug: "remarkable-china-guide"
publishedAt: "2022-05-17T22:02:00.000+08:00"
updatedAt: "2022-05-17T22:02:00.000+08:00"
languages:
  - "中文"
tags:
  - "Other Tech"
notionId: "440000f0-b096-813b-af59-d39753e7a651"
---

大家好，我是XGN！考虑到Blog上的技术内容属实有点少，今天就带来一点实用的。

笔者几个月前有幸捡到某reMarkable 1代产品，搭载了0.4的系统。由于某些臭名昭著的问题，笔者不得不做一些调教使其能够正常工作。现将笔者的调教经历发在这里，希望对大家有所帮助。

# 问题概述

或许是网络原因，在中国大陆连接reMarkable的官方和服务器难度较大，无法正常传输文件、同步账号、下载系统更新。同时由于reMarkable缺少中文字体，无法阅览包含CJK字符的文件。

然而，幸运的是，reMarkable非常的自由，非常地开放，第三方程序github上遍地开花。大部分问题都可以站在巨人的肩膀上解决。

非常有用的集合帖[Awesome Remarkable](https://github.com/reHackable/awesome-reMarkable)

# 采用软件

- WinSCP
- Python3
- Linux Subsystem for Windows

# 第一步：获取IP和Root密码

进入reMarkable中的设置，选择Help，在Copyrights and licenses下，General information页面的底部可以找到你的remarkable的IP和root密码，全部记下来。

可以配置ssh免密登录，详情请Google。

# 解决：传输文件

可以使用[pdf2remarkable](https://github.com/adaerr/reMarkableScripts/blob/master/pdf2remarkable.sh)

不过，笔者所使用的自己魔改了一下，如果上述失败可以尝试[pastebin](https://pastebin.com/qmzbQgZc)

将remarkable用USB连接到电脑，在<b>Linux环境</b>下运行<code>./pdf2remarkable.sh -r a.pdf</code> 然后输入remarkable密码即可。 Epub也可以上传

如果没有自动重启或看不到文件，请重启reMarkable。

# 解决：离线更新

下载[remarkable-update](https://github.com/ddvk/remarkable-update)

在[这里](https://thelastzombie.github.io/remarkable-firmware/https://thelastzombie.github.io/remarkable-firmware/)下载系统更新，放到updates文件夹下。

运行<code>python serve.py</code>（不必Linux）

在reMarkable上连接和电脑同一个局域网，找到<code>/usr/share/remarkable/update.conf</code>文件（可通过WinSCP）

改这一行为：<code>SERVER=http://电脑的IP地址:8000</code>

电脑的IP地址可以通过在Windows上<code>ipconfig</code>查看。

然后重启reMarkable，之后手动点击检查更新即可

# 解决：中文字体

将你的字体复制到<code>/usr/share/fonts/ttf</code>文件夹下即可。

如果分区磁盘空间不足，可以将文件放在<code>home/</code>下，然后链接过去：<code>ln -s home/font.ttf font.ttf</code>

然后在你原来全是豆腐的epub文件中Reset Text Setting或是随便调整一下字体大小什么的，应该就好了。
