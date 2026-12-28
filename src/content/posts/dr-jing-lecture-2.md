---
title: "Dr.Jing's Lecture Note Ep.2"
slug: "dr-jing-lecture-2"
publishedAt: "2019-07-24T12:49:00.000+08:00"
updatedAt: "2019-07-24T12:49:00.000+08:00"
languages:
  - "中文"
  - "English"
tags:
  - "Algorithm"
  - "CP"
notionId: "440000f0-b096-814f-92f7-d17e23937b3d"
---

# OGF - Cayley Formula

## Question Statement

<b>Prove</b> # of trees on \[n\] = $n^{n-2}$

## Solution

$f:(1,2,3,...,n)\to(1,2,3,...,n)$<br />$f(1)=1,f(n)=n$<br />Functional Digraph(directed graph) $D$<br />$V(D)=[n]$ 编者注：V为节点集合<br />$(i,j)\in E(D)$ if $f(i)=j$ 注：E为边集合

> <b>Example</b><br />\| x \| 1 \| 2 \| 3 \| 4 \| 5 \| 6 \| 7 \| 8 \| 9 \| 10 \| 11 \| 12 \| 13 \| 14 \| 15 \|<br />\| -- \|<br />\| f(x)  \| 1 \| 5 \| 3 \| 11 \| 10 \| 12 \| 5 \| 15 \| 12 \| 7 \| 1 \| 7 \| 15 \| 3 \| 15 \|<br />The graph looks like follows:


<figure class="notion-figure">

![blob.jpg](../../assets/posts/dr-jing-lecture-2/58543b058a2c.webp)

<figcaption>

blob.jpg

</figcaption>
</figure>


> 将环用最小的点表示并且拆环，得：


<figure class="notion-figure">

![blob.jpg](../../assets/posts/dr-jing-lecture-2/5d70a678ac07.webp)

<figcaption>

blob.jpg

</figcaption>
</figure>


# Permutation: Cycle Rep

## Example Of Cycles

in $(^{id=1,2,3,4,5,6,7,8,9}_{va=4,6,1,7,5,2,3,9,8})$<br />cycles are $(1,4,7,3)(5)(2,6)(8,9)$

## Problem Statement

C(n,k) is the # of permutations of n with k cycles.<br /><b>Prove</b> $\sum_{i=1}^nC(n,k)x^k=\prod_{i=1}^n(x+i-1)$

## Solution

Let $Cu(x)=\sum_{i=1}^nC(n,k)x^k=\prod_{i=1}^n(x+i-1)$<br />将最小数设为Cycle的代表：如上例$(1,4,7,3)(2,5)(8,9)(5)$<br />按最小数逆序排序Cycle$(8,9)(5)(2,6)(1,4,7,3)$<br />$\sum_{i=1}^nC(n,k)x^k=[x^k]Cu(x)$<br />$\prod_{i=1}^n(x+i-1)=x(x+1)(x+2)...(x+n-1)$

> <b>Example</b><br />\| step \| choose \| cycles \|<br />\| -- \|<br />\| 1 \| x \| (1) \|<br />\| 2 \| x \| (1)(2) \|<br />\| 2 \| 1 \| (1,2) \|<br />\| 3 \| x \| (3)(2)(1) \|<br />\| 3 \| 2 \| (2,3)(1) or (2)(1,3) \|<br />即，若取x=newCycle<br />取常数=加到原来的一个环中

# Another Problem

## Problem Statement

S(n,k)=# of partitions of n elements into k blocks(顺序不重要) (不能为空)<br /><b>Prove</b> $S(n,k)=\frac{1}{k!}\sum_{i=0}^k(-1)^k\binom{k}{i}(k-i)^n$

## Solution

$\frac{1}{k!}$ 顺序不重要<br />$\sum_{i=0}^k$ 枚举至少i个为空<br />$\binom{k}{i}$ 选i个<br />$(k-i)^n$ 随便放东西

# Prove Problem I

## Problem Statement

<b>Prove</b> $A(n,k)=\sum_{i=0}^k\binom{n+1}{i}(k-i)^n$ (A(n,k) is # of permutations with k runs)

## Solution

$\sum_{i=0}^k$空run的个数<br />两次容斥

# Prove Problem II

## Problem Statement

<b>Prove</b> $D(n)=n!\sum_{k=0}^n\frac{(-1)^k}{k!}$<br />D(n):# of permutations with no fix points(错排)

## Solution

$D(n)=\sum_{k=0}^n\frac{n!}{k!}\times(-1)^k$<br />$(-1)^k$ 容斥<br />$\frac{n!}{k!}$是$A^{n-k}_n$<br />k枚举多少个在自己位置上

# Homework

## Q1

find # of planar graph (labelled) on N nodes.<br />(Please see the <i>O.Gimenei and M.Noy Asymptotic enumeration and limit laws of planar graphs J.A.M.S,2009</i> for answers.)

## Q2

find # of unlabelled planar graphs on N nodes. <i>Problems Open(Unsolved By Everyone)</i>

# Contact the teacher

YiFan Jing 荆一凡<br />[Mail](mailto:yifanjing17@gmail.com)<br />[Blog](https://yifanjing.wordpress.com)
