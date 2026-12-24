---
title: "Comparison of Danmaku Engines"
slug: "comparison-of-danmaku-engines"
publishedAt: "2021-05-24T19:51:00.000+08:00"
updatedAt: "2021-05-24T19:51:00.000+08:00"
languages:
  - "English"
tags:
  - "Gamedev"
notionId: "440000f0-b096-8141-8597-e4e739a16642"
---

✔️ = Good

⭕ = Partial

❌ = Bad/Unimplemented

In this article I will talk about some Touhou bullet hell engines in and out of HHS

| Feature | TestSTG 1 | TestSTG 2 | TestSTG 3 | TestSTG 4 | TestSTG S (Scratch Edition) | Jade | Koto (TestSTG 5) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Bullet | ✔️ | ✔️ | ✔️ | ✔️ | ✔️ | ✔️ | ✔️ |
| Bullet Count | \~10k | \~10k | \~5k | \~500 | \~50 | \~120k | \~20k |
| Laser | ❌ | ❌ | ✔️ | ❌ | ❌ | ❌ | ⭕ |
| Curve Laser | ❌ | ❌ | ✔️ | ❌ | ❌ | ❌ | ⭕ |
| Player Animation | ✔️ | ✔️ | ✔️ | ✔️ | ❌ | ✔️ | ✔️ |
| Player Control | ✔️ | ✔️ | ✔️ | ✔️ | ❌ | ✔️ | ✔️ |
| Player Shot | ✔️ | ✔️ | ✔️ | ✔️ | ❌ | ✔️ | ✔️ |
| Player Bomb | ❌ | ⭕ | ✔️ | ⭕ | ❌ | ⭕ | ⭕ |
| Enemy | ✔️ | ✔️ | ✔️ | ✔️ | ❌ | ✔️ | ✔️ |
| Enemy Animation | ❌ | ❌ | ❌ | ❌ | ❌ | ✔️ | ✔️ |
| Item | ❌ | ✔️ | ✔️ | ❌ | ❌ | ✔️ | ✔️ |
| Life System | ❌ | ✔️ | ✔️ | ❌ | ❌ | ✔️ | ✔️ |
| Graze | ❌ | ✔️ | ✔️ | ✔️ | ❌ | ✔️ | ✔️ |
| Score | ❌ | ✔️ | ✔️ | ✔️ | ❌ | ✔️ | ✔️ |
| Spellcard | ✔️ | ✔️ | ✔️ | ❌ | ❌ | ❌ | ✔️ |
| Survival Card | ❌ | ✔️ | ✔️ | ❌ | ❌ | ✔️ | ✔️ |
| Card History | ❌ | ❌ | ✔️ | ❌ | ❌ | ❌ | ✔️ |
| Boss | ✔️ | ✔️ | ✔️ | ❌ | ❌ | ✔️ | ✔️ |
| Dialog System | ❌ | ✔️ | ✔️ | ❌ | ❌ | ❌ | ✔️ |
| Stage System | ❌ | ✔️ | ✔️ | ⭕ | ❌ | ✔️ | ✔️ |
| Replay | ❌ | ✔️ | ✔️ | ❌ | ❌ | ❌ | ✔️ |
| Ending | ❌ | ✔️ | ✔️ | ❌ | ❌ | ❌ | ✔️ |
| Credit | ❌ | ⭕ | ✔️ | ❌ | ❌ | ❌ | ✔️ |
| Stage Practise | ❌ | ❌ | ✔️ | ❌ | ❌ | ✔️ | ✔️ |
| Spell Practise | ❌ | ❌ | ✔️ | ❌ | ❌ | ✔️ | ✔️ |
| Music Room | ❌ | ❌ | ✔️ | ❌ | ❌ | ✔️ | ✔️ |
| Config | ❌ | ❌ | ❌ | ❌ | ❌ | ✔️ | ✔️ |
| Script Language | Java | Java TGS | DNH | JS | Scratch | Java | Kotlin |
| Platform | All | All | Win | macOS | Web | All | All |
| Open-source | ❌ | ✔️ | ✔️ | ✔️ | ❌ | ✔️ | ✔️ |
| Released | ❌ | ✔️ | ✔️ | ✔️ | ❌ | ❌ | ✔️ |
| Demo Game | - | Re:ZJSTG | The Lost Forest\</br>TestSTG3 | - | - | JadeDemo | ZJSTG2 |

- TGS is TestSTG2's custom script language. It need to be compiled using tgs2stg tool before use.
