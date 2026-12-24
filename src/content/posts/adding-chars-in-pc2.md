---
title: "Modding and Adding Characters to Pressing Competition 2"
slug: "adding-chars-in-pc2"
publishedAt: "2021-01-28T10:02:00.000+08:00"
updatedAt: "2021-01-28T10:02:00.000+08:00"
languages:
  - "English"
tags:
  - "Gamedev"
notionId: "440000f0-b096-818e-9b6b-f75bc64debcd"
---

# Introduction

<i>Pressing Competition 2</i> or <i>Typing Competition 2</i> is a Godot game which allows you to choose characters and fight against each other.

It's open-sourced under MIT [here](https://github.com/XiaoGeNintendo/TypingCompetition2-Source)

You can find the showcase [here](https://xgn.itch.io/pressing-competition-2)

It's developed with Godot Mono 3.2.3

# Steps

## Preparation

What you need:

- Godot Mono 3.2.3 or later
- Source code from [Github](https://github.com/XiaoGeNintendo/TypingCompetition2-Source)

In the tutorial, you want to get ZJS from Hell Hole Studios into the game.

## 0. Note

<s>This tutorial is updated on </s><s><i>2021/1/30</i></s><s> and is aimed for version 1.5</s>

<s>This tutorial is updated again on </s><s><i>2021/3/6</i></s><s> to match 1.10</s>

This tutorial is updated agin on <i>2021/3/13</i> to match 1.11

## 1. Import

Download source code and import it as Godot project. You are done!

Due to some Godot bugs, please ignore all errors.

## 2. Adding a Character Group

Create a new folder under <code>res://script/characters/Groups</code> called <code>HHS</code> and add a new script extending <code>CharGroup</code>:

```py
extends CharGroup
class_name HHSGroup #Group Class Name

func _init().("Hell Hole Studios",[
	ZJS.new() # We will define ZJS later
	]):
	pass
```

Provide two parameters to <code>super._init()</code>:

- <code>name</code>:<i>String</i>, the name of the group
- <code>chars</code>:<i>Array</i>, the <code>CharacterBase</code>s in this group

Register your group at <code>res://script/characters/AvailableCharacters.gd</code>:

```py
extends Node
# Contains all available characters in groups
var chars=[
	MainGroup.new(),
	EoSDGroup.new(),
	PCBGroup.new(),
	INGroup.new(),
	PoFVGroup.new(),
	HHSGroup.new() #Add here
]
```

## 3. Adding a character

Create file <code>res://script/characters/Groups/HHS/ZJS.gd</code> extending <code>CharacterBase</code>:

Let's say ZJS's skill is to deal 1000 damage to himself

```py
extends CharacterBase

class_name ZJS

# Only after 1.10
func onSkillA(me,sub,enemy,enemySub,scene,isSub):
	scene.emit_signal("damage_given",me,1000)

# Before 1.10:
# func onSkill(me,enemy,scene):
# 	scene.emit_signal("damage_given",me,1000)

func _init():
	self.maxhp=450
	self.atk=1
	self.name="ZJS"
	self.skillCost=500
	self.image="res://pic/ZJS.png"
	self.heal=1
	self.version=1 # Only after 1.10
	self.desc="""
Skill: Crazy Dance
Dance crazily and hurt yourself by 1000 HP
"""
```

### 3.1 The init function

Define the following properties here:

- <code>maxhp</code>:<i>Int</i>(1-1000)
- <code>atk</code>:<i>Int</i>(1-5)
- <code>name</code>:<i>String</i>
- <code>skillCost</code>:<i>Int</i>(1-2000). Don't set it to 0 unless it's a passive skill.
- <code>image</code>:<i>String</i> Image path
- <code>heal</code>:<i>Int</i>(1-5)
- <code>desc</code>:<i>String</i> Description
- <code>skillType</code>:<i>Int</i>(0-1). Optional. Set this to 1 to set the skill to be a <i>passive</i> type.
- <code>version</code>:<i>Int</i>(0-1). Optional. Set this to 1 for a more advanced skill overwrite. <b>1 is recommended for >=1.10 users</b>
- <code>nosub</code>:<i>Bool</i> Optional. Setting this to true will make the character unavailable for minions

### 3.2 The onSkillA function

<code>onSkillA</code> function comes with 6 parameters. It's called when player uses a skill. It's also called every frame if it's a passive skill. This method won't be called unless <code>version</code> is set to 1.

- <code>me</code>: <i>Character</i> the skill user side's <b>master</b>
- <code>sub</code>: <i>Character</i> the skill user side's <b>minion</b>
- <code>enemy</code>: <i>Character</i> the skill enemy side's <b>master</b>
- <code>enemySub</code>: <i>Character</i> the skill enemy side's <b>minion</b>
- <code>scene</code>: <i>GameSubview</i> current scene
- <code>isSub</code>: <i>Bool</i> whether the skill was called by a minion

### 3.3 The onSkill function

<code>onSkill</code> is an easier version of <code>onSkillA</code>. This method won't be called unless <code>version</code> is set to 0(default).

- <code>me</code>:<i>Character</i> the skill user
- <code>enemy</code>:<i>Character</i> skill user's enemy
- <code>scene</code>:<i>GameSubview</i> current GameSubview scene

### 3.4 Character Properties

Let's take a look at what's in the class <code>Character</code> so you know what you can do:

```py
# Character.gd
extends Object

class_name Character

var hp: int # Current HP.
var base: CharacterBase # It's character base. READ-ONLY
var skillGauge: int # Current Skill Gauge
var status: Array # Current Buffs
var maxhp: int # Current Max HP
var skillCost: int # Current Skill Cost
var atk: int # Current Attack
var heal: int # Current Heal
var role: int #Role: 0 = player 1, 1 = player 2. MODIFY IT MAY CAUSE UNEXPECTED BEHAVIOUR
var vars: Dictionary = {} #Custom Variables you can store
var ai: int #AI Level 0=player control
```

CharacterBase uses Singleton design principle so:

<b><code>base</code></b><b> is read-only. Writing it will cause the next round to be corrupted. Write to corresponding variables instead</b>

<b>Do not use </b><b><code>self</code></b><b> or internal variables in onSkill. Writing it will cause the next round to be corrupted. Write to </b><b><code>me</code></b><b> or </b><b><code>me.vars</code></b><b> instead</b>

<b>Use </b><b><code>scene.emit_signal("damage_given",...,...)</code></b><b> to deal damage or the HP will not be displayed correctly</b>

<b>Some common scenario</b>

- Increase attack by 1: <code>me.atk+=1</code>
- Double skill cost: <code>enemy.skillCost*=2</code>
- Adding Status: <code>enemy.status.append(GDBuff.new("test",600,1,2))</code>
- Deal 60 damage: <code>scene.emit_signal("damage_given",enemy,60)</code>
- Heal 60 HP: <code>scene.emit_signal("damage_given",me,-60)</code>
- Writing to user variable: <code>me.vars["123"]+=1</code>
- Writing to scene objects: [Lorelei:6](https://github.com/XiaoGeNintendo/TypingCompetition2-Source/blob/b7aa7f0dde4513ed40ebb597e6b4e7c3705ab00a/script/characters/Groups/IN/Lorelei.gd#L6)
- Initalizing a variable fast: [Koishi:6](https://github.com/XiaoGeNintendo/TypingCompetition2-Source/blob/b7aa7f0dde4513ed40ebb597e6b4e7c3705ab00a/script/characters/Groups/SA/Koishi.gd#L6)
- Checking minion: [Satono:6](https://github.com/XiaoGeNintendo/TypingCompetition2-Source/blob/b8d72f5b76a08d30c7f5f298dcf667144d3da453/script/characters/Groups/HSiFS/Satono.gd#L6)
- Calling others' skill: [Rin:8](https://github.com/XiaoGeNintendo/TypingCompetition2-Source/blob/b8d72f5b76a08d30c7f5f298dcf667144d3da453/script/characters/Groups/EoSD/Rin.gd#L8)

### 3.5 Key controls(>=1.5)

- Use <code>Character.checkAction("attack/defense/skill/gauge")</code> to check if a character is attacking/healing/gauge-filling/using skill at the same frame this is called.
- <code>Character.key</code> holds the bitmask for the actions at this frame
- Use <code>Character.checkA1("attack/defense/skill/gauge")</code> to check if a key is <b>just</b> pressed
- Use <code>Character.checkA2("attack/defense/skill/gauge")</code> to check if a key is pressed/hold
- Use <code>Character.checkB1("attack/defense/skill/gauge",default)</code> to check if a key is <b>just</b> pressed or return default if it's AI
- Use <code>Character.checkB2("attack/defense/skill/gauge",default)</code> to check if a key is pressed/hold or return default if it's AI

### 3.6 Adding pictures

The last step is to put your picture in the path you set to. Make sure it's facing right. It's recommended to put it under <code>res://pic</code>

## 4. Status

Use status to create lengthy events!

### 4.1 Built-in Status

System comes with built-in status:

- <code>GDBuff.new(name,duration,damage,interval)</code> will inflict a status called <code>name</code> and is <code>duration</code> frames long. It will cause <code>damage</code> damage every <code>interval</code> frames
- <code>GSBuff.new(name,duration,damage,interval)</code> will inflict a status called <code>name</code> and is <code>duration</code> frames long. It will lose <code>damage</code> skill gauge every <code>interval</code> frames
- <code>GDRBuff.new(name,duration,da,db,interval)</code> will inflict a status called <code>name</code> and is <code>duration</code> frames long. It will cause <code>da</code> to <code>db</code> damage randomly every <code>interval</code> frames

### 4.2 Custom Status

Custom Status should extends <code>Status</code>:

```py
extends Status

class_name TimestopBuff #Class name

func onCast(me, scene): #Required. Called every frame. me is a Character and scene is a GameSubview
	me.skillGauge=0
	
func _init():
	self.name="Timestop" #Required
	self.time=300 #Required. In frames
```

This is another example:

```py
extends Status

class_name YuyukoBuff


func onCast(me, scene):
	if me.hp<=me.maxhp*0.2:
		scene.emit_signal("damage_given",me,-me.maxhp)
		self.time=0
func _init():
	self.name="Barrier"
	self.time=600
```

Note that using self and internal variables are okay:

```py
extends Status

class_name GDBuff

var val=0
var interval=0
var damage=0

func onCast(me, scene):
	val+=1
	if val%interval==0:
		scene.emit_signal("damage_given",me,damage)
func _init(name,time,damage,interval):
	self.name=name
	self.time=time
	self.interval=interval
	self.damage=damage
```

## 5. Global & Config

<code>scene.Global</code> contains the Global variables, use them if you need:

```py
# Global.gd
extends Node
var p1: Character=Character.new(Reimu.new()) #Player 1
var p2: Character=Character.new(Reimu.new()) #Minion 1
var s1: Character=Character.new(Reimu.new()) #Player 2
var s2: Character=Character.new(Reimu.new()) #Minion 2

var incMana = 2 #gauge increase speed (per frame)
var decMana = 1 #gauge decrease speed (per frame)
var death = 0 #Sudden Death damage

# Config Element
var phaseLength = 60 # Phase Length in seconds
var musicVol = 0 # Music Volume in dB. Read https://docs.godotengine.org/en/stable/tutorials/audio/audio_buses.html#decibel-scale
var HPMul = 1 # HP Multiplier.

```

## 6. Minions (>=1.10)

<b>Minions</b> are a new concept and game mechanics in 1.10. The minion is stored in <code>Global.s1</code> and <code>Global.s2</code> as a character. It's basically a character with their HP,heal,atk unused, so don't deal damage or cast status on them. You can set <code>nosub</code> to true to prevent a character being selected as minion.

The minion gauge is stored in minion's <code>skillGauge</code> variable and the threshold is in <code>skillCost</code>.

When master attacks, gauge will increase by 10. When master gets hurt, gauge will increase by <code>damage</code>.

## 7. Refer to source code for 100+ examples!

## 8. Build and release!

# Appendix

You should release your own version of PC2 with credits and link to the original version. You can also have your characters included in the main version with a pull request.

So, with that being said, enjoy modding and creating!
