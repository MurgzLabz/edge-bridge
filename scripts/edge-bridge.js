/**
 * Edge Bridge - sends live Foundry VTT combat to Table Tracker widgets on a CORSAIR XENEON EDGE.
 *
 * The active GM's client writes <User Data>/Data/edge-bridge/combat.json (plus combat-edge.txt, the same
 * data wrapped for the widget's script loader) whenever combat changes. Nothing leaves your PC:
 * no accounts, no tracking, no network calls beyond Foundry's own file upload.
 *
 * Game-specific data comes from an adapter per system (see systems/index.js). Unknown systems still
 * get turn order, names, token bars and conditions through the generic adapter.
 */
import { MODULE_ID, setQueue, queue, stripHtml, combatantKey } from "./shared.js";
import { adapterFor } from "./systems/index.js";

const DIR = "edge-bridge";
const FILE = "combat.json";
const SCRIPT_FILE = "combat-edge.txt";
const HEARTBEAT_MS = 30000;
const ROLL_CAP = 8;
const PAYLOAD_VERSION = 2;

const FP = () => foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
const reacted = new Set();   // creatures that have used their reaction since their last turn
const rolls = [];            // most recent first
let adapter = null;
let timer = null;
let warned = false;
let dirReady = false;

function isWriter() {
  if (!game.settings.get(MODULE_ID, "enabled")) return false;
  const active = game.users?.activeGM;
  return active ? active.isSelf : game.user.isGM;
}
const ctx = { reacted, queue: () => queue() };

