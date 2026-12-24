---
title: "魔法Kotlin"
slug: "magic-kotlin"
publishedAt: "2026-05-05T05:49:00.000Z"
updatedAt: "2026-12-24T12:30:00.000Z"
languages:
  - "中文"
tags:
  - "Kotlin"
  - "PL"
notionId: "357000f0-b096-8067-9e2c-eb7640b7c8c2"
---

魔术时间

这是一个什么机关都没有的类哦：

```kotlin
class EmptyClass
```

这是一个绝对普通的变量哦：

```kotlin
val nihao:/*不重要的类型啦*/ = /*隐藏*/
```

嘛，这肯定也是一个绝对普通的只读属性吧：

```kotlin
val /*隐藏*/.shijie:/*不重要的类型啦*/
	get() = /*隐藏*/
```

接下来是见证奇迹的时刻：

```kotlin
val zjs=EmptyClass()
zjs.nihao() //欸？EmptyClass不是空的嘛
zjs.(nihao.shijie)(1) //对吗？
zjs.nihao.shijie(1) //欸，不通过编译   ：（
```
全代码：

```kotlin
class EmptyClass
val nihao:??? = ???
val ???.shijie:???
    get() = ???

fun main(){
    val zjs=EmptyClass()
		zjs.nihao() //欸？EmptyClass不是空的嘛
    zjs.(nihao.shijie)(1) //对吗？
    // zjs.nihao.shijie(1) 欸，不通过编译   ：（
}
```
