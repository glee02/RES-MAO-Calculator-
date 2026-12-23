// Google Sheets sync client.
// - Talks only to a Google Apps Script web app that YOU deploy from your own Google account.
// - Never reads or changes the local deals; a failed sync leaves them exactly as they were.
// - Every request is an "upsert" keyed by the deal's stable ID, so retrying can never create duplicates.
import { analyzeDeal } from "./dealForm.js";

export const SCHEMA = {
  "Deal Database": ["Deal ID", "Name", "Type", "Saved At", "Updated At", "Status", "ARV", "Rehab", "Buyer Acquisition Basis", "Assignment Fee", "Seller MAO", "Asking Price", "Asking Spread", "Monthly Rent", "NOI", "Cap Rate %", "Form JSON", "Synced At"],
  "Flip Underwriting": ["Deal ID", "Name", "Updated At", "ARV", "Selling Costs", "Holding Costs", "Rehab (incl. contingency)", "Other Buyer Costs", "Target Buyer Profit", "Buyer Acquisition Basis", "Buyer Purchase Ceiling", "Assignment Fee", "Seller MAO", "Buyer All-In", "Projected Buyer Profit", "Profit Margin %", "Asking Price", "Asking Spread", "Status"],
  "Rental Underwriting": ["Deal ID", "Name", "Updated At", "Monthly Rent", "Gross Annual Rent", "Expense Method", "Operating Expenses", "NOI", "Cap Rate %", "Cap Rate Denominator", "Cap Rate Category", "Buyer Acquisition Basis", "Assignment Fee", "Seller MAO", "Purchase Price Used", "Asking Price", "Monthly Debt Service", "Monthly Cash After Debt", "Cash-on-Cash %", "Status"],
  "Buyer Profiles": ["Profile ID", "Name", "Market", "Type", "Method", "Rehab Limit", "Min ARV", "Max ARV", "Target Profit", "Target Cap %", "Min Beds", "Min Baths", "Min Sqft", "Effective Date", "Notes", "Updated At"],
  "Rehabilitation Estimates": ["Deal ID", "Line", "Item", "Quantity", "Unit", "Unit Cost", "Line Total", "Notes"],
  "Comparable Sales": ["Deal ID", "Line", "Address", "Sale Date", "Sale Price", "Beds", "Baths", "Sqft", "Distance (mi)", "Year Built", "Property Type", "Condition", "Source", "Source URL", "Verification", "Notes"],
};
export const DASHBOARD_SHEET = "Dashboard";
export const MAX_PAYLOAD_CHARS = 150000;
export const MAX_FORM_JSON_CHARS = 45000;

const r2 = n => (Number.isFinite(Number(n)) ? Math.round(Number(n) * 100) / 100 : "");
const text = v => String(v ?? "");

export function isValidEndpoint(url) {
  try {
    const u = new URL(String(url || "").trim());
    return u.protocol === "https:" && u.hostname === "script.google.com" && /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname) && !u.search && !u.hash;
  } catch { return false; }
}

export function hashString(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16);
}

