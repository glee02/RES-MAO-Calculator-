// Turns the form fields of a deal into engine inputs and results.
// The browser UI and the Google Sheets sync both use these functions, so what goes to the
// spreadsheet is exactly what the calculator shows.
import { flipMAO, rentalMAO, rehabTotal } from "./underwriting.js";
import { validateFlip, validateRental, parseField, numOr } from "./validate.js";

const f = (form, id) => (form ? form[id] : undefined);

export function rehabSummary(form, items) {
  const list = Array.isArray(items) ? items : [];
  const cont = numOr(f(form, "rehab-cont"), 0);
  const r = rehabTotal(list, cont);
  const ov = parseField(f(form, "rehab-override"));
  const override = !ov.blank && Number.isFinite(ov.value) && ov.value >= 0 ? ov.value : null;
  return {
    subtotal: r.subtotal,
    contingency: r.contingency,
    calculatedTotal: r.total,
    override,
    underwritingTotal: override ?? r.total,
    underwritingSubtotal: override ?? r.subtotal,
  };
}

// Flip: the "Rehab" field wins if filled in; otherwise the estimator subtotal (flip adds its own contingency once).
export function flipRaw(form, items) {
  const rs = rehabSummary(form, items);
  const rehabField = parseField(f(form, "f-rehab"));
  const useField = !rehabField.blank && rehabField.value !== 0;
  return {
    arv: f(form, "f-arv"),
    rehab: useField ? rehabField.value : rs.underwritingSubtotal,
    level: f(form, "f-level") || "medium",
    sellingPct: f(form, "f-selling"),
    holdingPct: f(form, "f-holding"),
    profit: f(form, "f-profit"),
    otherCosts: f(form, "f-other"),
    assignment: f(form, "f-fee"),
    contingencyPct: f(form, "f-cont"),
    askingPrice: f(form, "f-ask"),
  };
}

export function flipEngineInput(raw) {
  const holding = parseField(raw.holdingPct);
  return {
    arv: numOr(raw.arv), rehab: numOr(raw.rehab), level: raw.level, sellingPct: numOr(raw.sellingPct),
    holdingPct: holding.blank ? undefined : numOr(raw.holdingPct), profit: numOr(raw.profit),
    otherCosts: numOr(raw.otherCosts), assignment: numOr(raw.assignment), contingencyPct: numOr(raw.contingencyPct),
    askingPrice: numOr(raw.askingPrice),
  };
}

// Rental: the "Initial rehab" field wins if filled in; otherwise the estimator total (contingency already included).
export function rentalRaw(form, items) {
  const rs = rehabSummary(form, items);
  const rehabField = parseField(f(form, "r-rehab"));
  const useField = !rehabField.blank && rehabField.value !== 0;
  return {
    monthlyRent: f(form, "r-rent"), askingPrice: f(form, "r-ask"), method: f(form, "r-method") || "quick",
    targetCapRate: f(form, "r-cap"), taxes: f(form, "r-tax"), insurance: f(form, "r-ins"), utilities: f(form, "r-util"),
    hoa: f(form, "r-hoa"), otherMonthly: f(form, "r-other"), rehab: useField ? rehabField.value : rs.underwritingTotal,
    closingCosts: f(form, "r-close"), financingCosts: f(form, "r-finance"), assignment: f(form, "r-fee"),
    vacancyPct: f(form, "r-vac"), maintenancePct: f(form, "r-maint"), capexPct: f(form, "r-capex"),
    managementPct: f(form, "r-mgmt"), quickExpensePct: f(form, "r-quick"), loanAmount: f(form, "r-loan"),
    interestRate: f(form, "r-rate"), loanTermYears: f(form, "r-term"), downPayment: f(form, "r-down"),
    capRateDenominator: f(form, "r-denom") || "purchase price",
  };
}

export function rentalEngineInput(raw) {
  const n = k => numOr(raw[k]);
  return {
    monthlyRent: n("monthlyRent"), askingPrice: n("askingPrice"), method: raw.method, targetCapRate: n("targetCapRate"),
    taxes: n("taxes"), insurance: n("insurance"), utilities: n("utilities"), hoa: n("hoa"), otherMonthly: n("otherMonthly"),
    rehab: n("rehab"), closingCosts: n("closingCosts"), financingCosts: n("financingCosts"), assignment: n("assignment"),
    vacancyPct: n("vacancyPct"), maintenancePct: n("maintenancePct"), capexPct: n("capexPct"), managementPct: n("managementPct"),
    quickExpensePct: n("quickExpensePct"), loanAmount: n("loanAmount"), interestRate: n("interestRate"),
    loanTermYears: numOr(raw.loanTermYears, 30), downPayment: n("downPayment"), capRateDenominator: raw.capRateDenominator,
  };
}

export function runFlip(form, items) {
  const raw = flipRaw(form, items);
  const errors = validateFlip(raw);
  return errors.length ? { ok: false, errors } : { ok: true, errors: [], result: flipMAO(flipEngineInput(raw)) };
}

export function runRental(form, items) {
  const raw = rentalRaw(form, items);
  const errors = validateRental(raw);
  return errors.length ? { ok: false, errors } : { ok: true, errors: [], result: rentalMAO(rentalEngineInput(raw)) };
}

// Full analysis of a saved deal (used for syncing). Only the deal's own type is required to be valid.
export function analyzeDeal(deal) {
  const form = deal?.form || {};
  const items = deal?.rehab || [];
  const type = deal?.type;
  const out = { type, errors: [], flip: null, rental: null, rehab: rehabSummary(form, items) };
  if (type === "flip") {
    const r = runFlip(form, items);
    if (r.ok) out.flip = r.result; else out.errors = r.errors;
  } else if (type === "rental") {
    const r = runRental(form, items);
    if (r.ok) out.rental = r.result; else out.errors = r.errors;
  }
  out.ok = out.errors.length === 0;
  return out;
}

// Which form fields belong to a saved deal. The sync settings (URL/token) must never be saved into a deal,
// exported with it, or sent to the sheet.
export const isDealFormField = (id, type) => !!id && type !== "file" && !String(id).startsWith("sync-");
