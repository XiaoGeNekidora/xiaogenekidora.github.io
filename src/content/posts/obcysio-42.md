---
title: "Orange Boy Can You Solve It Out? Ep.42"
slug: "obcysio-42"
publishedAt: "2020-12-15T21:01:00.000+08:00"
updatedAt: "2020-12-15T21:01:00.000+08:00"
languages:
  - "English"
tags:
  - "OBCYSIO"
notionId: "440000f0-b096-8144-b83e-da616c4cc69e"
---

思考题 with anime again

# Spicy Wolf

XGN have watched the famous anime <i>Spice and Wolf</i> and now as usual, he will propose a problem.

In the country, there are N cities and M bidirectional roads. Each road connects two city and has a dangerous point Di. Each city has three properties: Pi - the profit, Fi - the deliciousness of the food there and Gi - the number of attractions in the city.

Now Lawrence, Horo and Nora are at city 1. Before the trip, Lawrence will give Nora X coins, which will be determined by you. This will make all roads with dangerous points less than or equal to X be available for passing.

Their journey will last for T days. In each day, they will first move to an adjacent city. There Lawrence will do some business and get Pi coins. The way they determine which city to go will follow these rules:

- Assume they are at city x and all adjacent cities are in <code>adj</code>
- Horo will first choose an adjacent city i randomly with the probability  $\frac{F_i}{\sum_{i\in adj} F_i}$
- Then Nora will choose an adjacent city j randomly with the probability  $\frac{G_j}{\sum_{j\in adj} G_j}$
- Then among city i and j, they will go to the one with higher profit.

For example, if the adjacent cities have <code>[{P,F,G}]=[{1,2,3},{2,3,4},{5,6,7}]</code>, then a possible process is:

- Horo chose city 1
- Nora chose city 3
- Lawrence decided to go to city 3 because it had higher profit
- Possibility of this scene:  $\frac{2}{2+3+6}*\frac{3}{3+4+7}$

What's the maximum expected profit after day T when the initial X is optimal? Please print the profit and the initial X.

# Constraints

For all tests, $1\leq N\leq 50, 1\leq M\leq \frac{N*(N-1)}{2}, 1\leq P_i,F_i,G_i,D_i \leq 10^5, 1\leq T\leq 10^9$

The size of the set of all Di is no bigger than 50.

All Pi are different

# Hint

Brute force X, calculate expected value adjacent matrix, do matrix fastpow on it.

# Wish you a Happy New Year!