export function buildDealPayload(deal, analysis = analyzeDeal(deal)) {
  const name = text(deal.name) || "Untitled deal";
  const updated = text(deal.updatedAt || deal.savedAt);
  const flip = analysis.flip, rental = analysis.rental;
  const main = flip || rental;
  const snapshot = { name, type: deal.type, savedAt: deal.savedAt, form: deal.form || {}, rehab: deal.rehab || [], comps: deal.comps || [] };
  let formJson = JSON.stringify(snapshot);
  if (formJson.length > MAX_FORM_JSON_CHARS) formJson = JSON.stringify({ ...snapshot, comps: [], partial: true });
  const f = deal.form || {};
  const dealRow = {
    "Deal ID": deal.id, "Name": name, "Type": text(deal.type), "Saved At": text(deal.savedAt), "Updated At": updated,
    "Status": main ? main.status : (analysis.errors.length ? "Invalid inputs" : ""),
    "ARV": flip ? r2(flip.arv) : "", "Rehab": flip ? r2(flip.rehab) : (rental ? r2(Number(f["r-rehab"]) || analysis.rehab.underwritingTotal) : r2(analysis.rehab.underwritingTotal)),
    "Buyer Acquisition Basis": main ? r2(main.buyerAcquisitionBasis) : "", "Assignment Fee": main ? r2(main.assignmentFee) : "",
    "Seller MAO": main ? r2(main.sellerMAO) : "", "Asking Price": main ? r2(main.askingPrice) : "", "Asking Spread": main ? r2(main.askingSpread) : "",
    "Monthly Rent": rental ? r2(rental.grossMonthly) : "", "NOI": rental ? r2(rental.noi) : "", "Cap Rate %": rental ? r2(rental.capRate) : "",
    "Form JSON": formJson,
  };
  const flipRow = flip ? {
    "Deal ID": deal.id, "Name": name, "Updated At": updated, "ARV": r2(flip.arv), "Selling Costs": r2(flip.sellingCosts), "Holding Costs": r2(flip.holdingCosts),
    "Rehab (incl. contingency)": r2(flip.rehab), "Other Buyer Costs": r2(flip.otherCosts), "Target Buyer Profit": r2(flip.targetProfit),
    "Buyer Acquisition Basis": r2(flip.buyerAcquisitionBasis), "Buyer Purchase Ceiling": r2(flip.buyerPurchaseCeiling), "Assignment Fee": r2(flip.assignmentFee),
    "Seller MAO": r2(flip.sellerMAO), "Buyer All-In": r2(flip.buyerAllIn), "Projected Buyer Profit": r2(flip.projectedProfit), "Profit Margin %": r2(flip.profitMargin),
    "Asking Price": r2(flip.askingPrice), "Asking Spread": r2(flip.askingSpread), "Status": flip.status,
  } : null;
  const rentalRow = rental ? {
    "Deal ID": deal.id, "Name": name, "Updated At": updated, "Monthly Rent": r2(rental.grossMonthly), "Gross Annual Rent": r2(rental.grossAnnual),
    "Expense Method": rental.expenseMethod, "Operating Expenses": r2(rental.operatingExpensesAnnual), "NOI": r2(rental.noi), "Cap Rate %": r2(rental.capRate),
    "Cap Rate Denominator": rental.capRateDenominator, "Cap Rate Category": rental.capRateBand, "Buyer Acquisition Basis": r2(rental.buyerAcquisitionBasis),
    "Assignment Fee": r2(rental.assignmentFee), "Seller MAO": r2(rental.sellerMAO), "Purchase Price Used": r2(rental.purchasePrice), "Asking Price": r2(rental.askingPrice),
    "Monthly Debt Service": r2(rental.monthlyDebtService), "Monthly Cash After Debt": r2(rental.monthlyCashAfterDebt),
    "Cash-on-Cash %": rental.cashOnCash === null || rental.cashOnCash === undefined ? "" : r2(rental.cashOnCash), "Status": rental.status,
  } : null;
  const rehabLines = (deal.rehab || []).filter(x => x && (Number(x.quantity) > 0 || Number(x.unitCost) > 0)).map((x, i) => ({
    "Deal ID": deal.id, "Line": i + 1, "Item": text(x.name), "Quantity": r2(x.quantity), "Unit": text(x.unit), "Unit Cost": r2(x.unitCost),
    "Line Total": r2((Number(x.quantity) || 0) * (Number(x.unitCost) || 0)), "Notes": text(x.notes),
  }));
  const compRows = (deal.comps || []).map((c, i) => ({
    "Deal ID": deal.id, "Line": i + 1, "Address": text(c.address), "Sale Date": text(c.saleDate), "Sale Price": r2(c.salePrice), "Beds": text(c.beds), "Baths": text(c.baths),
    "Sqft": text(c.sqft), "Distance (mi)": text(c.distance), "Year Built": text(c.yearBuilt), "Property Type": text(c.propertyType), "Condition": text(c.condition),
    "Source": text(c.source), "Source URL": text(c.sourceUrl), "Verification": text(c.verificationStatus || "Unverified"), "Notes": text(c.notes),
  }));
  return {
    dealId: deal.id,
    rows: { "Deal Database": dealRow, "Flip Underwriting": flipRow, "Rental Underwriting": rentalRow },
    children: { "Rehabilitation Estimates": rehabLines, "Comparable Sales": compRows },
  };
}

export function buildProfilePayload(p) {
  return { "Profile ID": p.id, "Name": text(p.name), "Market": text(p.market), "Type": text(p.type), "Method": text(p.method), "Rehab Limit": r2(p.rehabLimit), "Min ARV": r2(p.minArv),
    "Max ARV": r2(p.maxArv), "Target Profit": r2(p.profit), "Target Cap %": r2(p.cap), "Min Beds": text(p.beds), "Min Baths": text(p.baths), "Min Sqft": text(p.sqft),
    "Effective Date": text(p.effectiveDate), "Notes": text(p.notes), "Updated At": new Date().toISOString() };
}

