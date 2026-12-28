---
title: "C/C++ Weird Grammar All In one"
slug: "cpp-weird-grammar"
publishedAt: "2026-12-28T11:29:00.000Z"
updatedAt: "2026-12-28T14:37:00.000Z"
languages:
  - "中文"
tags:
  - "Develop"
notionId: "444000f0-b096-807c-9457-f7a6800b2c54"
---

笔者正在参与一个基于LLVM的项目，但是笔者从未用过生产级C/C++（写过个人项目和ACM代码，但是C是真的没写过）。Agents和LLM给出了一些神奇的写法，让笔者困惑，笔者在此作为quiz列出，考考你的C++水平。

# do while 0

```c
#define SWAP(a, b) do { \
    int tmp = (a);      \
    (a) = (b);          \
    (b) = tmp;          \
} while (0)
```


<aside class="notion-callout" data-color="gray_bg" data-icon="❓">
<div class="notion-callout-icon" aria-hidden="true">❓</div>
<div class="notion-callout-content">

<code>do{}while(0)</code>的作用是什么？

</div>
</aside>


<details class="notion-toggle">
<summary>答案</summary>

为什么要写成 <code>do { ... } while (0)</code>：

- 让宏在语法上像<b>一条语句</b>，可以安全地放在 <code>if/else</code>、<code>for</code> 等后面。
- 避免只用 <code>{ ... }</code> 时出现 <code>if (cond) { ... }; else</code> 这种分号导致 <code>else</code> 匹配错误。
- 保证宏里的多条语句作为一个整体执行。
- 可以使用 <code>break</code> 快速跳出，部分弥补了C没有匿名函数的问题。

</details>


# Define + comment

```c
#define PRINT printf("a") \
  printf("b") \
  // printf("c") \
  // printf("d") \
  printf("e") \
  printf("f") 
```


<aside class="notion-callout" data-color="gray_bg" data-icon="❓">
<div class="notion-callout-icon" aria-hidden="true">❓</div>
<div class="notion-callout-content">

PRINT宏的输出是什么？

</div>
</aside>


<details class="notion-toggle">
<summary>答案</summary>

a和b，没有cdef。因为//的换行符优先级比宏的换行符优先级高。高亮也暴露了这一点。

</details>


# 游离&

```c
[&]() -> DominatorTree & {
	//some kind of code here
}
```


<aside class="notion-callout" data-color="gray_bg" data-icon="❓">
<div class="notion-callout-icon" aria-hidden="true">❓</div>
<div class="notion-callout-content">

第一行第二个&是什么意思？

</div>
</aside>


<toggle>
答案

DominatorTree的引用。写成这样就好懂了：

```c
[&]() -> DominatorTree& {

}
```
</toggle>

# 同样是立即数……


<aside class="notion-callout" data-color="gray_bg" data-icon="❓">
<div class="notion-callout-icon" aria-hidden="true">❓</div>
<div class="notion-callout-content">

用clang作为编译前端，目标是LLVMIR，使用标准的编译参数（也就是不含<code>-disable-llvm-verifier</code>等）。下面两种情况哪个/些会编译成功：

<ol>
<li>
C中调用了一个包含immarg的intrinsic，并且在immarg对应的参数内填入非编译常量 
</li>
<li>
C中调用了一个包含"i"要求的inline asm，并且在"i"参数内填入非编译常量。
</li>
</ol>

</div>
</aside>


<details class="notion-toggle">
<summary>答案</summary>

| 情况 | <code>clang -S -emit-llvm</code> 的结果 |
| --- | --- |
| <b>1. intrinsic 的 </b><b><code>immarg</code></b><b> 传入运行时值</b> | 例如 <code>__builtin_prefetch(p, x, 0)</code>，Clang 在语义检查时就报 <code>must be a constant integer</code>。即使前端没有拦住，只要生成的 intrinsic 调用还把 <code>%x</code> 传给 <code>immarg</code>，LLVM IR verifier 也会拒绝。 [<code>immarg</code>](https://llvm.org/docs/LangRef.html#parameter-attributes)[ 规则](https://llvm.org/docs/LangRef.html#parameter-attributes) · [Verifier 源码](https://llvm.org/doxygen/Verifier_8cpp_source.html#l04444) |
| <b>2. inline asm 的 </b><b><code>"i"</code></b><b> 传入运行时值</b> | 例如 <code>__asm__ volatile("# %0" : : "i"(x));</code>，Clang 可以把 <code>"i"</code> 和 SSA 值原样写进 IR。Verifier 不检查这个值能否满足 <code>"i"</code>；继续生成目标汇编或机器码时，如果操作数仍是运行时值，后端才会报 <code>invalid operand for inline asm constraint 'i'</code>。 [Verifier 源码](https://llvm.org/doxygen/Verifier_8cpp_source.html#l03241) · [后端检查](https://llvm.org/doxygen/SelectionDAGBuilder_8cpp_source.html#l10807) |

</details>


# 持续更新中……
