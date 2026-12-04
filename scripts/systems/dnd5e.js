/**
 * D&D 5e (dnd5e system): 2024 and 2014 rules.
 * Everything the Table Tracker - GM Screen (5e 2024) widget shows: HP/temp/max changes, AC changes, conditions with
 * durations, concentration, exhaustion, death saves, legendary actions/resistances, lair, damage
 * traits, speeds, monster actions with recharge, spellcasting, levels and XP.
 */
import { describe, remainingRounds, effectDelta, combatantKey, actorKey } from "../shared.js";

// dnd5e status ids -> Table Tracker condition names
const CONDITION_MAP = {
  blinded: "Blinded", charmed: "Charmed", deafened: "Deafened", frightened: "Frightened",
  grappled: "Grappled", incapacitated: "Incapacitated", invisible: "Invisible", paralyzed: "Paralyzed",
  petrified: "Petrified", poisoned: "Poisoned", prone: "Prone", restrained: "Restrained",
  stunned: "Stunned", unconscious: "Unconscious"
};

function traitList(t) {
  if (!t) return [];
  const labels = [...(t.value ?? [])].map(k => {
    const cfg = CONFIG.DND5E?.damageTypes?.[k] ?? CONFIG.DND5E?.damageResistanceTypes?.[k];
    const label = typeof cfg === "string" ? cfg : cfg?.label;
    return label ? game.i18n.localize(label) : k;
  });
  if (t.custom) labels.push(...String(t.custom).split(";").map(x => x.trim()).filter(Boolean));
  return labels;
}

function combatant(c, a, ctx) {
  const attr = a?.system?.attributes ?? {};
  const hp = attr.hp ?? {};
  const statuses = a?.statuses ? [...a.statuses] : [];
  return {
    hp: Number.isFinite(hp.value) ? hp.value : null,
    max: Number.isFinite(hp.max) ? hp.max : null,
    temp: Number(hp.temp) || 0,
    ac: Number.isFinite(attr.ac?.value) ? attr.ac.value : null,
    conds: statuses.map(s => CONDITION_MAP[s]).filter(Boolean),
    conc: statuses.includes("concentrating"),
    exh: Number(attr.exhaustion) || 0,
    ds: { s: Number(attr.death?.success) || 0, f: Number(attr.death?.failure) || 0 },
    ...extras(c, a, statuses, ctx),
    level: a?.type === "character" ? (Number(a.system?.details?.level) || null) : null,
    xp: a?.type !== "character" ? (Number(a?.system?.details?.xp?.value) || 0) : 0
  };
}