// ---------- combatants ----------
function snapshotCombatant(c) {
  const a = c.actor;
  return {
    id: c.id,
    name: c.name,
    init: Number.isFinite(c.initiative) ? c.initiative : null,
    pc: !!(a?.hasPlayerOwner || a?.type === "character"),
    hidden: !!c.hidden,
    defeated: !!(c.isDefeated ?? c.defeated),
    disp: c.token?.disposition ?? null,
    img: portrait(c.token?.texture?.src || c.img || a?.img),
    ...safe(() => adapter.combatant(c, a, ctx), {})
  };
}
// Token / actor art for the Edge. Foundry's placeholder silhouette is skipped (the widget shows initials).
function portrait(src) {
  if (!src || typeof src !== "string") return null;
  if (/mystery-man|\/icons\/svg\//i.test(src)) return null;
  return src;
}
function safe(fn, fallback) {
  try { return fn(); } catch (err) { console.warn(`${MODULE_ID} | ${adapter?.id} adapter error`, err); return fallback; }
}

// ---------- rolls feed ----------
function recordRoll(msg) {
  if (!msg?.rolls?.length) return;
  const r = msg.rolls[0];
  const d20 = r.dice?.find(d => d.faces === 20);
  const kept = d20?.results?.filter(x => x.active !== false) ?? [];
  const nat = kept.length === 1 ? kept[0].result : null;
  const flags = msg.flags?.[game.system.id] ?? {};
  const entry = {
    who: msg.speaker?.alias ?? msg.author?.name ?? "",
    what: stripHtml(msg.flavor).slice(0, 60),
    type: flags.roll?.type ?? flags.activity?.type ?? null,
    total: Number.isFinite(r.total) ? r.total : null,
    nat20: nat === 20, nat1: nat === 1,
    crit: !d20 && !!(r.isCritical ?? r.options?.isCritical),
    target: flags.targets?.[0]?.name ?? null,
    blind: !!msg.blind,
    ts: Date.now()
  };
  rolls.unshift(entry);
  rolls.length = Math.min(rolls.length, ROLL_CAP);
  trackStats(entry, msg, flags);
  queue();
}

// ---------- end-of-combat summary ----------
let stats = freshStats();
let summary = null;
const downSeen = new Set();
function freshStats() {
  return { by: {}, kills: [], falls: [], deaths: [], lastHitOn: {}, lastHitter: null, lastHealOn: {}, lastHealer: null };
}
// dmg = damage rolled; dealt/taken/healed come from actual HP changes in Foundry
function who(name, pc) {
  const w = stats.by[name] ??= { dmg: 0, dealt: 0, taken: 0, healed: 0, healedRecv: 0, n20: 0, n1: 0, kills: 0, downs: 0, pc: false };
  if (pc) w.pc = true;
  return w;
}
const prevHp = new Map();   // combatant id -> { hp, tot } from the last snapshot
const deadSeen = new Set();
function trackStats(entry, msg, flags) {
  if (!game.combat?.started || !entry.who) return;
  const spk = msg.speaker?.actor ? game.actors?.get(msg.speaker.actor) : null;
  const w = who(entry.who, spk?.type === "character" || !!spk?.hasPlayerOwner);
  if (entry.nat20) w.n20++;
  if (entry.nat1) w.n1++;
  const r = msg.rolls[0];
  const types = [].concat(r?.options?.type ?? [], r?.options?.types ? [...r.options.types] : []);
  const isHealing = entry.type === "healing" || types.includes("healing") || /\bheal/i.test(entry.what);
  const isDamage = !isHealing && (entry.type === "damage" || r?.constructor?.name === "DamageRoll");
  if (isHealing) {
    stats.lastHealer = entry.who;
    for (const t of flags.targets ?? []) if (t?.name) stats.lastHealOn[t.name] = entry.who;
  } else if (isDamage && Number.isFinite(entry.total)) {
    w.dmg += entry.total;
    stats.lastHitter = entry.who;
    for (const t of flags.targets ?? []) if (t?.name) stats.lastHitOn[t.name] = entry.who;
  }
}
// Turn HP changes between snapshots into damage dealt / taken, healing, downs and deaths.
// The source is the last roll that targeted that creature, else the last damage (or healing) roll overall.
function trackHp(list) {
  for (const c of list) {
    if (!Number.isFinite(c.hp) || !c.max) continue;
    const tot = c.hp + (c.temp || 0);
    const p = prevHp.get(c.id);
    prevHp.set(c.id, { hp: c.hp, tot });
    if (!p) continue;
    if (tot < p.tot) {
      const dmg = p.tot - tot, by = stats.lastHitOn[c.name] ?? stats.lastHitter ?? null;
      who(c.name, c.pc).taken += dmg;
      if (by && by !== c.name) who(by).dealt += dmg;
      if (c.pc && p.hp > 0 && c.hp === 0) { who(c.name, true).downs++; stats.falls.push({ name: c.name, by }); }
    }
    if (c.hp > p.hp) {
      const heal = c.hp - p.hp, by = stats.lastHealOn[c.name] ?? stats.lastHealer ?? null;
      who(c.name, c.pc).healedRecv += heal;
      if (by) who(by).healed += heal;
    }
    if (c.pc && !deadSeen.has(c.id) && ((c.ds && c.ds.f >= 3) || c.defeated)) { deadSeen.add(c.id); stats.deaths.push({ name: c.name }); }
  }
}
function checkKills(list) {
  for (const c of list) {
    if (c.pc) continue;
    const down = c.defeated || (c.max && c.hp === 0);
    if (down && !downSeen.has(c.id)) {
      downSeen.add(c.id);
      const by = stats.lastHitOn[c.name] ?? stats.lastHitter;
      stats.kills.push({ victim: c.name, by: by ?? null });
      if (by) who(by).kills++;
    }
  }
}
function finishCombat(combat) {
  if (!combat?.started) return;
  const rows = Object.entries(stats.by).map(([name, v]) => ({ name, ...v })).sort((x, y) => y.dmg - x.dmg);
  summary = { v: 2, ended: Date.now(), rounds: combat.round ?? 0, rows, kills: stats.kills.slice(0, 30), falls: stats.falls.slice(0, 30), deaths: stats.deaths };
  stats = freshStats(); downSeen.clear(); prevHp.clear(); deadSeen.clear();
}

// ---------- party (between fights) ----------
function partyActors() {
  // 1) dnd5e Primary Party (a Group actor marked as the party), 2) players' assigned characters,
  // 3) any player-owned characters
  let list = [];
  try {
    const party = game.actors?.party;                    // dnd5e 3.0+
    const members = party?.system?.members;
    if (members) list = [...members].map(m => m.actor ?? m).filter(a => a?.documentName === "Actor");
  } catch (e) { list = []; }
  if (!list.length) list = game.users?.filter(u => !u.isGM && u.character).map(u => u.character) ?? [];
  if (!list.length) list = game.actors?.filter(a => a.type === "character" && a.hasPlayerOwner) ?? [];
  return [...new Set(list)].slice(0, 8);
}

// ---------- payload ----------
function buildPayload() {
  const combat = game.combats?.active ?? game.combat ?? null;
  const includeHidden = game.settings.get(MODULE_ID, "includeHidden");
  const base = {
    v: PAYLOAD_VERSION, source: "foundry", ts: Date.now(),
    world: game.world?.title ?? "", system: game.system?.id ?? "", systemVersion: game.system?.version ?? "",
    adapter: adapter.id, module: game.modules.get(MODULE_ID)?.version ?? "",
    party: partyActors().map(a => ({ img: portrait(a.prototypeToken?.texture?.src || a.img), ...safe(() => adapter.partyMember(a), { id: a.id, name: a.name }) })),
    ...safe(() => adapter.world(), {})
  };
  // Scene the fight is on (or the one the GM is looking at)
  const scene = combat?.scene ?? game.scenes?.viewed ?? game.scenes?.active ?? null;
  if (scene) base.scene = scene.navName || scene.name;
  if (summary) base.summary = summary;
  if (!combat) return { ...base, active: false };
  const turns = combat.turns ?? [];
  const list = turns.filter(c => includeHidden || !c.hidden).map(snapshotCombatant);
  if (combat.started) { trackHp(list); checkKills(list); }
  const current = turns[combat.turn ?? 0];
  return { ...base, active: true, started: !!combat.started, round: combat.round ?? 0, turnId: current?.id ?? null, combatants: list, rolls };
}

// ---------- writing ----------
async function ensureDir() {
  if (dirReady) return;
  try { await FP().createDirectory("data", DIR, {}); } catch (e) { /* already exists */ }
  dirReady = true;
}
async function write() {
  if (!isWriter()) return;
  try {
    await ensureDir();
    const json = JSON.stringify(buildPayload());
    await FP().upload("data", DIR, new File([json], FILE, { type: "application/json" }), {}, { notify: false });
    // Same data wrapped as a script call: iCUE blocks cross-origin fetch() reads, but not <script> tags
    const wrapped = "window.__edgeBridge && window.__edgeBridge(" + json + ");";
    await FP().upload("data", DIR, new File([wrapped], SCRIPT_FILE, { type: "text/plain" }), {}, { notify: false });
  } catch (err) {
    console.error(`${MODULE_ID} | write failed`, err);
    if (!warned) { warned = true; ui.notifications?.warn("Edge Bridge couldn't write its combat file. Check the GM can upload files."); }
  }
}
// Coalesce bursts of updates (damage + effect + turn) into one write
setQueue(() => { clearTimeout(timer); timer = setTimeout(write, 250); });

// ---------- hooks ----------
Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "enabled", {
    name: "Send combat to the Edge",
    hint: "Writes the active combat to edge-bridge/combat.json in your user data folder for the Table Tracker - GM Screen (5e 2024) widget on your XENEON EDGE.",
    scope: "world", config: true, type: Boolean, default: true, onChange: () => queue()
  });
  game.settings.register(MODULE_ID, "includeHidden", {
    name: "Include hidden combatants",
    hint: "Hidden combatants appear dimmed on the Edge. Turn off if players can see your Edge.",
    scope: "world", config: true, type: Boolean, default: true, onChange: () => queue()
  });
});

