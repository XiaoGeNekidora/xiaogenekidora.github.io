---
title: "Introducing a gender-safe and tense-safe programming language"
slug: "2024-april-fool"
publishedAt: "2024-04-01T15:10:00.000+08:00"
updatedAt: "2024-04-01T15:10:00.000+08:00"
languages:
  - "English"
tags:
  - "PL"
  - "For the fun!"
notionId: "440000f0-b096-8127-bfd0-e2d0bac63e68"
---

<b>Note: This is a April Fools' Joke</b>

# Introduction

Nowadays, as most programming languages are built on top of English grammar and syntax, it is sometimes difficult for Latin, Spanish or French speakers to get used to the syntax in programming. Inspried by the <code>type-safe</code> every modern language is persuing, here in HHS, we introduce another two new concepts for the ease for internationalization of a programming language: <i>gender-safe</i> and <i>tense-safe</i> for our new programming language <b>Espaj</b>!! Please read below for the cool features for Espaj:

# Basic Syntax

As the name suggests, Espaj is similar to Java. It has a OOP structure and statements like <code>if</code> <code>for</code> idential to Java(or C++)'s. However, it introduces concepts like gender and tense to functions and classes.

# Genders

## Basic Concept

Each class now must be explicitly specified as <b>masculine</b> or <b>feminine</b>. When calling the functions, you must use corresponding masculine or feminine variants. Usually the rule is: <code>-a</code> for feminine variants and <code>-e</code> for masculine variants. Note: to fully distinguish variants, operators are not supported. You must use words to replace them.

Here are some genders for the basic types:

- <code>byte</code>: masculine
- <code>short</code>: feminine
- <code>int</code>: masculine
- <code>long</code>: feminine
- <code>short</code>: feminine
- <code>double</code>: masculine
- <code>char</code>: feminine
- <code>String</code>: masculine
- <code>boolean</code>: feminine
- <code>Object</code>: masculine<br />...

For example the following code in Java: <code>if(number%2==0)</code> can be written into Espaj as:

<code>if(number mode 2 equale 0)</code> if number is int or<br /><code>if(number moda 2 equala 0)</code> if number is long.

If you used the incorrect variants, you will be met with a <i>Runtime Error</i>. So be careful!

## First-person Usage

When using <code>this</code> as the object, you need to use first-person variants of the functions. Usually this is to add <code>-o</code> for m and <code>-oa</code> for f.

For example: <code>this.equals(another)</code> can be written as <code>this.equalo(another)</code> for m or <code>this.equaloa(another)</code> for f.

## Defining new classes

Now you need to specify the gender when creating a class:

```java
@Masculine //it is male!
public class Perro extends Animal{
	//sth...
}
```

Interfaces don't have genders. :)

## Defining new methods

Now when you define a function, the compiler will automatically create variants for you!

```java
@Masculine //it is male!
public class Perro extends Animal{
	//Will automatically create barko barka barke barkoa etc... But you cannot directly call "bark"!
	public void bark(){
		//do sth...
	}
}

//other code
Perro p is new Perro(); //new - newa. is - es.
p.barke(); //OK
p.barka(); //RE
p.barko(); //RE. barko can only be used on "this"
```

You can also specify special cases that do not apply the rule or opt-out several use cases:

```java
@Masculine //it is male!
public class Perro extends Animal{
	@FMP("meBark") //short for First-person masculine present tense
	@FFP("feBark")
	@TFP("fBark") //third-person feminine present tense
	public void bark(){
		//do sth...
	}
	
	@NoVariants
	public void say(){ //can call say directly! Return to plain old Java.
		
	}
}

//other code
this.meBark(); //OK
this.barko(); //RE
p.barke(); //RE. Without @ThirdM means this function cannot be called as third-person masculine.
```

So easy!!!

## Static functions

Static methods are treated as <b>feminine</b>.

## Gender Polymorphism

Gender polymorphism can be a bit tricky as functions should be used according to <b>real type</b>.

For example:

```java
@Feminine
public class Animal{
	public void nam(){}
}
@Masculine
public class Dog extends Animal{
	@Override
	public void nam(){}
}

Animal a es newa Animal();
a.name(); //RE
a.nama(); //OK
a es new Dog(); //gender change :O
a.name(); //OK
a.nama(); //RE
```

But we can use the new operator <code>isMasculine</code> to check the gender of an object: <code>if(a isMasculine)</code> or <code>if(nota a isMasculine)</code>.

## Genders for arrays and generics

Genders for arrays, lists, etc are just their underlying type.

When using generic, you can specify the gender-determining type using the <code>gender</code> keyword and <code>@VariableGender</code> annotation:

```java
@VariableGender
public class Pair<gender T1,T2> { //the gender of pair is the same as T1's gender
}
```

## Genders for anonymous classes

It inherits its super class.

# Tense

## Basic Concepts

Calling methods should use their corresponding tense: present tense or future tense(lambda tense). This helps developers to distinguish different context.

## Present tense

Present tense is used in normal functions.

## Future tense

Future tense must be used when in a lambda. Usually it's adding prefix <code>fi-</code> to the method name. For example:

```java
@FunctionalInterface
@Masculine
interface Concatenate {
  String combin(String str1, String str2);
}

@Masculine
public class LambdaExample {
  public static void main(String[] args) {
    Concatenate concat is (str1, str2) -> str1 fipluse " " fipluse str2;
    
    String fullName is concat.combine("John", "Doe");
    System.out.printlne("Full Name: " pluse fullName);
  }
}
```

You can add annotations like <code>@FFF</code>(first-person feminine future tense) to functions to add custom variants.

# Other Forms

## Polite Forms

In Japanese, we must be polite to our superiors. In Espaj, this is the same. When calling <code>super</code> functions you must add <code>-shimasu</code>(super is m) or <code>-imasu</code>(super is f) after the base method name. When reading/writing <code>super</code> attributes, you must add <code>go-</code> before the variable name.

For example: <code>super.barkshimasu()</code>/ <code>super.barkimasu()</code>(for method bark) or <code>super.goname</code>(for attribute name).

You can customize it with <code>@PoliteFormM</code> and <code>@PoliteFormF</code>

# Downloads and Installation

Now you have read about all features! So where can you get hands on this cool language? The language will be available for download on 2024.4.99!!

Thank you for reading!
