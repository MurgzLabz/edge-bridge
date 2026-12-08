# Edge Bridge for Foundry VTT

Edge Bridge sends your live Foundry VTT combat to the **Table Tracker - GM Screen (5e 2024)** widget on a CORSAIR XENEON EDGE, so the whole fight sits on the screen under your monitor: turn order, HP, conditions, monster actions, rolls and more.

It's the free companion to Table Tracker, which is sold on the Elgato Marketplace. On its own, this module does nothing visible.

## What you need
- Foundry VTT **v13 or later**
- A CORSAIR XENEON EDGE running the **Table Tracker - GM Screen (5e 2024)** widget in iCUE (Windows)
- Foundry running on the **same PC** as iCUE

## Install

1. In Foundry, go to the **Setup** screen and open the **Add-on Modules** tab.
2. Click **Install Module**.
3. Paste this into **Manifest URL** at the bottom and click **Install**:
   ```
   https://github.com/MurgzLabz/edge-bridge/releases/latest/download/module.json
   ```
4. Launch your world, open **Game Settings → Manage Modules**, tick **Edge Bridge (Table Tracker)** and save.
5. In iCUE, open the Table Tracker - GM Screen (5e 2024) widget's settings and set **Source** to **Foundry VTT (Edge Bridge)**.

Start a combat in Foundry and the Edge picks it up within a couple of seconds.

## Updating
Foundry checks for new versions for you. On the **Setup** screen, open **Add-on Modules** and click **Update All**, or the update button next to Edge Bridge. Restart your world afterwards.

## Supported game systems

| System | What reaches the Edge |
|---|---|
| **D&D 5e** (2024 and 2014) | Turn order, HP, temp HP and max HP changes, AC changes, conditions with durations, concentration, exhaustion, death saves, speeds, legendary actions and resistances, lair, damage resistances and immunities, monster actions and spellcasting, party view, encounter XP, end-of-combat summary |
| **Daggerheart** (Foundryborne) | Turn order, Hit Points, Stress, Hope and Armor slots, damage thresholds, Evasion and Difficulty, conditions, adversary features, the GM's Fear |
| **Any other system** | Turn order, names, HP from the token's resource bar, conditions |

You need the matching Table Tracker widget for your game system.

## Settings
In **Game Settings → Configure Settings → Edge Bridge**:
- **Send combat to the Edge**: turn the module on or off for this world.
- **Include hidden combatants**: hidden tokens appear dimmed on the Edge. Turn this off if your players can see your Edge.

## Your party between fights (D&D 5e)
When no combat is running, the Edge shows your party. Edge Bridge looks for them in this order:
1. The dnd5e **Primary Party**: in the Actors tab, create a **Group** actor, drag your characters into it, then right-click it and choose **Set as Primary Party**.
2. Characters assigned to your players (**User Configuration → Character**).
3. Any character owned by a player.

## Privacy
Edge Bridge only writes a small file, `edge-bridge/combat.json`, into your Foundry user data folder, using Foundry's own file upload. The widget reads it from your PC. There are no accounts, no tracking, and nothing is sent anywhere else. Only the GM's browser writes the file.

## Troubleshooting

**The Edge says "Waiting for Foundry VTT".**
- Check the module is ticked in **Manage Modules** for this world, and that you're logged in as the GM.
- Press **F12** in Foundry and look in the **Console** tab for `murgz-edge-bridge | ready`.
- Check `edge-bridge/combat.json` exists in your user data folder. On Windows the default is `%localappdata%\FoundryVTT\Data\edge-bridge`.
- After updating the widget, remove it from the Edge and add it again. iCUE keeps old copies.

**Something changed in Foundry but not on the Edge.**
The Edge shows what Foundry reports. For example, rolling to escape a grapple doesn't remove the Grappled effect by itself; delete the effect from the creature's sheet and the Edge updates.

**Foundry runs on another computer, a NAS, Docker or The Forge.**
Not supported yet: Foundry needs to run on the same PC as iCUE.

## Support
Open an **Issue** on this page. Please include your Foundry version, game system and version, and a screenshot of the Edge.

## For developers
Each game system has an adapter in `scripts/systems/`. To add a new one, copy `generic.js`, fill in `combatant()`, `partyMember()` and `world()`, and list it in `scripts/systems/index.js`. Anything without an adapter falls back to the generic one.

Releases are built by `.github/workflows/release.yml`: publish a GitHub Release tagged like `v1.0.0`, and it stamps the version into `module.json`, zips the module and attaches both files.

## How it's made
Designed, tested and maintained by me, a GM, at my own table. Built with AI coding assistance.

## License
MIT. See [LICENSE](LICENSE).
