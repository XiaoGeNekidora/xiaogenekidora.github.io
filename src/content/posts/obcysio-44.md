---
title: "Orange Boy Can You Solve It Out? Ep.44"
slug: "obcysio-44"
publishedAt: "2021-03-14T16:14:00.000+08:00"
updatedAt: "2021-03-14T16:14:00.000+08:00"
languages:
  - "English"
tags:
  - "OBCYSIO"
notionId: "440000f0-b096-81d7-a35b-f2f0cad2675d"
---

String 思考题!!

# Boggle Constructor

Ninetail is a clever fox girl. She loves to play [Boggle](https://en.wikipedia.org/wiki/Boggle)!

the rules are simple:


<blockquote class="notion-quote">

Each player searches for words that can be constructed from the letters of sequentially adjacent cubes, where "adjacent" cubes are those horizontally, vertically, and diagonally neighboring. Words must be at least three letters long, may include singular and plural (or other derived forms) separately, but may not use the same letter cube more than once per word.

(wikipedia)

</blockquote>


Today she has many words and she wants to put all of them in a 4\*4 Boggle board. Each cell should contain only 1 character.

Show a possible construction or say it's impossible.

# Example

words=\{eat,ate,tea,tae,note,work,eater,workers,rest,sons\}

Output

```javascript
EANS
WTOT
OERS
RKET
```

the answer is not unique

words=\{internationalization\}

Output

```javascript
Impossible
```

# Constraints

Subtask1(10%), $\sum|words_i|\leq 16$

Subtask2(90%), $\sum|words_i|\leq 10^4$

Each word contains at least 3 characters