Hooks.once("ready", () => {
  if (!game.user.isGM) return;
  adapter = adapterFor(game.system?.id);
  safe(() => adapter.init(ctx));

  const hooks = [
    "createCombat", "updateCombat", "deleteCombat", "combatStart", "combatTurn", "combatRound",
    "createCombatant", "updateCombatant", "deleteCombatant",
    "updateActor", "updateToken", "updateItem", "updateUser", "canvasReady", "updateScene",
    "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"
  ];
  for (const h of hooks) Hooks.on(h, () => queue());

  // A creature's reaction comes back at the start of its own turn
  Hooks.on("updateCombat", (combat, changed) => {
    if (!("turn" in changed || "round" in changed)) return;
    if (combat.combatant) reacted.delete(combatantKey(combat.combatant));
  });
  Hooks.on("deleteCombat", combat => { finishCombat(combat); reacted.clear(); rolls.length = 0; queue(); });
  Hooks.on("combatStart", () => { stats = freshStats(); downSeen.clear(); prevHp.clear(); deadSeen.clear(); summary = null; queue(); });
  Hooks.on("updateSetting", setting => { if (setting?.key === "dnd5e.primaryParty") queue(); });
  Hooks.on("createChatMessage", msg => { if (game.combat?.started) recordRoll(msg); });

  setInterval(write, HEARTBEAT_MS); // lets the widget tell "quiet" from "Foundry closed"
  queue();
  console.log(`${MODULE_ID} | ready (${adapter.id} adapter for system "${game.system?.id}")`);
});
