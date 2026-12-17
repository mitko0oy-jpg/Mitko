import type { EconOrder } from "./profit.mts";

export type Tracking = {
  review?: number; conflicts?: number; group?: number; label?: number; later?: number; unassigned?: number;
  stale?: boolean; active?: number; tagged?: number; alternate?: number;
};

// Meta purchases and shop orders are different cohorts. A shortfall is a
// warning, never an estimate of missing orders, revenue or profit.
export function partialTracking(t: Tracking | undefined, exact: number, meta: number) {
  return !!(t?.stale || t?.unassigned || t?.later || t?.review || t?.conflicts || t?.group || t?.label ||
    (t?.active || 0) > (t?.tagged || 0) + (t?.alternate || 0) || exact < meta);
}

// An order line without a cost must not inflate the margin of a mixed basket.
// Digital items need no stock cost. Returned goods are not consumed.
export function incompleteCosts(o: EconOrder) {
  if (!o.product || o.product === "Без артикули") return true;
  if (![o.courier, o.fulfil, o.other].every(x => Number.isFinite(x) && x >= 0)) return true;
  if (o.stage !== "delivered" && !(Number.isFinite(o.ret) && o.ret >= 0)) return true;
  if (o.stage === "returned") return false;
  return !!o.invalidValue || !!o.missing.length || !Number.isFinite(o.net) || !Number.isFinite(o.cogs) ||
    o.cogs < 0 || (o.physical && o.cogs === 0);
}
