/**
 * Game-system adapters. Add a new game by writing an adapter with the same shape
 * ({ id, combatant(c, actor, ctx), partyMember(actor), world(), init(ctx) }) and listing it here.
 * Anything not listed falls back to the generic adapter (turn order, token bars, conditions).
 */
import dnd5e from "./dnd5e.js";
import daggerheart from "./daggerheart.js";
import generic from "./generic.js";

const ADAPTERS = { dnd5e, daggerheart };

export function adapterFor(systemId) { return ADAPTERS[systemId] ?? generic; }
export const SUPPORTED = Object.keys(ADAPTERS);