const STATE_KEY = "res_sync_state", CFG_KEY = "res_sync_cfg";

export function createSyncClient({ storage, fetchImpl, sleep = ms => new Promise(r => setTimeout(r, ms)), timeoutMs = 20000, retries = 2 } = {}) {
  const readJson = (k, fb) => { try { const v = JSON.parse(storage.getItem(k) || "null"); return v ?? fb; } catch { return fb; } };
  const writeJson = (k, v) => { try { storage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const getConfig = () => { const c = readJson(CFG_KEY, {}); return { url: text(c.url), token: text(c.token) }; };
  const setConfig = ({ url, token }) => {
    if (!isValidEndpoint(url)) throw new Error("The URL must be your Apps Script web app address: https://script.google.com/macros/s/.../exec");
    if (String(token || "").trim().length < 20) throw new Error("The sync token looks too short. Paste the full token from the setup step.");
    if (!writeJson(CFG_KEY, { url: url.trim(), token: String(token).trim() })) throw new Error("Could not save settings in this browser.");
  };
  const clearConfig = () => { try { storage.removeItem(CFG_KEY); } catch { /* ignore */ } };
  const isConfigured = () => { const c = getConfig(); return isValidEndpoint(c.url) && c.token.length >= 20; };
  const states = () => readJson(STATE_KEY, {});
  const setState = (id, patch) => { const all = states(); all[id] = { ...(all[id] || {}), ...patch }; writeJson(STATE_KEY, all); return all[id]; };
  const getState = id => states()[id] || null;

  async function post(body) {
    const cfg = getConfig();
    if (!isConfigured()) throw Object.assign(new Error("Sync is not set up yet."), { fatal: true });
    const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
    let res;
    try {
      res = await fetchImpl(cfg.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ ...body, v: 1, token: cfg.token }), redirect: "follow", signal: ctl?.signal });
    } catch (e) {
      throw Object.assign(new Error(e?.name === "AbortError" ? "The request timed out." : "Network error: could not reach Google."), { network: true });
    } finally { if (timer) clearTimeout(timer); }
    if (!res.ok) throw Object.assign(new Error("Google returned HTTP " + res.status + "."), { network: res.status >= 500 });
    let json;
    try { json = JSON.parse(await res.text()); } catch { throw Object.assign(new Error("Unexpected reply. Check the script URL and that the web app is deployed with access set to \"Anyone\"."), { fatal: true }); }
    if (!json || json.ok !== true) throw Object.assign(new Error(String(json?.error || "The sync server rejected the request.")), { fatal: true });
    return json;
  }

  async function postWithRetry(body) {
    let last;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try { return await post(body); } catch (e) {
        last = e;
        if (!e.network || attempt === retries) break;
        await sleep(600 * (attempt + 1));
      }
    }
    throw last;
  }

  const ping = () => postWithRetry({ action: "ping" });

  async function syncDeal(deal) {
    const analysis = analyzeDeal(deal);
    if (!analysis.ok) {
      setState(deal.id, { status: "invalid", error: "Fix the inputs first: " + analysis.errors.join(" "), checkedAt: new Date().toISOString() });
      return getState(deal.id);
    }
    const payload = buildDealPayload(deal, analysis);
    const body = { action: "upsert_deal", deal: payload };
    if (JSON.stringify(body).length > MAX_PAYLOAD_CHARS) {
      setState(deal.id, { status: "failed", error: "This deal is too large to sync (too many comps or rehab lines).", checkedAt: new Date().toISOString() });
      return getState(deal.id);
    }
    const hash = hashString(JSON.stringify(payload));
    const prev = getState(deal.id);
    setState(deal.id, { status: "pending", error: "", attempts: (prev?.attempts || 0) + 1 });
    try {
      const reply = await postWithRetry(body);
      if (reply.dealId !== deal.id) throw new Error("The server confirmed a different deal ID. Nothing was marked as synced.");
      return setState(deal.id, { status: "synced", error: "", hash, action: reply.action, syncedAt: new Date().toISOString() });
    } catch (e) {
      return setState(deal.id, { status: "failed", error: e.message, failedAt: new Date().toISOString() });
    }
  }

  const needsSync = deal => { const s = getState(deal.id); return !s || s.status !== "synced" || s.hash !== hashString(JSON.stringify(buildDealPayload(deal))); };

  async function syncAll(deals) {
    const out = { synced: 0, failed: 0, invalid: 0, skipped: 0 };
    for (const d of deals) {
      if (!needsSync(d) && getState(d.id)?.status === "synced") { out.skipped++; continue; }
      const s = await syncDeal(d);
      if (s.status === "synced") out.synced++; else if (s.status === "invalid") out.invalid++; else out.failed++;
    }
    return out;
  }

  async function syncProfile(p) {
    const reply = await postWithRetry({ action: "upsert_profile", profile: buildProfilePayload(p) });
    if (reply.profileId !== p.id) throw new Error("The server confirmed a different profile ID.");
    return reply;
  }

  async function removeDeal(dealId) {
    const reply = await postWithRetry({ action: "delete_deal", dealId });
    const all = states(); delete all[dealId]; writeJson(STATE_KEY, all);
    return reply;
  }

  // Read the row back and compare it with what the calculator computes right now.
  async function verifyDeal(deal) {
    const analysis = analyzeDeal(deal);
    if (!analysis.ok) return { match: false, diffs: ["Deal inputs are invalid: " + analysis.errors.join(" ")] };
    const expected = buildDealPayload(deal, analysis).rows["Deal Database"];
    const reply = await postWithRetry({ action: "get_deal", dealId: deal.id });
    if (!reply.row) return { match: false, diffs: ["The deal was not found in the sheet."] };
    const diffs = [];
    for (const k of ["Name", "Type", "Status"]) if (String(reply.row[k] ?? "") !== String(expected[k] ?? "")) diffs.push(k + ": sheet has \"" + reply.row[k] + "\", calculator has \"" + expected[k] + "\"");
    for (const k of ["ARV", "Rehab", "Buyer Acquisition Basis", "Assignment Fee", "Seller MAO", "Asking Price", "Asking Spread", "Monthly Rent", "NOI", "Cap Rate %"]) {
      const a = reply.row[k] === "" || reply.row[k] === undefined ? "" : Number(reply.row[k]);
      const b = expected[k];
      if (a === "" && b === "") continue;
      if (a === "" || b === "" || Math.abs(a - b) > 0.01) diffs.push(k + ": sheet has " + (a === "" ? "blank" : a) + ", calculator has " + (b === "" ? "blank" : b));
    }
    return { match: diffs.length === 0, diffs };
  }

  const TYPES = new Set(["flip", "rental", "rehab"]);
  const plainObj = o => (o && typeof o === "object" && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).filter(([, v]) => ["string", "number", "boolean"].includes(typeof v))) : {});
  const sanitizeItems = a => (Array.isArray(a) ? a.slice(0, 200).map(x => ({ name: text(x?.name), quantity: Number(x?.quantity) || 0, unit: text(x?.unit), unitCost: Number(x?.unitCost) || 0, notes: text(x?.notes) })) : []);
  const sanitizeComps = a => (Array.isArray(a) ? a.slice(0, 200).map(plainObj) : []);

  // Bring back deals that exist in the sheet but not on this device.
  async function restoreMissing(localDeals) {
    const reply = await postWithRetry({ action: "list_deals" });
    const have = new Set(localDeals.map(d => d.id));
    const restored = [];
    for (const r of reply.deals || []) {
      if (!r || have.has(r.dealId) || !/^[A-Za-z0-9-]{8,64}$/.test(String(r.dealId))) continue;
      let snap; try { snap = JSON.parse(r.formJson); } catch { continue; }
      if (!snap || typeof snap !== "object" || !TYPES.has(snap.type)) continue;
      restored.push({ id: r.dealId, name: text(snap.name || r.name) || "Restored deal", type: snap.type, savedAt: text(snap.savedAt || r.updatedAt), updatedAt: text(r.updatedAt), form: plainObj(snap.form), rehab: sanitizeItems(snap.rehab), comps: sanitizeComps(snap.comps), restoredFromSheet: true, partial: !!snap.partial });
    }
    return restored;
  }

  return { getConfig, setConfig, clearConfig, isConfigured, getState, ping, syncDeal, syncAll, syncProfile, removeDeal, verifyDeal, restoreMissing, needsSync };
}