function extras(c, a, statuses, ctx) {
  const out = {};
  const effectsAll = a?.appliedEffects ?? [...(a?.effects ?? [])];
  const acD = effectDelta(effectsAll, ["system.attributes.ac.bonus", "system.attributes.ac.value"]);
  if (acD) out.acDelta = acD;
  const hpAttr = a?.system?.attributes?.hp ?? {};
  const maxD = (Number(hpAttr.tempmax) || 0) +
    effectDelta(effectsAll, ["system.attributes.hp.max", "system.attributes.hp.bonuses.overall"]);
  if (maxD) out.maxDelta = maxD;
  const res = a?.system?.resources ?? {};
  if (res.legact?.max) out.la = { v: Number(res.legact.value) || 0, m: Number(res.legact.max) };
  if (res.legres?.max) out.lr = { v: Number(res.legres.value) || 0, m: Number(res.legres.max) };
  // Lairs follow the monster's rules version (dnd5e keeps it in system.source.rules, else the world setting).
  // 2014: lair actions on initiative 20 (loses ties). 2024: no lair actions; inside its lair it gets
  // +1 legendary action and resistance use (dnd5e adds these to the maximums itself) and XP as CR + 1.
  if (res.lair?.value) {
    let rules = a?.system?.source?.rules;
    if (!rules) { try { rules = game.settings.get("dnd5e", "rulesVersion") === "modern" ? "2024" : "2014"; } catch (e) { rules = "2024"; } }
    if (rules === "2024") out.lair24 = res.lair.inside ? "inside" : "outside";
    else out.lair = Number(res.lair.initiative) || 20;
  }
  const tr = a?.system?.traits ?? {};
  const traits = { res: traitList(tr.dr), imm: traitList(tr.di), vul: traitList(tr.dv) };
  if (traits.res.length || traits.imm.length || traits.vul.length) out.traits = traits;

  // Condition and concentration durations from active effects
  const dur = {};
  const effects = a?.appliedEffects ?? [...(a?.effects ?? [])];
  for (const e of effects) {
    const left = remainingRounds(e);
    if (left === null) continue;
    for (const st of e.statuses ?? []) {
      if (CONDITION_MAP[st]) dur[CONDITION_MAP[st]] = left;
      if (st === "concentrating") out.concLeft = left;
    }
  }
  if (Object.keys(dur).length) out.dur = dur;

  if (statuses.includes("concentrating")) {
    const item = a?.concentration?.items ? [...a.concentration.items][0] : null;
    let name = item?.name;
    if (!name) {
      const eff = effects.find(e => e.statuses?.has?.("concentrating"));
      name = eff?.name?.replace(/^Concentrating:?\s*/i, "");
      if (name && /^concentrat/i.test(name)) name = "";
    }
    if (name) out.concName = name;
  }
  if (ctx.reacted.has(combatantKey(c))) out.react = true;

  // Speeds: derived (after Foundry's effects) and the actor's own base values
  const mv = a?.system?.attributes?.movement;
  if (mv) {
    const src = a?._source?.system?.attributes?.movement;
    // keep a mode at 0 if the creature normally has it (e.g. Grappled sets Speed to 0)
    const pick = (m, keep) => {
      const o = {};
      for (const k of ["walk", "fly", "swim", "burrow", "climb"]) {
        const v = Number(m?.[k]);
        if (Number.isFinite(v) && (v > 0 || (keep && Number(keep[k]) > 0))) o[k] = v;
      }
      if (m?.hover) o.hover = true;
      return o;
    };
    const base = src ? pick(src) : null;
    out.speed = pick(mv, src);
    out.speed.units = mv.units || "ft";
    if (base && JSON.stringify(base) !== JSON.stringify(pick(mv, src))) out.speedBase = base;
  }

  // Monster actions (not PCs - their sheets are too long for the Edge)
  if (a && a.type !== "character" && !a.hasPlayerOwner) {
    out.actions = actionList(a);
    const sc = spellInfo(a);
    if (sc) out.spells = sc;
  }
  return out;
}

const ACT_TYPES = { action: "action", bonus: "bonus", reaction: "reaction", legendary: "legendary", lair: "lair" };
function activityFacts(item) {
  const acts = item.system?.activities ? [...item.system.activities] : [];
  const out = {};
  for (const act of acts) {
    if (act.type === "attack" && out.hit === undefined) {
      const th = act.labels?.toHit;
      if (th) out.hit = String(th);
    }
    if (act.type === "save" && !out.dc) {
      const dc = act.save?.dc?.value ?? null;
      const ab = act.save?.ability ? [...act.save.ability] : [];
      if (dc) out.dc = { v: dc, ab: ab.map(x => String(x).toUpperCase()) };
    }
    const dmg = act.labels?.damage ?? act.labels?.damages;
    if (Array.isArray(dmg) && dmg.length && !out.dmg) {
      out.dmg = dmg.map(d => d.label ?? [d.formula, d.damageType].filter(Boolean).join(" ")).filter(Boolean).slice(0, 4);
    }
  }
  return out;
}

