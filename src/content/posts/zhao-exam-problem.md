---
title: "2024春南京大学信计强基信息与计算科学实践考试题目速报(Prof. Jianhua Zhao)"
slug: "zhao-exam-problem"
publishedAt: "2024-06-18T19:49:00.000+08:00"
updatedAt: "2024-06-18T19:49:00.000+08:00"
languages:
  - "中文"
tags:
  - "Lecture"
notionId: "440000f0-b096-8187-a106-ddf4ef616a6f"
---

120分钟满分100，闭卷。手写代码C++。

# P1

(10pts) public protected private成员对（类内部、子类、外部、友元）的可见性？

# P2

(15pts)

有形如这样的单链表：

```c++
struct Node{int data; Node* link;}
```

满足data在链表上严格递增。

给出两个链表头<code>first</code>和<code>second</code>，判断这两个链表有没有相同的尾部。（即存不存在一个节点又是first的某个后继又是second的某个后继）

要求：额外空间常数级，每个链表上的每个节点访问不超过1次。

# P3

## (1)

(10pts)<br />用泛型和数组实现栈：<code>class Stack</code>，其数据类型为<code>TYPE</code>,数组最大大小为<code>N</code>。要求实现<code>push</code>, <code>pop</code>, <code>isEmpty</code>和构造函数。

## （2）

(5pts)<br />用两个上述Stack实现int类型的Queue，要求实现<code>push</code>和<code>dequeue</code>。

# P4

(15pts)<br />用数学归纳法证明该程序一定终止并且能将A数组的$[L,R)$区间从小到大排序。

```c++
void Sort(int A[], int L, int R){
	if(L+1>=R){
		return;
	}
	if(L+2==R){
		if(a[L]>a[L+1]){
			swap(a[L],a[L+1]);
		}
		return;
	}
	int mid1=L+(R-L)/3;
	int mid2=R-(R-L)/3;
	Sort(A,mid1,R);
	Sort(A,L,mid2);
	Sort(A,mid1,R);
}
```

# P5

(10pts)<br />给出整数数组$A$和大小$N$.求$A$的最大连续区间和。

要求：额外空间常数，A中每个元素访问不超过1次。

# P6

(15pts)<br />给定字符串S，判断S是identifier（字母+字母/数字），int（数字），float（数字+点+数字）还是error（其他情况）。S末尾可能有空格。返回值要求是<code>enum TokenType{INT,FLOAT,IDENTIFIER,ERROR}</code>

# P7

有虚基类<code>Figure</code>和虚函数：

- <code>draw()</code> :不要求实现
- <code>Rectangle getRect()</code>：Rectangle是一个结构，有top,bottom,left,right四个参数。getRect应该返回包括该图形的最小矩形。
- <code>Move(int x,int y)</code>： 向左移动x，下移动y。

\*没错，原题就是命名方式大小写不一致的

另有复合图形是多个图形的组合，在移动时所有的子图形都会移动。

## (1)

(15pts)

请设计：

- Circle和Rectangle类
- 复合图形类

## (2)

(5pts)

假设有<code>bool isValid</code> <code>Rectangle rect</code> <code>Figure* parent</code>三个新成员变量，其中rect只有在isValid为真时有意义。重写<code>Move()</code>和<code>getRect()</code>以实现<code>getRect()</code>的高效求解方法，使得如果该图形和其子图形没有移动过，<code>getRect()</code>是$O(1)$的。
