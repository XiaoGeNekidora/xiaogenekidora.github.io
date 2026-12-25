---
title: "浅谈Minecraft服务器的常用替代和多人联机的种种方案"
slug: "minecraft-multiplayer-server-alternatives"
publishedAt: "2024-01-02T22:21:00.000+08:00"
updatedAt: "2024-01-02T22:21:00.000+08:00"
languages:
  - "中文"
tags:
  - "Other Tech"
notionId: "440000f0-b096-8140-8f79-f74c001e294d"
---

水水文章。


![](../../assets/posts/minecraft-multiplayer-server-alternatives/3a8888e24816.webp)


笔者和HDD 292在寒假时一起游玩了 <i>Create Arcane Engineering</i> 整合包。由于笔者手头拮据，并无多余的资金购置服务器，于是探索了几种常见的服务器平替和端口映射方法，现比较：

# Essential

[Essential](https://essential.gg)是国外大佬团队开发的游戏内社交平台mod，支持好友、聊天、类似基岩版的商城。其好友功能中包含了“加入好友的世界”的功能，允许无服务器连接。

Essential需要<b>正版账号</b>，在联机时优先使用P2P，失败时转发至Essential服务器。P2P在服务器玩家物理距离较近时容易成功，当距离较远时（eg HDD前往返回老家时，其实可能是国内网络环境的问题）容易失败，而Essential服务器国内连接状态不佳，导致Timeout。

# Nat123

[Nat123](https://nat123.com)

? 远古端口映射软件，HHS历史遗留。

实名认证后可以体验免费VIP（本质是转发），转发速度很快。P2P直连问题严重，容易丢包或者数据异常。

不推荐。

# FRP

[FRP](https://github.com/fatedier/frp)

在南京的某廉价VPS上部署FRP即可自建转发（仍然优先P2P），但是游玩双方都需要配置好frpc。配置方法可以看官方教程<code>xtcp</code>一节。亲测转发performance很好。

备注：FRP也常常被用于malicious software。请注意安全！

# SakuraFRP

要钱的，没测试。