// ---------- spellcasting ----------
function spellInfo(a) {
  const spells = (a.items ?? []).filter(i => i.type === "spell");
  if (!spells.length) return null;
  const attr = a.system?.attributes ?? {};
  const info = {
    ab: attr.spellcasting ? String(attr.spellcasting).toUpperCase() : null,
    dc: Number(attr.spell?.dc) || Number(attr.spelldc) || null,
    slots: [], groups: []
  };
  for (let n = 1; n <= 9; n++) {
    const sl = a.system?.spells?.["spell" + n];
    if (sl?.max) info.slots.push({ l: n, v: Number(sl.value) || 0, m: Number(sl.max) });
  }
  const pact = a.system?.spells?.pact;
  if (pact?.max) info.slots.push({ l: "P" + (pact.level ?? ""), v: Number(pact.value) || 0, m: Number(pact.max) });

  const groups = new Map();
  const add = (label, order, sp) => { if (!groups.has(label)) groups.set(label, { label, order, spells: [] }); groups.get(label).spells.push(sp); };
  for (const sp of spells.slice(0, 40)) {
    const sys = sp.system ?? {};
    const lvl = Number(sys.level) || 0;
    const method = sys.method ?? sys.preparation?.mode ?? "";   // dnd5e 5 uses system.method
    const usesMax = Number(sys.uses?.max) || 0;
    const entry = { id: sp.id, n: sp.name, l: lvl, d: describe(sp, 500) };
    if (usesMax) entry.u = { v: Number(sys.uses.value) || 0, m: usesMax };
    if (method === "atwill") add("At will", 0, entry);
    else if (usesMax && (method === "innate" || method === "" || method === "spell" || method === "prepared")) add(usesMax + "/day each", 10 - Math.min(usesMax, 9), entry);
    else if (lvl === 0) add("Cantrips", 20, entry);
    else add("Level " + lvl, 20 + lvl, entry);
  }
  info.groups = [...groups.values()].sort((x, y) => x.order - y.order).map(g => ({ label: g.label, spells: g.spells.sort((p, q) => p.l - q.l || p.n.localeCompare(q.n)) }));
  return info;
}

function actionList(a) {
  const list = [];
  for (const item of a.items ?? []) {
    if (!["weapon", "feat", "consumable"].includes(item.type)) continue;
    const act = item.system?.activities?.contents?.[0] ?? (item.system?.activities ? [...item.system.activities][0] : null);
    const type = act?.activation?.type ?? item.system?.activation?.type;
    if (!ACT_TYPES[type]) continue;
    const entry = { id: item.id, n: item.name, t: ACT_TYPES[type], d: describe(item), ...activityFacts(item) };
    if (/spellcasting/i.test(item.name)) entry.sc = true;
    // Recharge: dnd5e 4+ uses uses.recovery [{period:"recharge", formula:"5"}]; older uses system.recharge
    const rec = (item.system?.uses?.recovery ?? []).find?.(r => r.period === "recharge");
    if (rec) entry.rc = { from: Number(rec.formula) || 6, ready: (Number(item.system.uses.value) || 0) > 0 };
    else if (item.system?.recharge?.value) entry.rc = { from: Number(item.system.recharge.value), ready: !!item.system.recharge.charged };
    list.push(entry);
    if (list.length >= 14) break;
  }
  return list;
}

