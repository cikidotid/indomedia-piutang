import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

function loadAppContext() {
  const code = fs.readFileSync(path.resolve("app.js"), "utf8");
  const noop = () => {};
  const ctx = {
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Map,
    Set,
    Intl,
    encodeURIComponent,
    setTimeout,
    clearTimeout,
    window: { supabase: null, open: noop, location: { origin: "http://localhost" } },
    document: {
      documentElement: { getAttribute: () => "light", setAttribute: noop },
      getElementById: () => ({ innerHTML: "", textContent: "", classList: { add: noop, remove: noop } }),
      addEventListener: noop,
      querySelector: () => null,
      querySelectorAll: () => []
    },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    location: { origin: "http://localhost" }
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx, { filename: "app.js" });
  return ctx;
}

const app = loadAppContext();

test("localDateStr formats local YYYY-MM-DD", () => {
  assert.equal(app.localDateStr(new Date(2026, 0, 5)), "2026-01-05");
  assert.equal(app.localDateStr(new Date(2026, 11, 10)), "2026-12-10");
});

test("formatWaPhone normalizes Indonesian numbers to 62...", () => {
  assert.equal(app.formatWaPhone("0812-3456-7890"), "6281234567890");
  assert.equal(app.formatWaPhone("+62 812 3456 7890"), "6281234567890");
  assert.equal(app.formatWaPhone("81234567890"), "6281234567890");
  assert.equal(app.formatWaPhone(""), "");
  assert.equal(app.formatWaPhone("12345"), "");
});

test("agingDays calculates overdue days for unpaid tx and 0 for paid", () => {
  const d = new Date();
  d.setDate(d.getDate() - 20);
  const twentyDaysAgo = app.localDateStr(d);
  assert.equal(app.agingDays({ id: "T1", date: twentyDaysAgo, balanceApi: 500000, items: [] }), 20);
  assert.equal(app.agingDays({ id: "T2", date: twentyDaysAgo, balanceApi: 0, items: [] }), 0);
});

test("matchPeriod filters ALL, TODAY, THIS_MONTH, and LAST_MONTH", () => {
  const now = new Date();
  const today = app.localDateStr(now);
  const lastMonthDate = app.localDateStr(new Date(now.getFullYear(), now.getMonth() - 1, 15));
  assert.equal(app.matchPeriod(today, "ALL"), true);
  assert.equal(app.matchPeriod(today, "TODAY"), true);
  assert.equal(app.matchPeriod(lastMonthDate, "TODAY"), false);
  assert.equal(app.matchPeriod(today, "THIS_MONTH"), true);
  assert.equal(app.matchPeriod(lastMonthDate, "LAST_MONTH"), true);
  assert.equal(app.matchPeriod(today, "LAST_MONTH"), false);
});

test("nextInvoice increments from max suffix even when earlier invoices are deleted", () => {
  const today = app.localDateStr();
  const ymd = today.replaceAll("-", "");
  vm.runInContext(
    `data.tx = [
      { id: "1", date: "${today}", invoice: "INV-${ymd}-001", items: [] },
      { id: "2", date: "${today}", invoice: "INV-${ymd}-005", items: [] }
    ];`,
    app
  );
  assert.equal(app.nextInvoice(), `INV-${ymd}-006`);
});

test("clientPaymentRows allocates FIFO from oldest invoice to newest", () => {
  vm.runInContext(
    `data.payments = [];
    data.tx = [
      { id: "NEW", client: "C1", date: "2026-12-05", invoice: "INV-20261205-001", items: [{ qty: 1, price: 300000, discount: 0 }] },
      { id: "OLD", client: "C1", date: "2026-12-01", invoice: "INV-20261201-001", items: [{ qty: 1, price: 200000, discount: 0 }] },
      { id: "MID", client: "C1", date: "2026-12-03", invoice: "INV-20261203-001", items: [{ qty: 1, price: 150000, discount: 0 }] }
    ];`,
    app
  );
  const rows = app.clientPaymentRows("C1", 280000);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].t.id, "OLD");
  assert.equal(rows[0].alloc, 200000);
  assert.equal(rows[1].t.id, "MID");
  assert.equal(rows[1].alloc, 80000);
  assert.equal(rows[2].t.id, "NEW");
  assert.equal(rows[2].alloc, 0);
});
