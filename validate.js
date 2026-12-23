// Input validation for the underwriting forms.
// Raw values come straight from form fields (strings). Blank optional fields are allowed
// and mean "use the default"; anything that is typed but is not a usable number is an error.
// Nothing here ever turns bad input into a silent zero.

export function parseField(raw) {
  if (raw === null || raw === undefined) return { blank: true, value: null };
  if (typeof raw === "number") return Number.isFinite(raw) ? { blank: false, value: raw } : { blank: false, value: NaN };
  const s = String(raw).trim();
  if (s === "") return { blank: true, value: null };
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return { blank: false, value: NaN };
  return { blank: false, value: Number(s) };
}

function check(errors, raw, label, { required = false, min = -Infinity, max = Infinity, gt = null, integer = false } = {}) {
  const p = parseField(raw);
  if (p.blank) {
    if (required) errors.push(label + " is required.");
    return null;
  }
  if (!Number.isFinite(p.value)) { errors.push(label + " must be a number."); return null; }
  if (integer && !Number.isInteger(p.value)) { errors.push(label + " must be a whole number."); return null; }
  if (gt !== null && !(p.value > gt)) { errors.push(label + " must be greater than " + gt + "."); return null; }
  if (p.value < min) { errors.push(label + " cannot be below " + min + "."); return null; }
  if (p.value > max) { errors.push(label + " cannot be above " + max + "."); return null; }
  return p.value;
}

// raw: object of raw field values keyed by engine field name.
export function validateFlip(raw = {}) {
  const e = [];
  check(e, raw.arv, "ARV", { required: true, gt: 0, max: 1e9 });
  check(e, raw.rehab, "Rehab", { min: 0, max: 1e9 });
  const sell = check(e, raw.sellingPct, "Selling costs %", { min: 0, max: 100 });
  const hold = check(e, raw.holdingPct, "Holding costs %", { min: 0, max: 100 });
  check(e, raw.profit, "Target buyer profit", { min: 0, max: 1e9 });
  check(e, raw.otherCosts, "Other buyer costs", { min: 0, max: 1e9 });
  check(e, raw.assignment, "Assignment fee", { min: 0, max: 1e9 });
  check(e, raw.contingencyPct, "Rehab contingency %", { min: 0, max: 100 });
  check(e, raw.askingPrice, "Seller asking price", { min: 0, max: 1e9 });
  if (sell !== null && hold !== null && sell + hold >= 100) e.push("Selling + holding costs must be below 100% of ARV.");
  return e;
}

export function validateRental(raw = {}) {
  const e = [];
  check(e, raw.monthlyRent, "Monthly rent", { required: true, gt: 0, max: 1e7 });
  check(e, raw.askingPrice, "Asking price", { min: 0, max: 1e9 });
  check(e, raw.targetCapRate, "Target cap rate %", { required: true, gt: 0, max: 100 });
  for (const [k, label] of [["taxes", "Annual taxes"], ["insurance", "Annual insurance"], ["utilities", "Annual utilities"], ["hoa", "Annual HOA"], ["otherMonthly", "Other monthly expenses"], ["rehab", "Initial rehab"], ["closingCosts", "Closing costs"], ["financingCosts", "Financing costs"], ["assignment", "Assignment fee"], ["downPayment", "Down payment"]]) {
    check(e, raw[k], label, { min: 0, max: 1e9 });
  }
  const pcts = ["vacancyPct", "maintenancePct", "capexPct", "managementPct"].map((k, i) => check(e, raw[k], ["Vacancy %", "Maintenance %", "CapEx %", "Management %"][i], { min: 0, max: 100 }));
  const quick = check(e, raw.quickExpensePct, "Quick expense %", { min: 0, max: 100 });
  if (raw.method === "reserves" && pcts.every(v => v !== null) && pcts.reduce((a, b) => a + b, 0) >= 100) e.push("Reserve percentages must add up to less than 100%.");
  if (raw.method === "quick" && quick !== null && quick >= 100) e.push("Quick expense % must be below 100%.");
  const loan = check(e, raw.loanAmount, "Loan amount", { min: 0, max: 1e9 });
  check(e, raw.interestRate, "Interest rate %", { min: 0, max: 100 });
  const term = check(e, raw.loanTermYears, "Loan term (years)", { min: 1, max: 50 });
  if (loan !== null && loan > 0 && term === null && parseField(raw.loanTermYears).blank) e.push("Loan term (years) is required when there is a loan.");
  return e;
}

// Number for the engine: blank -> fallback, otherwise the parsed number (callers validate first).
export function numOr(raw, fallback = 0) {
  const p = parseField(raw);
  return p.blank || !Number.isFinite(p.value) ? fallback : p.value;
}
