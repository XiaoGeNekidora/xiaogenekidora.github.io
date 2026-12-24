---
title: "Orange Boy Can You Solve It Out? Ep.41"
slug: "obcysio-41"
publishedAt: "2020-12-13T13:16:00.000+08:00"
updatedAt: "2020-12-13T13:16:00.000+08:00"
languages:
  - "English"
tags:
  - "OBCYSIO"
notionId: "440000f0-b096-81e1-943f-d73c79b6607a"
---

Long time no see 思考题!

# Allow me to cut through those words!

Have you ever played <i>Danganronpa</i>? It's a game which allows you to cut through others words by exposing lies. Our adorable swordsman Ookami decides to try it too!

There are N words Ookami needs to cut. They will appear in a plane as rectangles. The i-th one will appear at second $t_i$, with its left-up corner at $(a_i,b_i)$ and right-down corner at $(c_i,d_i)$. The left-up corner will move to $(e_i,f_i)$ and its right-down corner will move to $(g_i,h_i)$ linearly and smoothly in $T_i$ seconds. It will also have a health of $H_i$

In every moment, Ookami can choose one of the following lines and damage all rectangles that intersect with it(include boundaries) and doing this will cost her 1 energy.

- y=x
- x=0
- y=0
- y=-x

What's the minimal number of energy Ookami has to spend to kill all rectangles?

Please note that:

- A rectangle will die when its health is 0
- Ookami can cut multiple times in a single moment even with different lines.
- She doesn't need to cut them at integer seconds.

# Constraints

For 60%, $1\leq N\leq 100, -100\leq a_i,b_i,c_i,d_i,e_i,f_i,g_i,h_i,T_i,t_i\leq 100, H_i=1$

For all tests, $1\leq N\leq 10000, -10^9\leq a_i,b_i,c_i,d_i,e_i,f_i,g_i,h_i,H_i,T_i,t_i\leq 10^9$
