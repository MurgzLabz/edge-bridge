/**
 * Fallback for any game system without its own adapter.
 * Sends what every Foundry game has: turn order, token bars (usually HP) and conditions.
 */
import { tokenBars, statusNames } from "../shared.js";

export default {
  id: "generic",
  combatant(c, a) {
    const bars = tokenBars(c.token);
    const hpBar = bars.find(b => b.max) ?? null;
    return {
      hp: hpBar ? hpBar.value : null,
      max: hpBar ? hpBar.max : null,
      temp: 0, ac: null, conds: [], conc: false, exh: 0, ds: { s: 0, f: 0 },
      bars, statuses: statusNames(a)
    };
  },
  partyMember(a) {
    return { id: a.id, name: a.name, statuses: statusNames(a), conds: [], hp: null, max: null, temp: 0 };
  },
  world() { return {}; },
  init() {}
};
