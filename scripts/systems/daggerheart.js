/**
 * Daggerheart (Foundryborne system, id "daggerheart").
 * Data paths from the system source: system.resources.{hitPoints,stress,hope,armor} ({value,max}),
 * system.damageThresholds.{major,severe}, system.evasion (characters), system.difficulty (adversaries).
 * Hit Points and Stress count MARKED slots (value = marked, defeated when value reaches max).
 * Fear is a world setting, not stored on any actor.
 */
import { num, statusNames, describe } from "../shared.js";

const slot = r => (r && num(r.max) ? { v: num(r.value) ?? 0, m: num(r.max) } : null);

function core(a) {
  const s = a?.system ?? {};
  const r = s.resources ?? {};
  const out = {
    statuses: statusNames(a),
    dh: {
      hp: slot(r.hitPoints), stress: slot(r.stress), hope: slot(r.hope), armor: slot(r.armor),
      thr: s.damageThresholds ? { major: num(s.damageThresholds.major), severe: num(s.damageThresholds.severe) } : null,
      evasion: num(s.evasion), difficulty: num(s.difficulty),
      level: num(s.levelData?.level?.current), tier: num(s.tier)
    }
  };
  return out;
}

export default {
  id: "daggerheart",
  combatant(c, a) {
    const out = core(a);
    // keep the D&D-shaped fields empty so a 5e widget can't misread them
    Object.assign(out, { hp: null, max: null, temp: 0, ac: null, conds: [], conc: false, exh: 0, ds: { s: 0, f: 0 } });
    if (a && a.type !== "character" && !a.hasPlayerOwner) {
      out.features = (a.items ?? []).filter(i => i.type === "feature" || i.type === "attack" || i.type === "weapon")
        .slice(0, 14).map(i => ({ id: i.id, n: i.name, d: describe(i, 600) }));
    }
    return out;
  },
  partyMember(a) { return { id: a.id, name: a.name, ...core(a) }; },
  world() {
    try {
      const id = CONFIG.DH?.id ?? "daggerheart";
      const key = CONFIG.DH?.SETTINGS?.gameSettings?.Resources?.Fear ?? "ResourcesFear";
      const v = Number(game.settings.get(id, key)) || 0;
      let m = 12;
      try {
        const hb = game.settings.get(id, CONFIG.DH?.SETTINGS?.gameSettings?.Homebrew ?? "Homebrew");
        if (Number(hb?.maxFear)) m = Number(hb.maxFear);
      } catch (e) { /* default max */ }
      return { fear: { v, m } };
    } catch (e) { return {}; }
  },
  init(ctx) {
    // Fear changes are world-setting updates, not actor updates
    Hooks.on("updateSetting", setting => { if (String(setting?.key ?? "").startsWith("daggerheart.")) ctx.queue(); });
  }
};
