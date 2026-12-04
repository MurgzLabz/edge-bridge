/**
 * Shared helpers used by the core and every game-system adapter.
 */
export const MODULE_ID = "murgz-edge-bridge";

let queueFn = () => {};
/** The core registers its debounced writer here so adapters can ask for a fresh write. */
export function setQueue(fn) { queueFn = fn; }
export function queue() { queueFn(); }

// Key that tells unlinked tokens of the same creature apart
export const actorKey = a => a ? (a.isToken ? (a.token?.id ?? a.id) : a.id) : null;
export const combatantKey = c => c.actor?.isToken ? c.tokenId : c.actorId;

export function stripHtml(html) {
  const div = document.createElement("div");
  div.innerHTML = String(html ?? "");
  return (div.textContent || "").replace(/\s+/g, " ").trim();
}
export function trim(t, n) { t = String(t || ""); return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t; }
export const num = v => (Number.isFinite(Number(v)) ? Number(v) : null);

// ---------- descriptions: enriched once (async), cached, with a quick text fallback ----------
const textCache = new Map();
const pending = new Set();
const TE = () => foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
function roughText(html) {
  return stripHtml(String(html ?? "")
    .replace(/@\w+\[[^\]]*\]\{([^}]*)\}/g, "$1")
    .replace(/@\w+\[([^\]]*)\]/g, (m, x) => x.split(/[.\s]/).pop())
    .replace(/&Reference\[([^\]\s]*)[^\]]*\]/gi, "$1")
    .replace(/\[\[[^\]]*\]\](\{([^}]*)\})?/g, (m, a, label) => label ?? ""));
}
export function describe(item, max = 700, html = item?.system?.description?.value ?? "") {
  if (!html) return "";
  const key = item.uuid + ":" + (item._stats?.modifiedTime ?? 0);
  if (textCache.has(key)) return trim(textCache.get(key), max);
  if (!pending.has(key) && TE()?.enrichHTML) {
    pending.add(key);
    Promise.resolve(TE().enrichHTML(html, { relativeTo: item, rollData: item.getRollData?.(), secrets: false }))
      .then(out => { textCache.set(key, stripHtml(out)); queue(); })
      .catch(() => textCache.set(key, roughText(html)))
      .finally(() => pending.delete(key));
  }
  return trim(roughText(html), max);
}

// Remaining duration of an active effect, in rounds (6 s per round for time-based durations)
export function remainingRounds(effect) {
  const d = effect?.duration;
  if (!d) return null;
  const rem = d.remaining;
  if (!Number.isFinite(rem) || rem <= 0) return null;
  return d.type === "seconds" ? Math.ceil(rem / 6) : Math.ceil(rem);
}

// Sum numeric "add" changes from active effects on the given keys
export function effectDelta(effects, keys) {
  const ADD = CONST.ACTIVE_EFFECT_MODES?.ADD ?? 2;
  let total = 0;
  for (const e of effects) {
    if (e.disabled || e.isSuppressed) continue;
    for (const ch of e.changes ?? []) {
      if (ch.mode !== ADD || !keys.includes(ch.key)) continue;
      const n = Number(String(ch.value).replace(/\s+/g, ""));
      if (Number.isFinite(n)) total += n;
    }
  }
  return total;
}

// Human-readable names for an actor's status ids, using the system's own status list
export function statusNames(actor) {
  const ids = actor?.statuses ? [...actor.statuses] : [];
  return ids.map(id => {
    const cfg = (CONFIG.statusEffects ?? []).find(s => s.id === id);
    const label = cfg?.name ?? cfg?.label;
    return label ? game.i18n.localize(label) : id;
  }).filter(Boolean);
}

// Token resource bars (works in any system): [{ attr, value, max }]
export function tokenBars(token) {
  const out = [];
  for (const bar of ["bar1", "bar2"]) {
    try {
      const b = token?.getBarAttribute?.(bar);
      if (b && b.type === "bar") out.push({ attr: b.attribute, value: num(b.value), max: num(b.max) });
      else if (b && b.value !== undefined) out.push({ attr: b.attribute, value: num(b.value), max: null });
    } catch (e) { /* bar not configured */ }
  }
  return out;
}