// Character sheet basics for the party pop-up on the Edge
const ABILS = ["str", "dex", "con", "int", "wis", "cha"];
function loc(cfg) { const l = typeof cfg === "string" ? cfg : cfg?.label; return l ? game.i18n.localize(l) : ""; }
function sheetBits(a) {
  const sys = a.system ?? {}, attr = sys.attributes ?? {}, out = {};
  const race = sys.details?.race;
  out.species = (race && typeof race === "object" ? race.name : null) ?? a.items?.find(i => i.type === "race")?.name ?? (typeof race === "string" ? race : null);
  const bg = sys.details?.background;
  out.background = (bg && typeof bg === "object" ? bg.name : null) ?? a.items?.find(i => i.type === "background")?.name ?? null;
  out.classes = Object.values(a.classes ?? {}).map(c => ({ n: c.name, l: Number(c.system?.levels) || 0, s: c.subclass?.name ?? null }))
    .sort((x, y) => y.l - x.l);
  out.abil = ABILS.map(k => { const ab = sys.abilities?.[k] ?? {}; return { k, s: Number(ab.value) || 0, m: Number(ab.mod) || 0, sv: Number(ab.save?.value ?? ab.save) || 0, p: Number(ab.proficient) >= 1 }; });
  out.prof = Number(attr.prof) || null;
  out.init = Number.isFinite(Number(attr.init?.total)) ? Number(attr.init.total) : null;
  out.skills = Object.entries(sys.skills ?? {}).filter(([, v]) => Number(v.value ?? v.proficient) >= 1)
    .map(([k, v]) => ({ n: loc(CONFIG.DND5E?.skills?.[k]) || k, t: Number(v.total) || 0, e: Number(v.value ?? v.proficient) >= 2 }));
  const mv = attr.movement ?? {}, sp = {};
  for (const k of ["walk", "fly", "swim", "climb", "burrow"]) { const v = Number(mv[k]); if (v > 0) sp[k] = v; }
  if (mv.hover) sp.hover = true;
  out.speed = sp;
  const sn = attr.senses ?? {}, ranges = sn.ranges ?? sn, senses = [];
  for (const k of ["darkvision", "blindsight", "tremorsense", "truesight"]) {
    const v = Number(ranges[k]);
    if (v > 0) senses.push((loc(CONFIG.DND5E?.senses?.[k]) || k) + " " + v + " ft");
  }
  if (senses.length) out.senses = senses;
  if (attr.spellcasting) out.spell = { ab: loc(CONFIG.DND5E?.abilities?.[attr.spellcasting]) || attr.spellcasting, dc: Number(attr.spell?.dc) || null, atk: Number(attr.spell?.attack) || null };
  const tr = sys.traits ?? {}, traits = {};
  for (const [key, k] of [["dr", "res"], ["di", "imm"], ["dv", "vul"]]) { const l = traitList(tr[key]); if (l.length) traits[k] = l; }
  const ci = [...(tr.ci?.value ?? [])].map(k => loc(CONFIG.DND5E?.conditionTypes?.[k]) || k);
  if (ci.length) traits.cimm = ci;
  if (Object.keys(traits).length) out.traits = traits;
  return out;
}

function partyMember(a) {
  const attr = a.system?.attributes ?? {};
  const hp = attr.hp ?? {};
  const statuses = a.statuses ? [...a.statuses] : [];
  const sk = a.system?.skills ?? {};
  const slots = [];
  for (let n = 1; n <= 9; n++) { const sl = a.system?.spells?.["spell" + n]; if (sl?.max) slots.push({ l: n, v: Number(sl.value) || 0, m: Number(sl.max) }); }
  const pact = a.system?.spells?.pact;
  if (pact?.max) slots.push({ l: "P", v: Number(pact.value) || 0, m: Number(pact.max) });
  const hd = attr.hd ?? {};
  const out = {
    id: a.id, name: a.name, level: Number(a.system?.details?.level) || null,
    hp: Number.isFinite(hp.value) ? hp.value : null, max: Number.isFinite(hp.max) ? hp.max : null, temp: Number(hp.temp) || 0,
    ac: Number.isFinite(attr.ac?.value) ? attr.ac.value : null,
    conds: statuses.map(x => CONDITION_MAP[x]).filter(Boolean), conc: statuses.includes("concentrating"),
    exh: Number(attr.exhaustion) || 0, insp: !!attr.inspiration,
    pp: sk.prc?.passive ?? null, pi: sk.ins?.passive ?? null, pinv: sk.inv?.passive ?? null,
    slots, ds: { s: Number(attr.death?.success) || 0, f: Number(attr.death?.failure) || 0 }
  };
  try { Object.assign(out, sheetBits(a)); } catch (e) { /* older dnd5e: skip the extras */ }
  if (Number.isFinite(Number(hd.max)) && Number(hd.max) > 0) out.hd = { v: Number(hd.value) || 0, m: Number(hd.max) };
  if (statuses.includes("concentrating")) {
    const item = a.concentration?.items ? [...a.concentration.items][0] : null;
    if (item?.name) out.concName = item.name;
  }
  return out;
}


export default {
  id: "dnd5e",
  combatant,
  partyMember,
  world() { return {}; },
  init(ctx) {
    const mark = actor => { const k = actorKey(actor); if (k) { ctx.reacted.add(k); ctx.queue(); } };
    // dnd5e 4+ (activities) and older (items) both report what was used
    Hooks.on("dnd5e.postUseActivity", activity => { if (activity?.activation?.type === "reaction") mark(activity.actor); });
    Hooks.on("dnd5e.useItem", item => { if (item?.system?.activation?.type === "reaction") mark(item.actor); });
  }
};
