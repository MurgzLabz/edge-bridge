# Changelog

## 1.0.0
- First public release, alongside the Table Tracker - GM Screen (5e 2024) widget on the Elgato Marketplace.

## 0.6.6
- Party members (dnd5e) now include species, background, classes with levels and subclasses, ability scores and saves, proficient skills, proficiency bonus, initiative, speed, senses, spellcasting DC and attack, and damage/condition traits for the Table Tracker character pop-up.

## 0.6.5
- Party view uses the dnd5e **Primary Party** group first (Actors tab, create a Group, add your characters, then right-click it and choose "Set as Primary Party"), then players' assigned characters, then player-owned characters.

## 0.6.4
- End-of-combat summary tracks what actually happened from HP changes: damage dealt and taken, healing done and received, who went down, deaths and killing blows.

## 0.6.3
- Sends token art (or actor art) for each combatant and party member so the widget can show portraits.

## 0.6.2
- Sends the scene name (the combat's scene, else the one the GM is viewing).

## 0.6.1
- D&D 5e lairs follow each monster's rules version: 2014 monsters keep lair actions on initiative 20; 2024 monsters report whether they are inside their lair (Foundry already adds +1 legendary action and resistance and uses XP for CR + 1).

## 0.6.0
- Works with any game system: a shared core plus an adapter per system.
- **D&D 5e** (2024 and 2014): everything from 0.5.x.
- **Daggerheart** (Foundryborne): Hit Points, Stress, Hope and Armor slots, damage thresholds, Evasion / Difficulty, conditions, adversary features and the GM's Fear.
- **Any other system**: turn order, names, HP from the token's resource bar, and conditions.
- Payload version 2 (adds `adapter`, `systemVersion`, `statuses`, `bars`; Daggerheart data under `dh`, Fear under `fear`).
- No longer limited to the dnd5e system in the manifest.

## 0.5.0
- Party view data between fights, encounter XP and levels, end-of-combat summary (damage rolled, kills, natural 20s and 1s).

## 0.4.x
- Monster actions with descriptions, to-hit, save DC, damage and recharge; spellcasting lists; critical damage rolls; speed fixes.

## 0.1.0 – 0.3.x
- First releases: live combat mirror, conditions with durations, concentration, legendary actions and resistances, reactions, damage traits, speeds, rolls feed.
