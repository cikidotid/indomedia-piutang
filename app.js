/* =========================
 * SUPABASE CONFIGURATION
 * ========================= */
const PREVIEW_NO_LOGIN = false;
const SUPABASE_URL = "https://slmwnzvusdbbceocvedm.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_FPqI1h-YLgLK1Sir6Y9ZPA_BeetRIQr";
const SUPABASE_ENABLED = SUPABASE_URL.startsWith("https://") && SUPABASE_ANON_KEY.length > 20;
const sb = SUPABASE_ENABLED && window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
let apiDashboard = null;
let apiLoading = false;
let apiError = "";

function mapClient(c) { return { id: String(c.client_id || ""), name: String(c.nama_client || ""), pic: String(c.pic || ""), phone: String(c.no_hp || ""), address: String(c.alamat || ""), active: String(c.status || "").toLowerCase() === "aktif", status: c.status || "", sheet: "" }; }
function mapTrx(t) { return { id: String(t.trx_id || ""), client: String(t.client_id || ""), date: String(t.tanggal || "").slice(0, 10), invoice: String(t.no_invoice || t.trx_id || ""), note: String(t.keterangan || ""), account: t.rekening_id || "", createdBy: String(t.created_by || ""), items: Array.isArray(t.items) ? t.items : [], totalApi: Number(t.total) || 0, paidApi: Number(t.dibayar) || 0, balanceApi: Number(t.sisa) || 0, statusApi: String(t.status || "") }; }
function mapDetail(d) { return { name: String(d.barang_jasa || ""), spec: String(d.spesifikasi || ""), qty: Number(d.qty) || 0, unit: String(d.satuan || ""), price: Number(d.harga) || 0, discount: Number(d.diskon) || 0 }; }
function mapPayment(p) { return { id: String(p.payment_id || ""), trx: String(p.trx_id || ""), date: String(p.tanggal || "").slice(0, 10), amount: Number(p.nominal) || 0, method: String(p.metode || ""), account: String(p.rekening_id || ""), proof: String(p.bukti || ""), note: String(p.keterangan || ""), type: String(p.jenis || "Pembayaran"), by: String(p.created_by || "") }; }
function mapAccount(a) { return { id: String(a.rekening_id || ""), bank: String(a.bank || ""), number: String(a.nomor_rekening || ""), owner: String(a.nama_pemilik || ""), status: String(a.status || "") }; }
function mapProduct(p) { return { id: String(p.product_id || ""), name: String(p.nama || ""), unit: String(p.satuan || ""), cat: String(p.kategori || ""), price: Number(p.harga_default) || 0 }; }
function mapUser(u) { return { id: String(u.user_id || ""), username: String(u.username || ""), email: String(u.email || ""), name: String(u.nama || ""), role: String(u.role || "user"), status: String(u.status || "Aktif") }; }
function userDisplayName(id) { const key = String(id || ""); if (!key) return "-"; const u = (data.users || []).find((x) => x.id === key || x.username === key); if (u) return u.name || u.username || key; if (key === "TEST-ADMIN") return "Admin"; return key; }
function makeId() { if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID(); return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0, v = c === "x" ? r : (r & 3) | 8; return v.toString(16); }); }

async function sbq(q, label) { const { data, error } = await q; if (error) throw new Error((label ? label + ": " : "") + error.message); return data || []; }
async function loadFromApi(silent = false, skipRender = false) {
  if (!SUPABASE_ENABLED || !sb) { toast("Isi SUPABASE_URL dan ANON KEY dulu", { type: "error" }); return; }
  apiLoading = true;
  apiError = "";
  if (!data.tx.length && !silent && !skipRender) render();
  try {
    const [clients, txv, details, pays, accounts, products, users] = await Promise.all([
      sbq(sb.from("clients").select("*").order("nama_client"), "Client"),
      sbq(sb.from("v_transactions").select("*").order("tanggal", { ascending: false }), "Transaksi"),
      sbq(sb.from("transaction_details").select("*"), "Detail"),
      sbq(sb.from("payments").select("*").order("tanggal", { ascending: false }), "Pembayaran"),
      sbq(sb.from("accounts").select("*").order("bank"), "Rekening"),
      sbq(sb.from("products").select("*").order("nama"), "Produk"),
      sbq(sb.from("users").select("*").order("nama"), "User")
    ]);
    data.clients = clients.map(mapClient); data.accounts = accounts.map(mapAccount); data.products = products.map(mapProduct); data.users = users.map(mapUser); data.payments = pays.map(mapPayment);
    const grouped = new Map();
    details.forEach((d) => { const k = d.trx_id; (grouped.get(k) || grouped.set(k, []).get(k)).push(mapDetail(d)); });
    data.tx = txv.map((t) => mapTrx({ ...t, items: grouped.get(t.trx_id) || [] }));
    const total = data.tx.reduce((a, t) => a + t.totalApi, 0), paid = data.tx.reduce((a, t) => a + t.paidApi, 0);
    apiDashboard = {
      summary: { total_piutang: total, total_pembayaran: paid, sisa_piutang: Math.max(total - paid, 0), total_client: data.clients.filter((c) => c.active).length },
      recent_transactions: data.tx.slice(0, 5),
      largest_receivables: data.clients.map((c) => ({ client_id: c.id, nama_client: c.name, pic: c.pic, sisa_piutang: data.tx.filter((t) => t.client === c.id).reduce((a, t) => a + t.balanceApi, 0) })).filter((x) => x.sisa_piutang > 0).sort((a, b) => b.sisa_piutang - a.sisa_piutang).slice(0, 5)
    };
    if (!skipRender) render();
  } catch (e) { console.error(e); apiError = e.message || "Gagal memuat data."; if (!skipRender) render(); toast("Gagal memuat data: " + apiError, { type: "error" }); }
  finally { apiLoading = false; }
}

async function saveToSupabaseTransaction(obj) {
  const trxId = obj.id || makeId(), invoice = obj.invoice || nextInvoice(), total = obj.items.reduce((a, i) => a + i.qty * i.price * (1 - (i.discount || 0) / 100), 0);
  if (obj.id) {
    const { data: cur, error: ce } = await sb.from("transactions").select("trx_id,client_id,tanggal,no_invoice,keterangan,rekening_id,created_by").eq("trx_id", trxId).single(); if (ce) throw ce;
    const { data: pay, error: pe } = await sb.from("v_transactions").select("dibayar").eq("trx_id", trxId).single(); if (pe) throw pe;
    const paid = Number(pay?.dibayar || 0);
    if (total < paid) throw new Error(`Total baru ${money(total)} lebih kecil dari pembayaran yang sudah masuk ${money(paid)}.`);
    const { error: ue } = await sb.from("transactions").update({ client_id: obj.client, tanggal: obj.date, keterangan: obj.note, rekening_id: obj.account }).eq("trx_id", trxId); if (ue) throw ue;
    const { data: oldDetails, error: de } = await sb.from("transaction_details").select("detail_id,trx_id,barang_jasa,spesifikasi,qty,satuan,harga,diskon").eq("trx_id", trxId); if (de) throw de;
    const { error: delErr } = await sb.from("transaction_details").delete().eq("trx_id", trxId);
    if (delErr) { await sb.from("transactions").update({ client_id: cur.client_id, tanggal: cur.tanggal, keterangan: cur.keterangan, rekening_id: cur.rekening_id }).eq("trx_id", trxId); throw delErr; }
    const rows = obj.items.map((i) => ({ detail_id: makeId(), trx_id: trxId, barang_jasa: i.name, spesifikasi: i.spec, qty: i.qty, satuan: i.unit, harga: i.price, diskon: i.discount || 0 }));
    const { error: ie } = await sb.from("transaction_details").insert(rows);
    if (ie) { await sb.from("transaction_details").delete().eq("trx_id", trxId); if (oldDetails?.length) await sb.from("transaction_details").insert(oldDetails); await sb.from("transactions").update({ client_id: cur.client_id, tanggal: cur.tanggal, keterangan: cur.keterangan, rekening_id: cur.rekening_id }).eq("trx_id", trxId); throw ie; }
    return { trxId, invoice, total, edited: true };
  }
  const { error: e1 } = await sb.from("transactions").insert({ trx_id: trxId, client_id: obj.client, tanggal: obj.date, no_invoice: invoice, keterangan: obj.note, rekening_id: obj.account, created_by: session.id }); if (e1) throw e1;
  const rows = obj.items.map((i) => ({ detail_id: makeId(), trx_id: trxId, barang_jasa: i.name, spesifikasi: i.spec, qty: i.qty, satuan: i.unit, harga: i.price, diskon: i.discount || 0 }));
  const { error: e2 } = await sb.from("transaction_details").insert(rows);
  if (e2) { await sb.from("transactions").delete().eq("trx_id", trxId); throw e2; }
  return { trxId, invoice, total, edited: false };
}

async function savePaymentToSupabase(t, amt, method, type, note) {
  const { data: rows, error } = await sb.from("v_transactions").select("sisa").eq("trx_id", t.id).single(); if (error) throw error;
  const sisa = Number(rows.sisa || 0);
  if (type !== "DP / Uang Muka" && amt > sisa) throw new Error("Nominal melebihi sisa piutang.");
  if (type === "Pelunasan" && amt !== sisa) throw new Error("Pelunasan harus sama dengan sisa piutang: " + money(sisa));
  const paymentId = makeId(); let proofPath = "";
  const file = document.getElementById("pproof")?.files?.[0];
  if (method === "Transfer" && file) {
    if (file.size > 3 * 1024 * 1024) throw new Error("Bukti maksimal 3 MB.");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    proofPath = `${t.id}/${paymentId}-${safeName}`;
    const { error: upErr } = await sb.storage.from("bukti-pembayaran").upload(proofPath, file, { upsert: false, contentType: file.type || undefined });
    if (upErr) throw new Error("Upload bukti gagal: " + upErr.message);
  }
  const rekeningId = method === "Transfer" ? (document.getElementById("prekening")?.value || "") : "";
  if (method === "Transfer" && !rekeningId) throw new Error("Rekening tujuan wajib dipilih untuk pembayaran Transfer.");
  const oldAccount = t.account || "";
  if (method === "Transfer" && rekeningId) {
    const { error: te } = await sb.from("transactions").update({ rekening_id: rekeningId }).eq("trx_id", t.id);
    if (te) { if (proofPath) await sb.storage.from("bukti-pembayaran").remove([proofPath]); throw te; }
  }
  const { error: e } = await sb.from("payments").insert({ payment_id: paymentId, trx_id: t.id, tanggal: document.getElementById("pdate").value, nominal: amt, metode: method, jenis: type, rekening_id: rekeningId || null, bukti: proofPath, keterangan: note, created_by: session.id });
  if (e) { if (method === "Transfer" && rekeningId) await sb.from("transactions").update({ rekening_id: oldAccount || null }).eq("trx_id", t.id); if (proofPath) await sb.storage.from("bukti-pembayaran").remove([proofPath]); throw e; }
}

async function uploadProof(paymentId, trxId) {
  const input = document.createElement("input"); input.type = "file"; input.accept = ".jpg,.jpeg,.png,.pdf";
  input.onchange = async () => {
    const file = input.files?.[0]; if (!file) return;
    if (file.size > 3 * 1024 * 1024) return toast("Bukti maksimal 3 MB.", { type: "error" });
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_"), path = `${trxId}/${paymentId}-${safeName}`;
      const { error: upErr } = await sb.storage.from("bukti-pembayaran").upload(path, file, { upsert: false, contentType: file.type || undefined }); if (upErr) throw upErr;
      const { error: e } = await sb.from("payments").update({ bukti: path }).eq("payment_id", paymentId);
      if (e) { await sb.storage.from("bukti-pembayaran").remove([path]); throw e; }
      await loadFromApi(true); state.detailTab = "pay"; state.modal = "trx"; state.trxId = trxId; render(); toast("Bukti transfer tersimpan", { type: "success" });
    } catch (e) { toast("Gagal upload bukti: " + e.message, { type: "error" }); }
  }; input.click();
}

async function viewProof(path) {
  if (!path) return toast("Bukti transfer belum diunggah.", { type: "info" });
  if (/^https?:\/\//i.test(path)) { window.open(path, "_blank", "noopener,noreferrer"); return; }
  const popup = window.open("about:blank", "_blank");
  try {
    const { data, error } = await sb.storage.from("bukti-pembayaran").createSignedUrl(path, 300); if (error) throw error;
    if (!data?.signedUrl) throw new Error("Signed URL tidak tersedia.");
    if (popup) popup.location.href = data.signedUrl; else window.location.href = data.signedUrl;
  } catch (e) { if (popup) popup.close(); toast("Gagal membuka bukti: " + e.message, { type: "error" }); }
}

/* =========================
 * STATE & HELPERS
 * ========================= */
let data = { users: [], accounts: [], clients: [], tx: [], payments: [], products: [] };
let session = null;
let authUser = null;
let state = {
  page: "dashboard", clientId: null, clientEditId: null, trxId: null, modal: null,
  editId: null, productEditId: null, detailTab: "detail", dashboardRange: "14",
  trxFilter: "ALL", clientFilter: "ALL", payFilter: "ALL", payPeriod: "ALL", dashQuery: "", notifOpen: false, userMenuOpen: false, mobileSearchOpen: false,
  clientPaymentClientId: null, clientPaymentAmount: "", printTrxId: null, recapStatus: "BELUM"
};

const rupiah = (n) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n || 0);
const money = (n) => rupiah(n).replace("Rp", "Rp ");
function moneyHtml(n) {
  const val = Number(n) || 0;
  const neg = val < 0 ? "-" : "";
  const numStr = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(Math.abs(val)));
  return `<span class="money">${neg}<i>Rp</i>${numStr}</span>`;
}
const fmtDate = (s) => s ? new Date(s + "T00:00:00").toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) : "-";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#039;" }[m]));
const clientById = (id) => data.clients.find((c) => c.id === id);
const txById = (id) => data.tx.find((t) => t.id === id);
const totalTx = (t) => (t.items || []).length ? t.items.reduce((a, i) => a + i.qty * i.price * (1 - (i.discount || 0) / 100), 0) : (t.totalApi || 0);
const paidTx = (id) => data.payments.filter((p) => p.trx === id).reduce((a, p) => a + Number(p.amount || 0), 0);
const balanceTx = (t) => Math.max(0, totalTx(t) - paidTx(t.id));
const statusTx = (t) => balanceTx(t) <= 0 ? "LUNAS" : paidTx(t.id) > 0 ? "DIBAYAR SEBAGIAN" : "BELUM BAYAR";
function toast(msg, opts = {}) {
  const e = document.getElementById("toast");
  if (!e) return;
  const type = (opts && (opts.type === "success" || opts.type === "error" || opts.type === "info")) ? opts.type : "info";
  const icons = {
    success: '<svg class="uiico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/></svg>',
    error: '<svg class="uiico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16.5h.01"/></svg>',
    info: '<svg class="uiico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>'
  };
  const amtHtml = (opts && opts.amount !== undefined && opts.amount !== null && opts.amount !== "")
    ? `<div class="toast-amount">${typeof opts.amount === "number" ? moneyHtml(opts.amount) : esc(opts.amount)}</div>`
    : "";
  const subHtml = opts && opts.sub ? `<div class="toast-sub">${esc(opts.sub)}</div>` : "";
  e.innerHTML = `<div class="toast-ico">${icons[type]}</div><div class="toast-body"><div class="toast-title">${esc(msg)}</div>${amtHtml}${subHtml}</div>`;
  e.className = `toast show is-${type}`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => e.classList.remove("show"), type === "error" ? 6000 : 4000);
}
function moneyCompact(n) { n = Number(n) || 0; if (n >= 1e9) return (n / 1e9).toFixed(1) + " M"; if (n >= 1e6) return (n / 1e6).toFixed(1) + " jt"; if (n >= 1e3) return (n / 1e3).toFixed(0) + " rb"; return String(Math.round(n)); }
function badge(t) { const c = t === "LUNAS" ? "green" : (t === "DIBAYAR SEBAGIAN" || t === "SEBAGIAN DIBAYAR") ? "orange" : "red"; return `<span class="badge ${c}">${esc(t)}</span>`; }
function clientInitials(name) {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  const skip = new Set(["PT", "CV", "UD", "TOKO", "TB", "PD", "FA"]);
  const meaningful = words.length > 1 && skip.has(words[0].toUpperCase().replace(/\./g, "")) ? words.slice(1) : words;
  if (!meaningful.length) return "?";
  if (meaningful.length === 1) return meaningful[0].slice(0, 2).toUpperCase();
  return (meaningful[0][0] + meaningful[1][0]).toUpperCase();
}
function clientAvatarHtml(c) { return `<span class="history-avatar">${esc(clientInitials(c?.name || c || "?"))}</span>`; }
function agingDays(t) {
  if (!t || (t.balanceApi ?? balanceTx(t)) <= 0 || !t.date) return 0;
  const txD = new Date(String(t.date).slice(0, 10) + "T00:00:00");
  if (isNaN(txD.getTime())) return 0;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.floor((today - txD) / 86400000));
}
function agingBadgeHtml(t) {
  const d = agingDays(t);
  if (d > 30) return `<span class="badge red" title="Umur piutang ${d} hari">${d} hr</span>`;
  if (d > 14) return `<span class="badge orange" title="Umur piutang ${d} hari">${d} hr</span>`;
  return "";
}
function overdueTxList() {
  return [...data.tx].filter((t) => agingDays(t) > 14).sort((a, b) => agingDays(b) - agingDays(a));
}
function formatWaPhone(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  else if (!digits.startsWith("62")) digits = "62" + digits;
  return digits.length >= 10 ? digits : "";
}
function buildActiveBankText() {
  const accs = (data.accounts || []).filter((a) => String(a.status || "").toLowerCase() === "aktif");
  if (!accs.length) return "";
  return "\n\nRekening Pembayaran:\n" + accs.map((a) => `- ${a.bank} ${a.number} (a.n. ${a.owner})`).join("\n");
}
function tagihWaClient(clientId) {
  const c = clientById(clientId);
  if (!c) return toast("Client tidak ditemukan.", { type: "error" });
  const wa = formatWaPhone(c.phone);
  if (!wa) return toast("Nomor HP client belum diisi atau tidak valid.", { type: "error" });
  const unpaid = data.tx.filter((t) => t.client === clientId && (t.balanceApi ?? balanceTx(t)) > 0).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!unpaid.length) return toast("Tidak ada piutang yang belum lunas untuk client ini.", { type: "info" });
  const totalSisa = unpaid.reduce((a, t) => a + (t.balanceApi ?? balanceTx(t)), 0);
  const sapa = c.pic ? `${c.pic} (${c.name})` : c.name;
  const lines = unpaid.map((t) => `- ${t.invoice} (${fmtDate(t.date)}): ${money(t.balanceApi ?? balanceTx(t))}`).join("\n");
  const msg = `Halo ${sapa},\n\nBerikut pengingat rincian piutang yang belum lunas di INDOMEDIA:\n${lines}\n\nTotal Sisa Piutang: *${money(totalSisa)}*${buildActiveBankText()}\n\nMohon konfirmasi jika sudah melakukan pembayaran. Terima kasih.`;
  window.open(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
}
function tagihWaTrx(trxId) {
  const t = txById(trxId), c = t ? clientById(t.client) : null;
  if (!t || !c) return toast("Data transaksi/client tidak ditemukan.", { type: "error" });
  const wa = formatWaPhone(c.phone);
  if (!wa) return toast("Nomor HP client belum diisi atau tidak valid.", { type: "error" });
  const sisa = t.balanceApi ?? balanceTx(t);
  if (sisa <= 0) return toast("Transaksi ini sudah lunas.", { type: "info" });
  const sapa = c.pic ? `${c.pic} (${c.name})` : c.name;
  const msg = `Halo ${sapa},\n\nBerikut pengingat tagihan INDOMEDIA:\n- No. Invoice: *${t.invoice}*\n- Tanggal: ${fmtDate(t.date)}\n- Sisa Piutang: *${money(sisa)}*${buildActiveBankText()}\n\nMohon konfirmasi jika sudah melakukan pembayaran. Terima kasih.`;
  window.open(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
}
function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function matchPeriod(dateStr, period) {
  if (!period || period === "ALL") return true;
  const s = String(dateStr || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth() + 1, d = now.getDate();
  const todayStr = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  if (period === "TODAY") return s === todayStr;
  const thisMonth = `${y}-${String(m).padStart(2, "0")}`;
  if (period === "THIS_MONTH") return s.startsWith(thisMonth);
  if (period === "LAST_MONTH") {
    const lm = new Date(y, m - 2, 1);
    const lastMonth = `${lm.getFullYear()}-${String(lm.getMonth() + 1).padStart(2, "0")}`;
    return s.startsWith(lastMonth);
  }
  return true;
}
function exportCsv(filename, headers, rows) {
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "\uFEFF" + [headers.map(q).join(","), ...rows.map((r) => r.map(q).join(","))].join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("CSV berhasil diunduh", { type: "success", sub: filename });
}

/* =========================
 * THEME
 * ========================= */
function uiIcon(name) {
  const paths = {
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    collapse: '<path d="m15 18-6-6 6-6"/>',
    expand: '<path d="m9 18 6-6-6-6"/>',
    printer: '<path d="M6 9V3h12v6"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a13 13 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.5 13.5 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/>',
    upload: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
    wa: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
    fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h6"/>',
    receipt: '<path d="M4 3v18l2.5-1.5L9 21l3-1.5L15 21l2.5-1.5L20 21V3l-2.5 1.5L15 3l-3 1.5L9 3 6.5 4.5Z"/><path d="M8 9h8M8 13h8M8 17h5"/>'
  };
  return `<svg class="uiico" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ""}</svg>`;
}
function animateKpiNumbers() {
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const t = totals();
  const targets = [
    { val: t.total, fmt: moneyHtml, html: true },
    { val: t.paid, fmt: moneyHtml, html: true },
    { val: t.balance, fmt: moneyHtml, html: true },
    { val: t.clients, fmt: (n) => String(Math.round(n)), html: false }
  ];
  const els = document.querySelectorAll(".fiscalis-kpis .fkpi-value");
  if (!els.length) return;
  const dur = 950, start = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - start) / dur);
    const ease = 1 - Math.pow(1 - p, 3);
    els.forEach((el, i) => {
      const cfg = targets[i];
      if (!cfg) return;
      if (cfg.html) el.innerHTML = cfg.fmt(cfg.val * ease);
      else el.textContent = cfg.fmt(cfg.val * ease);
    });
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function applyThemeSmooth(next, evt) {
  const target = next === "dark" ? "dark" : "light";
  if (getTheme() === target) return;
  const rootEl = document.documentElement;
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const apply = () => {
    rootEl.setAttribute("data-theme", target);
    try { localStorage.setItem("indomedia_theme", target); } catch (e) {}
    updateThemeButton();
  };
  if (!reduced && typeof document.startViewTransition === "function") {
    const btn = evt?.currentTarget || document.getElementById("themeBtn") || document.querySelector(".sb-theme-switch");
    const rect = btn ? btn.getBoundingClientRect() : null;
    const x = (evt && typeof evt.clientX === "number" && evt.clientX > 0) ? evt.clientX : (rect ? rect.left + rect.width / 2 : window.innerWidth - 36);
    const y = (evt && typeof evt.clientY === "number" && evt.clientY > 0) ? evt.clientY : (rect ? rect.top + rect.height / 2 : 36);
    const endRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    try {
      const vt = document.startViewTransition(apply);
      vt.ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`] },
          { duration: 560, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" }
        );
      }).catch(() => {});
      return;
    } catch (_) {}
  }
  if (!reduced) {
    rootEl.classList.add("theme-switching");
    clearTimeout(applyThemeSmooth._t);
    applyThemeSmooth._t = setTimeout(() => rootEl.classList.remove("theme-switching"), 420);
  }
  apply();
}
function setTheme(next, evt) { applyThemeSmooth(next, evt); }
function isSidebarCollapsed() { return document.documentElement.getAttribute("data-sidebar") === "collapsed"; }
function toggleSidebar() {
  const next = isSidebarCollapsed() ? "expanded" : "collapsed";
  document.documentElement.setAttribute("data-sidebar", next);
  try { localStorage.setItem("indomedia_sidebar", next); } catch (e) {}
  const btn = document.getElementById("sidebarToggleBtn");
  if (btn) {
    btn.innerHTML = uiIcon(next === "collapsed" ? "expand" : "collapse");
    btn.setAttribute("aria-label", next === "collapsed" ? "Perbesar sidebar" : "Perkecil sidebar");
  }
}
function getTheme() { return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light"; }
function toggleTheme(evt) { applyThemeSmooth(getTheme() === "dark" ? "light" : "dark", evt); }
function themeButtonHtml() { const dark = getTheme() === "dark"; return `<button type="button" class="theme-btn" id="themeBtn" onclick="toggleTheme(event)" aria-label="${dark ? "Ganti ke mode terang" : "Ganti ke mode gelap"}" title="Ganti tema Terang / Gelap">${uiIcon(dark ? "sun" : "moon")}<span class="mode-label">${dark ? "Terang" : "Gelap"}</span></button>`; }
function updateThemeButton() {
  const dark = getTheme() === "dark", tb = document.getElementById("themeBtn");
  if (tb) { tb.setAttribute("aria-label", dark ? "Ganti ke mode terang" : "Ganti ke mode gelap"); tb.innerHTML = `${uiIcon(dark ? "sun" : "moon")}<span class="mode-label">${dark ? "Terang" : "Gelap"}</span>`; }
  document.querySelectorAll(".sb-theme-opt").forEach((btn, idx) => {
    btn.classList.toggle("active", idx === (dark ? 1 : 0));
  });
}

/* =========================
 * ICONS & ILLUSTRATIONS
 * ========================= */
function navIcon(name) {
  const paths = {
    dashboard: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-6h5v6"/>',
    clients: '<circle cx="12" cy="8" r="3"/><path d="M5 21c.7-3.6 3.1-5.5 7-5.5s6.3 1.9 7 5.5"/>',
    transactions: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/>',
    payments: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M7 15h4"/>',
    products: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
    accounts: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3.5 21c.6-3.5 2.4-5.5 5.5-5.5s4.9 2 5.5 5.5"/><path d="M16 4.5a3 3 0 0 1 0 5.8M16.5 15.8c2.4.5 3.8 2.2 4.3 5.2"/>'
  };
  return `<svg class="navico" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ""}</svg>`;
}
function dashIcon(name) {
  const p = {
    piutang: '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8 8h8M8 12h5M8 16h4"/>',
    pembayaran: '<path d="M5 7h14a2 2 0 0 1 2 2v8H3V9a2 2 0 0 1 2-2Z"/><path d="M3 11h18M7 15h4"/>',
    sisa: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M9 12h6"/>',
    client: '<circle cx="9" cy="8" r="3"/><path d="M3.5 20c.6-3.5 2.4-5.5 5.5-5.5s4.9 2 5.5 5.5"/><path d="M16 11a3 3 0 0 0 0-6M16.5 15.5c2.4.5 3.8 2 4.3 4.5"/>'
  };
  return `<svg class="dashico" viewBox="0 0 24 24" aria-hidden="true">${p[name] || ""}</svg>`;
}
function productIllustration(cat = "", name = "") {
  const k = (cat + " " + name).toLowerCase();
  if (k.includes("banner") || k.includes("outdoor") || k.includes("spanduk")) return `<svg width="78" height="64" viewBox="0 0 80 64" fill="none"><rect x="10" y="10" width="60" height="38" rx="6" fill="#ed0b68" fill-opacity=".14" stroke="#ed0b68" stroke-width="2"/><path d="M18 36l11-11 9 8 12-13 12 16" stroke="#ed0b68" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="25" cy="20" r="3.5" fill="#ed0b68"/><path d="M16 54h48" stroke="#ed0b68" stroke-width="2" stroke-linecap="round"/></svg>`;
  if (k.includes("sticker")) return `<svg width="78" height="64" viewBox="0 0 80 64" fill="none"><rect x="18" y="10" width="44" height="44" rx="12" fill="#ed0b68" fill-opacity=".14" stroke="#ed0b68" stroke-width="2"/><path d="M46 54V42a4 4 0 0 1 4-4h12L46 54Z" fill="#ed0b68" fill-opacity=".35" stroke="#ed0b68" stroke-width="1.8" stroke-linejoin="round"/><path d="M29 28h22M29 36h12" stroke="#ed0b68" stroke-width="2.2" stroke-linecap="round"/></svg>`;
  if (k.includes("brosur") || k.includes("offset")) return `<svg width="78" height="64" viewBox="0 0 80 64" fill="none"><path d="M16 14l16-4v40l-16 4V14ZM32 10l16 4v40l-16-4V10ZM48 14l16-4v40l-16 4V14Z" fill="#ed0b68" fill-opacity=".12" stroke="#ed0b68" stroke-width="2" stroke-linejoin="round"/><path d="M21 23h6M37 23h6M53 23h6" stroke="#ed0b68" stroke-width="2" stroke-linecap="round"/></svg>`;
  if (k.includes("kartu")) return `<svg width="78" height="64" viewBox="0 0 80 64" fill="none"><rect x="14" y="16" width="52" height="32" rx="6" fill="#ed0b68" fill-opacity=".14" stroke="#ed0b68" stroke-width="2"/><circle cx="27" cy="30" r="5" fill="#ed0b68" fill-opacity=".4"/><path d="M37 27h20M37 34h14" stroke="#ed0b68" stroke-width="2.2" stroke-linecap="round"/></svg>`;
  return `<svg width="78" height="64" viewBox="0 0 80 64" fill="none"><path d="M40 10l22 12v20L40 54 18 42V22L40 10Z" fill="#ed0b68" fill-opacity=".14" stroke="#ed0b68" stroke-width="2" stroke-linejoin="round"/><path d="M18 22l22 12 22-12M40 34v20" stroke="#ed0b68" stroke-width="2"/></svg>`;
}

/* =========================
 * SHELL & NAVIGATION
 * ========================= */
function render() {
  if (!session) { renderLogin(); return; }
  const root = document.getElementById("root");
  const groups = [
    { label: "Ringkasan", items: [["dashboard", "Dashboard"], ["clients", "Client"], ["transactions", "Transaksi"]] },
    { label: "Manajemen", items: [["payments", "Pembayaran"], ["products", "Produk / Jasa"], ["accounts", "Rekening"]] },
    ...(session.role === "admin" ? [{ label: "Sistem", items: [["users", "User"]] }] : [])
  ];
  const allNav = groups.flatMap((g) => g.items);
  const weeklyCount = weeklyNewTx().length;
  const initial = (session.name || "U").trim().charAt(0).toUpperCase();
  const roleShort = session.role === "admin" ? "ADM" : "USR";

  const dark = getTheme() === "dark";
  const emailDisplay = session.email || authUser?.email || `${session.username || "admin"}@indomedia.id`;
  const headingText = state.page === "dashboard" ? `Halo, ${esc(session.name)}` : pageTitle();

  root.innerHTML = `<div class="app">
    <aside class="sidebar">
      <div class="sidebar-head">
        <div class="brand"><div class="brandmark"><img src="assets/logo.webp" alt="INDOMEDIA" width="38" height="38"></div><div><strong>INDOMEDIA</strong><small>PIUTANG</small></div></div>
        <button type="button" id="sidebarToggleBtn" class="sidebar-toggle" onclick="toggleSidebar()" aria-label="${isSidebarCollapsed() ? "Perbesar sidebar" : "Perkecil sidebar"}" title="Perkecil / Perbesar Menu">${uiIcon(isSidebarCollapsed() ? "expand" : "collapse")}</button>
      </div>
      ${groups.map((g) => `<div class="nav-group-label">${g.label}</div><nav class="nav">${g.items.map((n) => `<button type="button" class="${state.page === n[0] ? "active" : ""}" title="${n[1]}" onclick="go('${n[0]}')">${navIcon(n[0])}<span>${n[1]}</span></button>`).join("")}</nav>`).join("")}
      <div class="sidebar-footer">
        <button type="button" class="sb-foot-btn logout" title="Keluar" onclick="logout()">${uiIcon("logout")}<span>Keluar</span></button>
        <div class="sb-theme-switch" role="group" aria-label="Pilih Tema">
          <button type="button" class="sb-theme-opt ${!dark ? "active" : ""}" onclick="setTheme('light', event)" aria-label="Mode Terang" title="Mode Terang">${uiIcon("sun")}<span>Terang</span></button>
          <button type="button" class="sb-theme-opt ${dark ? "active" : ""}" onclick="setTheme('dark', event)" aria-label="Mode Gelap" title="Mode Gelap">${uiIcon("moon")}<span>Gelap</span></button>
        </div>
      </div>
    </aside>
    <main class="main">
      <header class="topbar">
        <div class="mobile-brand"><div class="brandmark"><img src="assets/logo.webp" alt="INDOMEDIA" width="32" height="32"></div><div><strong style="display:block;font-size:13px">INDOMEDIA</strong><small style="display:block;font-size:8px;color:var(--brand-text);font-weight:700;letter-spacing:1.4px">PIUTANG</small></div></div>
        <div class="topbar-title"><h1>${headingText}</h1><p>${pageSubtitle()}</p></div>
        <div class="topbar-right">
          <div class="top-search-wrap">
            <span class="top-search-ico">${uiIcon("search")}</span>
            <input class="top-search-input" value="${esc(state.dashQuery)}" placeholder="Cari client / invoice..." oninput="state.dashQuery=this.value;state.notifOpen=false;state.userMenuOpen=false;document.getElementById('dashSearchPop').innerHTML=dashSearchPopoverHtml()">
            <div id="dashSearchPop">${dashSearchPopoverHtml()}</div>
          </div>
          <div class="mobile-only" style="position:relative">
            <button type="button" class="theme-btn" onclick="state.mobileSearchOpen=!state.mobileSearchOpen;state.notifOpen=false;state.userMenuOpen=false;render();if(state.mobileSearchOpen)setTimeout(()=>document.getElementById('mobSearchInput')?.focus(),20)" aria-label="Cari client atau invoice" title="Cari">${uiIcon("search")}</button>
            ${mobileSearchPopoverHtml()}
          </div>
          <div style="position:relative">
            <button type="button" class="theme-btn notif-btn" onclick="state.notifOpen=!state.notifOpen;state.userMenuOpen=false;state.mobileSearchOpen=false;state.dashQuery='';render()" aria-label="Notifikasi piutang 7 hari terakhir" title="Piutang 7 hari terakhir">${uiIcon("bell")}${weeklyCount ? `<span class="notif-badge">${weeklyCount > 99 ? "99+" : weeklyCount}</span>` : ""}</button>
            ${notifPopoverHtml()}
          </div>
          <button type="button" class="btn primary sm" onclick="openTrxModal()">${uiIcon("plus")}<span>Piutang</span></button>
          <div class="desktop-profile">
            <span class="dp-av" aria-hidden="true">${esc(initial)}</span>
            <div><div class="dp-name">${esc(session.name)}</div><div class="dp-email">${esc(emailDisplay)}</div></div>
          </div>
          <span class="mobile-only">${themeButtonHtml()}</span>
          <div class="mobile-only" style="position:relative">
            <button type="button" class="user-pill" onclick="state.userMenuOpen=!state.userMenuOpen;state.notifOpen=false;state.mobileSearchOpen=false;render()" aria-label="Menu pengguna ${esc(session.name)}" title="${esc(session.name)} (${roleShort})">
              <span class="up-ico" aria-hidden="true">${esc(initial)}</span><span>${roleShort}</span>
            </button>
            ${userMenuPopoverHtml()}
          </div>
        </div>
      </header>
      <section class="content">
        <div class="mobile-page-head"><h1>${headingText}</h1></div>
        ${apiLoading && !data.tx.length ? `<div class="card"><div class="empty">Memuat data piutang...</div></div>` : apiError && !data.tx.length ? `<div class="card"><div class="empty" style="color:var(--red)">${esc(apiError)}<div style="margin-top:10px"><button type="button" class="btn secondary sm" onclick="loadFromApi()">Coba Lagi</button></div></div></div>` : pageContent()}
      </section>
    </main>
    <nav class="mobilebar" aria-label="Menu Mobile">
      <button type="button" class="${state.page === "dashboard" ? "active" : ""}" onclick="go('dashboard')">${navIcon("dashboard")}<span>Dashboard</span></button>
      <button type="button" class="${state.page === "clients" ? "active" : ""}" onclick="go('clients')">${navIcon("clients")}<span>Client</span></button>
      <button type="button" class="dock-center" aria-label="Buat Piutang" title="Buat Piutang" onclick="openTrxModal()">+</button>
      <button type="button" class="${state.page === "transactions" ? "active" : ""}" onclick="go('transactions')">${navIcon("transactions")}<span>Transaksi</span></button>
      <button type="button" class="${["payments", "products", "accounts", "users"].includes(state.page) ? "active" : ""}" onclick="state.modal='mobile-more';render()">${navIcon("products")}<span>Menu</span></button>
    </nav>
  </div>${modalHtml()}`;
}

function pageTitle() { return { dashboard: "Dashboard", clients: "Client", transactions: "Transaksi", payments: "Pembayaran", accounts: "Rekening", products: "Produk / Jasa", users: "User" }[state.page] || "Indomedia Piutang"; }
function pageSubtitle() { return { dashboard: "Pantau piutang, pembayaran, dan arus kas Indomedia", clients: "Kelola data pelanggan dan alokasi pembayaran FIFO", transactions: "Daftar invoice piutang & cetak PDF", payments: "Riwayat pembayaran Transfer & Cash", accounts: "Kartu rekening tujuan transfer di invoice", products: "Katalog produk & jasa percetakan", users: "Kelola akses Admin & User" }[state.page] || ""; }
function pageContent() {
  if (state.page === "dashboard") return dashboard();
  if (state.page === "clients") return clientsPage();
  if (state.page === "transactions") return transactionsPage();
  if (state.page === "payments") return paymentsPage();
  if (state.page === "accounts") return accountsPage();
  if (state.page === "products") return productsPage();
  if (state.page === "users") return usersPage();
  return "";
}
function totals() {
  if (apiDashboard?.summary) { const x = apiDashboard.summary; return { total: Number(x.total_piutang) || 0, paid: Number(x.total_pembayaran) || 0, balance: Number(x.sisa_piutang) || 0, clients: Number(x.total_client) || 0 }; }
  const total = data.tx.reduce((a, t) => a + (t.totalApi ?? totalTx(t)), 0), paid = data.tx.reduce((a, t) => a + (t.paidApi ?? paidTx(t.id)), 0);
  return { total, paid, balance: Math.max(0, total - paid), clients: data.clients.filter((c) => c.active).length };
}

/* =========================
 * DASHBOARD
 * ========================= */
let chartPointsCache = [];
function showChartTip(idx, evt) {
  const tip = document.getElementById("chartTooltip"), pt = chartPointsCache[idx];
  if (!tip || !pt || pt.key === "none") return;
  tip.innerHTML = `<b>${esc(pt.label)}</b><br>Piutang: <b>${moneyHtml(pt.total)}</b><br>Pembayaran: <b>${moneyHtml(pt.paid)}</b><br>Sisa: <b>${moneyHtml(pt.balance)}</b>`;
  tip.style.display = "block";
  const stage = document.querySelector(".chart-stage");
  if (stage) {
    const r = stage.getBoundingClientRect();
    tip.style.left = Math.min(Math.max(8, (evt.clientX || 0) - r.left - 60), Math.max(8, r.width - 175)) + "px";
    tip.style.top = Math.max(4, (evt.clientY || 0) - r.top - 88) + "px";
  }
}
function hideChartTip() { const tip = document.getElementById("chartTooltip"); if (tip) tip.style.display = "none"; }

function dashSearchResultsHtml(qRaw) {
  const q = (qRaw || "").trim().toLowerCase();
  if (!q) return "";
  const cl = data.clients.filter((c) => (c.name + " " + c.pic).toLowerCase().includes(q)).slice(0, 4);
  const tr = data.tx.filter((t) => (t.invoice + " " + (clientById(t.client)?.name || "")).toLowerCase().includes(q)).slice(0, 4);
  if (!cl.length && !tr.length) return `<div class="empty" style="padding:14px">Tidak ada hasil untuk "${esc(qRaw)}"</div>`;
  return `${cl.map((c) => `<div class="dash-pop-item" role="button" tabindex="0" onclick="state.dashQuery='';state.mobileSearchOpen=false;openClient('${c.id}')"><div><b>${esc(c.name)}</b><div class="muted">${esc(c.pic || "-")}</div></div><span class="badge green">Client</span></div>`).join("")}
  ${tr.map((t) => `<div class="dash-pop-item" role="button" tabindex="0" onclick="state.dashQuery='';state.mobileSearchOpen=false;openTrx('${t.id}')"><div><b class="inv-code" style="color:var(--brand-text)">${esc(t.invoice)}</b><div class="muted">${esc(clientById(t.client)?.name || "-")}</div></div><b class="num">${moneyHtml(t.balanceApi ?? balanceTx(t))}</b></div>`).join("")}`;
}
function dashSearchPopoverHtml() {
  const inner = dashSearchResultsHtml(state.dashQuery);
  return inner ? `<div class="dash-popover">${inner}</div>` : "";
}
function mobileSearchPopoverHtml() {
  if (!state.mobileSearchOpen) return "";
  return `<div class="dash-popover" style="padding:10px">
    <div style="display:flex;gap:8px;align-items:center">
      <div class="search" style="flex:1"><span class="sico">${uiIcon("search")}</span><input id="mobSearchInput" value="${esc(state.dashQuery)}" placeholder="Cari client atau invoice..." oninput="state.dashQuery=this.value;document.getElementById('mobSearchRes').innerHTML=dashSearchResultsHtml(this.value)"></div>
      <button type="button" class="close" aria-label="Tutup pencarian" onclick="state.mobileSearchOpen=false;state.dashQuery='';render()">×</button>
    </div>
    <div id="mobSearchRes" style="margin-top:6px">${dashSearchResultsHtml(state.dashQuery)}</div>
  </div>`;
}
function weeklyNewTx() {
  const d = new Date();
  d.setDate(d.getDate() - 7);
  const cutoff = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return [...data.tx].filter((t) => String(t.date || "").slice(0, 10) >= cutoff).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
function notifPopoverHtml() {
  if (!state.notifOpen) return "";
  const list = weeklyNewTx();
  const totalWeek = list.reduce((a, t) => a + (t.totalApi ?? totalTx(t)), 0);
  const overdue = overdueTxList();
  const totalOverdue = overdue.reduce((a, t) => a + (t.balanceApi ?? balanceTx(t)), 0);
  return `<div class="dash-popover">
    <div style="padding:8px 10px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center">
      <div><b>Piutang 7 Hari Terakhir</b><div class="muted">${list.length} transaksi · ${moneyHtml(totalWeek)}</div></div>
      <button type="button" class="close" aria-label="Tutup notifikasi" style="width:24px;height:24px;font-size:14px" onclick="state.notifOpen=false;render()">×</button>
    </div>
    ${overdue.length ? `<div style="padding:8px 10px;background:var(--orange-soft);border-bottom:1px solid var(--line)">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px">
        <b style="color:var(--orange);font-size:12px">Menunggak (&gt;14 hr): ${overdue.length} nota</b>
        <b class="num" style="color:var(--orange);font-size:12px">${moneyHtml(totalOverdue)}</b>
      </div>
      ${overdue.slice(0, 3).map((t) => `<div class="dash-pop-item" role="button" tabindex="0" style="padding:6px 8px" onclick="state.notifOpen=false;openTrx('${t.id}')"><div><b class="inv-code" style="color:var(--brand-text);font-size:12px">${esc(t.invoice)}</b><div class="muted">${esc(clientById(t.client)?.name || "-")} · ${agingDays(t)} hr</div></div><b class="num" style="font-size:12px">${moneyHtml(t.balanceApi ?? balanceTx(t))}</b></div>`).join("")}
    </div>` : ""}
    ${list.length ? list.slice(0, 6).map((t) => `<div class="dash-pop-item" role="button" tabindex="0" onclick="state.notifOpen=false;openTrx('${t.id}')"><div><b class="inv-code" style="color:var(--brand-text)">${esc(t.invoice)}</b><div class="muted">${esc(clientById(t.client)?.name || "-")} · ${fmtDate(t.date)}</div></div><b class="num">${moneyHtml(t.totalApi ?? totalTx(t))}</b></div>`).join("") : `<div class="empty" style="padding:16px">Belum ada tambahan piutang 7 hari terakhir.</div>`}
  </div>`;
}
function userMenuPopoverHtml() {
  if (!state.userMenuOpen) return "";
  return `<div class="dash-popover" style="width:220px;padding:10px">
    <div style="padding-bottom:8px;border-bottom:1px solid var(--line);margin-bottom:8px">
      <b style="display:block;font-size:13px">${esc(session.name)}</b>
      <span class="muted">${session.role === "admin" ? "Administrator (ADM)" : "User (USR)"}</span>
    </div>
    <button type="button" class="btn danger sm" style="width:100%" onclick="logout()">Keluar</button>
  </div>`;
}

function dashboard() {
  const t = totals();
  const tx = [...data.tx].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const recent = (apiDashboard?.recent_transactions?.length ? apiDashboard.recent_transactions : tx).slice(0, 5);
  const statuses = {
    lunas: tx.filter((x) => (x.balanceApi ?? balanceTx(x)) <= 0).length,
    sebagian: tx.filter((x) => { const b = x.balanceApi ?? balanceTx(x), p = x.paidApi ?? paidTx(x.id); return b > 0 && p > 0; }).length,
    belum: tx.filter((x) => (x.paidApi ?? paidTx(x.id)) <= 0 && (x.balanceApi ?? balanceTx(x)) > 0).length
  };
  const totalStatus = statuses.lunas + statuses.sebagian + statuses.belum || 1;
  const pctPaid = t.total ? Math.round((t.paid / t.total) * 100) : 0;
  const pctBal = t.total ? Math.round((t.balance / t.total) * 100) : 0;

  const range = state.dashboardRange || "14", now = new Date();
  const dateKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const labelDate = (d) => d.toLocaleDateString("id-ID", { day: "2-digit", month: "short" }).replace(/\./g, "");
  const txRows = tx.map((x) => ({ x, date: String(x.date || "").slice(0, 10) })).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date));
  const addPoint = (label, total, paid, key) => ({ key, label, total, paid, balance: Math.max(total - paid, 0) });

  let chartData = [];
  if (["7", "14", "30"].includes(range)) {
    const days = Number(range), keys = [];
    for (let i = days - 1; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i); keys.push({ key: dateKey(d), label: labelDate(d) }); }
    chartData = keys.map((m) => { const rows = txRows.filter((r) => r.date === m.key); const total = rows.reduce((a, r) => a + (r.x.totalApi ?? totalTx(r.x)), 0); const ids = new Set(rows.map((r) => r.x.id)); const paid = data.payments.filter((p) => ids.has(p.trx)).reduce((a, p) => a + Number(p.amount || 0), 0); return addPoint(m.label, total, paid, m.key); }).filter((m) => m.total > 0 || m.paid > 0);
  } else {
    const months = range === "all" ? Array.from(new Set(txRows.map((r) => r.date.slice(0, 7)))).sort() : Array.from({ length: range === "3m" ? 3 : 6 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - (range === "3m" ? 2 : 5) + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });
    chartData = months.map((key) => { const rows = txRows.filter((r) => r.date.slice(0, 7) === key); const total = rows.reduce((a, r) => a + (r.x.totalApi ?? totalTx(r.x)), 0); const ids = new Set(rows.map((r) => r.x.id)); const paid = data.payments.filter((p) => ids.has(p.trx)).reduce((a, p) => a + Number(p.amount || 0), 0); const [yy, mm] = key.split("-").map(Number); return addPoint(new Date(yy, mm - 1, 1).toLocaleDateString("id-ID", { month: "short", year: "2-digit" }).replace(/\./g, ""), total, paid, key); }).filter((m) => m.total > 0 || m.paid > 0);
  }
  if (!chartData.length) chartData = [addPoint("Kosong", 0, 0, "none")];
  chartPointsCache = chartData;

  const maxVal = Math.max(1, ...chartData.map((x) => Math.max(x.total, x.paid))) * 1.15;
  const chartW = 1000, chartH = 220, padY = 8, plotH = chartH - padY * 2, baseY = chartH - padY;
  const px = (i) => chartData.length === 1 ? chartW / 2 : (chartW / (chartData.length - 1)) * i;
  const py = (v) => baseY - (v / maxVal) * plotH;
  const smoothLine = (pts) => {
    if (pts.length === 1) return `M ${pts[0][0]} ${pts[0][1]}`;
    let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], cx = (x0 + x1) / 2;
      d += ` C ${cx.toFixed(1)} ${y0.toFixed(1)}, ${cx.toFixed(1)} ${y1.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    }
    return d;
  };
  const smoothArea = (pts) => pts.length === 1 ? "" : `${smoothLine(pts)} L ${pts[pts.length - 1][0].toFixed(1)} ${baseY} L ${pts[0][0].toFixed(1)} ${baseY} Z`;
  const piutangPts = chartData.map((m, i) => [px(i), py(m.total)]);
  const paidPts = chartData.map((m, i) => [px(i), py(m.paid)]);

  const areaDefs = `<defs>
    <linearGradient id="areaPink" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ed0b68" stop-opacity="0.28"/><stop offset="100%" stop-color="#ed0b68" stop-opacity="0.01"/></linearGradient>
    <linearGradient id="areaGreen" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#10b981" stop-opacity="0.24"/><stop offset="100%" stop-color="#10b981" stop-opacity="0.01"/></linearGradient>
  </defs>`;
  const yTicks = [1, 0.75, 0.5, 0.25, 0];
  const grid = yTicks.map((v) => { const yy = baseY - v * plotH; return `<line class="chart-grid" x1="0" x2="${chartW}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/>`; }).join("");
  const yLabelsHtml = yTicks.map((v) => `<span>${moneyCompact(maxVal * v)}</span>`).join("");
  const everyX = chartData.length > 9 ? Math.ceil(chartData.length / 8) : 1;
  const xLabelsHtml = chartData.map((m, i) => (i % everyX === 0 || i === chartData.length - 1) ? `<span>${esc(m.label)}</span>` : "").join("");
  const dotsHtml = chartData.map((m, i) => {
    const lx = (px(i) / chartW) * 100, ty1 = (py(m.total) / chartH) * 100, ty2 = (py(m.paid) / chartH) * 100;
    return `<span class="chart-dot-el pink" style="left:${lx.toFixed(2)}%;top:${ty1.toFixed(2)}%"></span><span class="chart-dot-el green" style="left:${lx.toFixed(2)}%;top:${ty2.toFixed(2)}%"></span>`;
  }).join("");
  const slotW = chartW / Math.max(chartData.length, 1);
  const hits = chartData.map((m, i) => `<rect class="chart-hit" x="${Math.max(0, px(i) - slotW / 2).toFixed(1)}" y="0" width="${slotW.toFixed(1)}" height="${chartH}" onmouseenter="showChartTip(${i},event)" onmousemove="showChartTip(${i},event)" onmouseleave="hideChartTip()" onclick="showChartTip(${i},event)"/>`).join("");
  const chartVisual = `${areaDefs}${grid}<path d="${smoothArea(piutangPts)}" fill="url(#areaPink)"/><path d="${smoothArea(paidPts)}" fill="url(#areaGreen)"/><path d="${smoothLine(piutangPts)}" fill="none" stroke="#ed0b68" stroke-width="2.5" stroke-linecap="round" vector-effect="non-scaling-stroke"/><path d="${smoothLine(paidPts)}" fill="none" stroke="#10b981" stroke-width="2.3" stroke-linecap="round" vector-effect="non-scaling-stroke"/>${hits}`;

  const lunasAmt = tx.filter((x) => (x.balanceApi ?? balanceTx(x)) <= 0).reduce((a, x) => a + (x.totalApi ?? totalTx(x)), 0);
  const segAmt = tx.filter((x) => { const b = x.balanceApi ?? balanceTx(x), p = x.paidApi ?? paidTx(x.id); return b > 0 && p > 0; }).reduce((a, x) => a + (x.totalApi ?? totalTx(x)), 0);
  const belAmt = tx.filter((x) => (x.paidApi ?? paidTx(x.id)) <= 0).reduce((a, x) => a + (x.totalApi ?? totalTx(x)), 0);
  const sumTot = Math.max(1, lunasAmt + segAmt + belAmt);
  const wBel = Math.max(8, Math.round((belAmt / sumTot) * 100)), wSeg = Math.max(8, Math.round((segAmt / sumTot) * 100)), wLun = Math.max(8, 100 - wBel - wSeg);

  const ticks = 20, activeTicks = Math.round((pctPaid / 100) * ticks);
  const gaugeSvg = Array.from({ length: ticks }, (_, i) => {
    const rad = ((180 - (i / (ticks - 1)) * 180) * Math.PI) / 180;
    const x1 = 130 + 76 * Math.cos(rad), y1 = 128 - 76 * Math.sin(rad), x2 = 130 + 104 * Math.cos(rad), y2 = 128 - 104 * Math.sin(rad);
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${i < activeTicks ? "#ed0b68" : "var(--seg-gray)"}" stroke-width="9" stroke-linecap="round"/>`;
  }).join("");

  const topClients = data.clients.map((c) => {
    const unpaid = tx.filter((x) => x.client === c.id && (x.balanceApi ?? balanceTx(x)) > 0);
    return { client: c, count: unpaid.length, sisa: unpaid.reduce((a, x) => a + (x.balanceApi ?? balanceTx(x)), 0) };
  }).filter((x) => x.sisa > 0).sort((a, b) => b.sisa - a.sisa).slice(0, 5);
  const topMax = topClients[0]?.sisa || 1;

  return `<div class="dashboard-shell">
    <div class="fiscalis-kpis">
      <div class="fkpi hero" role="button" tabindex="0" onclick="go('transactions')">
        <div class="fkpi-top"><div class="fkpi-icon">${dashIcon("piutang")}</div><div><div class="fkpi-label">Total Piutang</div><div class="fkpi-val-row"><span class="fkpi-value num">${moneyHtml(t.total)}</span><span class="fkpi-pill">${tx.length} Nota</span></div></div></div>
        <div class="fkpi-foot"><span>Seluruh tagihan tercatat</span></div>
      </div>
      <div class="fkpi" role="button" tabindex="0" onclick="go('payments')">
        <div class="fkpi-top"><div class="fkpi-icon dark-pink">${dashIcon("pembayaran")}</div><div><div class="fkpi-label">Total Pembayaran</div><div class="fkpi-val-row"><span class="fkpi-value num">${moneyHtml(t.paid)}</span><span class="fkpi-pill green">${pctPaid}%</span></div></div></div>
        <div class="fkpi-foot"><span><strong>${data.payments.length}</strong> pembayaran masuk</span></div>
      </div>
      <div class="fkpi" role="button" tabindex="0" onclick="go('transactions')">
        <div class="fkpi-top"><div class="fkpi-icon orange">${dashIcon("sisa")}</div><div><div class="fkpi-label">Sisa Piutang</div><div class="fkpi-val-row"><span class="fkpi-value num">${moneyHtml(t.balance)}</span><span class="fkpi-pill orange">${pctBal}%</span></div></div></div>
        <div class="fkpi-foot"><span><strong>${statuses.belum + statuses.sebagian}</strong> nota belum lunas</span></div>
      </div>
      <div class="fkpi" role="button" tabindex="0" onclick="go('clients')">
        <div class="fkpi-top"><div class="fkpi-icon purple">${dashIcon("client")}</div><div><div class="fkpi-label">Client Aktif</div><div class="fkpi-val-row"><span class="fkpi-value num">${t.clients}</span><span class="fkpi-pill pink">Aktif</span></div></div></div>
        <div class="fkpi-foot"><span>Pelanggan terdaftar</span></div>
      </div>
    </div>

    <div class="dashboard-main-grid">
      <div class="dashboard-card">
        <div class="dashboard-card-head">
          <h3>Volume Piutang</h3>
          <select class="dashboard-select" aria-label="Rentang waktu" onchange="state.dashboardRange=this.value;render()">
            <option value="7" ${range === "7" ? "selected" : ""}>7 Hari</option>
            <option value="14" ${range === "14" ? "selected" : ""}>14 Hari</option>
            <option value="30" ${range === "30" ? "selected" : ""}>30 Hari</option>
            <option value="3m" ${range === "3m" ? "selected" : ""}>3 Bulan</option>
            <option value="6m" ${range === "6m" ? "selected" : ""}>6 Bulan</option>
            <option value="all" ${range === "all" ? "selected" : ""}>Semua</option>
          </select>
        </div>
        <div class="head-big-num"><span class="big num">${moneyHtml(t.total)}</span><span class="fkpi-pill green">${pctPaid}% tertagih</span></div>
        <div class="chart-wrap">
          <div class="chart-box">
            <div class="chart-yaxis">${yLabelsHtml}</div>
            <div class="chart-plot-col">
              <div class="chart-stage"><div id="chartTooltip" class="chart-tooltip"></div><svg class="chart-svg" viewBox="0 0 ${chartW} ${chartH}" preserveAspectRatio="none">${chartVisual}</svg>${dotsHtml}</div>
              <div class="chart-xaxis">${xLabelsHtml}</div>
            </div>
          </div>
          <div class="chart-legend"><span><i class="ld" style="background:#ed0b68"></i>Piutang</span><span><i class="ld" style="background:#10b981"></i>Pembayaran</span></div>
        </div>
      </div>

      <div class="dashboard-card">
        <div class="dashboard-card-head"><h3>Ringkasan Finansial</h3><button type="button" class="btn ghost sm" onclick="go('payments')">Detail</button></div>
        <div class="head-big-num"><span class="big num">${moneyHtml(t.balance)}</span><span class="muted">sisa piutang</span></div>
        <div class="fin-summary-body">
          <div class="seg-bar">
            <button type="button" class="seg-block" style="width:${wBel}%;background:repeating-linear-gradient(45deg,#ed0b68,#ed0b68 6px,#ff4d94 6px,#ff4d94 10px)" title="Klik untuk lihat nota Belum Lunas (${statuses.belum})" aria-label="Rekapan Belum Lunas" onclick="openRecapModal('BELUM')"></button>
            <button type="button" class="seg-block" style="width:${wSeg}%;background:repeating-linear-gradient(45deg,var(--orange),var(--orange) 6px,#f59e0b 6px,#f59e0b 10px)" title="Klik untuk lihat nota Dibayar Sebagian (${statuses.sebagian})" aria-label="Rekapan Dibayar Sebagian" onclick="openRecapModal('SEBAGIAN')"></button>
            <button type="button" class="seg-block" style="width:${wLun}%;background:var(--seg-gray)" title="Klik untuk lihat nota Lunas (${statuses.lunas})" aria-label="Rekapan Lunas" onclick="openRecapModal('LUNAS')"></button>
          </div>
          <div class="seg-metrics">
            <div class="seg-metric" role="button" tabindex="0" onclick="openRecapModal('BELUM')" title="Lihat daftar Belum Lunas"><div class="dot-label"><span class="dot" style="background:#ed0b68"></span>Belum Lunas</div><div class="val num">${moneyCompact(belAmt)}</div><div class="pct">${Math.round((belAmt / sumTot) * 100)}% · ${statuses.belum} nota</div></div>
            <div class="seg-metric" role="button" tabindex="0" onclick="openRecapModal('SEBAGIAN')" title="Lihat daftar Dibayar Sebagian"><div class="dot-label"><span class="dot" style="background:var(--orange)"></span>Sebagian</div><div class="val num">${moneyCompact(segAmt)}</div><div class="pct">${Math.round((segAmt / sumTot) * 100)}% · ${statuses.sebagian} nota</div></div>
            <div class="seg-metric" role="button" tabindex="0" onclick="openRecapModal('LUNAS')" title="Lihat daftar Lunas"><div class="dot-label"><span class="dot" style="background:var(--seg-gray)"></span>Lunas</div><div class="val num">${moneyCompact(lunasAmt)}</div><div class="pct">${Math.round((lunasAmt / sumTot) * 100)}% · ${statuses.lunas} nota</div></div>
          </div>
          <button type="button" class="btn ghost" style="width:100%" onclick="go('transactions')">Lihat semua transaksi</button>
        </div>
      </div>
    </div>

    <div class="dashboard-bottom-grid">
      <div class="dashboard-card">
        <div class="dashboard-card-head"><h3>Riwayat Transaksi</h3><button type="button" class="btn ghost sm" onclick="go('transactions')">Lihat Semua</button></div>
        <div class="cardbody" style="padding-top:6px">
          <div class="table-mobile-hidden"><table class="table"><thead><tr><th>Client / Invoice</th><th class="right">Nilai</th><th>Tanggal</th><th>Status</th></tr></thead><tbody>${recent.length ? recent.map((x) => { const c = clientById(x.client), tot = x.totalApi ?? totalTx(x), bal = x.balanceApi ?? balanceTx(x), st = x.statusApi || (bal <= 0 ? "LUNAS" : (x.paidApi ?? paidTx(x.id)) > 0 ? "DIBAYAR SEBAGIAN" : "BELUM BAYAR"); return `<tr class="clickable" role="button" tabindex="0" onclick="openTrx('${x.id}')"><td><div style="display:flex;align-items:center;gap:10px">${clientAvatarHtml(c)}<div><b>${esc(c?.name || "-")}</b><div class="muted inv-code">${esc(x.invoice)}</div></div></div></td><td class="right"><b>${moneyHtml(tot)}</b></td><td class="muted">${fmtDate(x.date)}</td><td>${badge(st)}</td></tr>`; }).join("") : `<tr><td colspan="4" class="empty">Belum ada transaksi.</td></tr>`}</tbody></table></div>
          <div class="mobile-list">${recent.length ? recent.map((x) => { const c = clientById(x.client), tot = x.totalApi ?? totalTx(x), bal = x.balanceApi ?? balanceTx(x), st = x.statusApi || (bal <= 0 ? "LUNAS" : (x.paidApi ?? paidTx(x.id)) > 0 ? "DIBAYAR SEBAGIAN" : "BELUM BAYAR"); return `<div class="mobile-data-card" role="button" tabindex="0" onclick="openTrx('${x.id}')"><div class="mobile-data-top"><div style="display:flex;align-items:center;gap:9px;min-width:0">${clientAvatarHtml(c)}<div style="min-width:0"><div class="mobile-data-title ellipsis">${esc(c?.name || "-")}</div><div class="mobile-data-sub"><span class="inv-code">${esc(x.invoice)}</span> · ${fmtDate(x.date)}</div></div></div>${badge(st)}</div><div class="mobile-data-grid"><div><span>Total</span><b>${moneyHtml(tot)}</b></div><div><span>Sisa</span><b>${moneyHtml(bal)}</b></div></div></div>`; }).join("") : `<div class="empty">Belum ada transaksi.</div>`}</div>
        </div>
      </div>

      <div class="dashboard-card">
        <div class="dashboard-card-head"><h3>Rasio Tertagih</h3><span class="badge green">${tx.length} Nota</span></div>
        <div class="gauge-body">
          <svg class="gauge-svg" viewBox="0 0 260 144">${gaugeSvg}<text x="130" y="106" text-anchor="middle" style="font-size:30px;font-weight:800;fill:var(--ink)">${pctPaid}%</text><text x="130" y="128" text-anchor="middle" style="font-size:12px;fill:var(--muted)">Tertagih dari total</text></svg>
          <div class="gauge-legend">
            <div class="gauge-row" role="button" tabindex="0" style="cursor:pointer" onclick="openRecapModal('BELUM')"><span class="gl"><span class="gd" style="background:#ed0b68"></span>Belum Lunas (${statuses.belum})</span><b>${Math.round((statuses.belum / totalStatus) * 100)}%</b></div>
            <div class="gauge-row" role="button" tabindex="0" style="cursor:pointer" onclick="openRecapModal('SEBAGIAN')"><span class="gl"><span class="gd" style="background:var(--orange)"></span>Dibayar Sebagian (${statuses.sebagian})</span><b>${Math.round((statuses.sebagian / totalStatus) * 100)}%</b></div>
            <div class="gauge-row" role="button" tabindex="0" style="cursor:pointer" onclick="openRecapModal('LUNAS')"><span class="gl"><span class="gd" style="background:var(--green)"></span>Lunas (${statuses.lunas})</span><b>${Math.round((statuses.lunas / totalStatus) * 100)}%</b></div>
          </div>
        </div>
      </div>
    </div>

    <div class="dashboard-card">
      <div class="dashboard-card-head"><h3>Piutang Terbesar (Top 5 Client)</h3><button type="button" class="btn ghost sm" onclick="go('clients')">Lihat Semua</button></div>
      <div class="rank-list">${topClients.length ? topClients.map((r, idx) => `<div class="rank-row" role="button" tabindex="0" onclick="openClient('${r.client.id}')">
        <div class="rank-top"><span class="rank-num">#${idx + 1}</span>${clientAvatarHtml(r.client)}</div>
        <div class="rank-info"><div class="rank-name" title="${esc(r.client.name)}">${esc(r.client.name)}</div><div class="rank-sub">${r.count} nota${r.client.pic ? ` · ${esc(r.client.pic)}` : ""}</div></div>
        <div class="rank-foot"><div class="rank-amount num">${moneyHtml(r.sisa)}</div><div class="rank-bar"><i style="width:${Math.max(6, Math.round((r.sisa / topMax) * 100))}%"></i></div></div>
      </div>`).join("") : `<div class="empty">Semua client sudah lunas.</div>`}</div>
    </div>
  </div>`;
}

/* =========================
 * PAGES (CLIENTS, TRX, PAYMENTS, ACCOUNTS ATM, PRODUCTS ILLUS, USERS)
 * ========================= */
function clientsPage() {
  if (state.clientId) return clientDetail(state.clientId);
  const q = (document.getElementById("clientSearch")?.value || "").toLowerCase();
  return `<div class="toolbar"><div class="filter-pills">${[["ALL", "Semua Client"], ["UNPAID", "Ada Piutang"], ["LUNAS", "Lunas"]].map(([k, l]) => `<button type="button" class="pill-btn ${state.clientFilter === k ? "active" : ""}" onclick="state.clientFilter='${k}';render()">${l}</button>`).join("")}</div><div class="actions"><div class="search"><span class="sico">${uiIcon("search")}</span><input id="clientSearch" value="${esc(q)}" oninput="filterClients()" placeholder="Cari client / PIC / HP..."></div><button type="button" class="btn primary" onclick="openClientModal()">+ Tambah Client</button></div></div>
  <div class="card list-card"><div class="cardbody" id="clientTable">${clientRows(filterClientsList(q))}</div></div>`;
}
function filterClientsList(q) {
  return data.clients.filter((c) => {
    if (q && !(c.name + " " + c.pic + " " + c.phone).toLowerCase().includes(q)) return false;
    if (state.clientFilter === "ALL") return true;
    const bal = data.tx.filter((t) => t.client === c.id).reduce((a, t) => a + balanceTx(t), 0);
    return state.clientFilter === "UNPAID" ? bal > 0 : bal <= 0;
  });
}
function clientRow(c) {
  const tx = data.tx.filter((t) => t.client === c.id), tot = tx.reduce((a, t) => a + totalTx(t), 0), bal = tx.reduce((a, t) => a + balanceTx(t), 0);
  const status = bal > 0 ? badge(tx.some((t) => paidTx(t.id) > 0) ? "DIBAYAR SEBAGIAN" : "BELUM BAYAR") : badge("LUNAS");
  const action = session.role === "admin" ? `<td class="right" style="white-space:nowrap" onclick="event.stopPropagation()"><button type="button" class="btn ghost sm" onclick="openClientModal('${c.id}')">Edit</button> <button type="button" class="btn danger sm" onclick="deleteClient('${c.id}')">Hapus</button></td>` : "";
  return `<tr class="clickable" role="button" tabindex="0" onclick="openClient('${c.id}')"><td><div style="display:flex;align-items:center;gap:10px">${clientAvatarHtml(c)}<div><b>${esc(c.name)}</b><div class="muted">${esc(c.id)}</div></div></div></td><td>${esc(c.pic || "-")}</td><td>${esc(c.phone || "-")}</td><td class="right">${moneyHtml(tot)}</td><td class="right"><b>${moneyHtml(bal)}</b></td><td>${status}</td>${action}</tr>`;
}
function clientRows(arr) {
  if (!arr.length) return `<div class="empty">Client tidak ditemukan.</div>`;
  const head = session.role === "admin" ? `<th class="right">Aksi</th>` : "";
  const mobile = arr.map((c) => { const tx = data.tx.filter((t) => t.client === c.id), tot = tx.reduce((a, t) => a + totalTx(t), 0), bal = tx.reduce((a, t) => a + balanceTx(t), 0); const actions = session.role === "admin" ? `<div class="actions" onclick="event.stopPropagation()"><button type="button" class="btn ghost sm" onclick="openClientModal('${c.id}')">Edit</button><button type="button" class="btn danger sm" onclick="deleteClient('${c.id}')">Hapus</button></div>` : ""; return `<div class="mobile-data-card" role="button" tabindex="0" onclick="openClient('${c.id}')"><div class="mobile-data-top"><div style="display:flex;align-items:center;gap:9px;min-width:0">${clientAvatarHtml(c)}<div style="min-width:0"><div class="mobile-data-title ellipsis">${esc(c.name)}</div><div class="mobile-data-sub ellipsis">${esc(c.pic || "-")} · ${esc(c.phone || "-")}</div></div></div>${actions}</div><div class="mobile-data-grid"><div><span>Total Piutang</span><b>${moneyHtml(tot)}</b></div><div><span>Sisa Piutang</span><b>${moneyHtml(bal)}</b></div></div></div>`; }).join("");
  return `<div class="table-mobile-hidden"><table class="table"><thead><tr><th>Client</th><th>PIC</th><th>Kontak</th><th class="right">Total</th><th class="right">Sisa</th><th>Status</th>${head}</tr></thead><tbody>${arr.map(clientRow).join("")}</tbody></table></div><div class="mobile-list">${mobile}</div>`;
}
function filterClients() { const q = (document.getElementById("clientSearch")?.value || "").toLowerCase(); document.getElementById("clientTable").innerHTML = clientRows(filterClientsList(q)); }

function clientDetail(id) {
  const c = clientById(id), tx = data.tx.filter((t) => t.client === id).sort((a, b) => b.date.localeCompare(a.date));
  const total = tx.reduce((a, t) => a + totalTx(t), 0), paid = tx.reduce((a, t) => a + paidTx(t.id), 0), sisa = Math.max(0, total - paid), credit = tx.reduce((a, t) => a + Math.max(0, paidTx(t.id) - totalTx(t)), 0);
  return `<div class="pagehead"><button type="button" class="btn ghost" onclick="state.clientId=null;render()">← Kembali</button><div class="actions">${sisa > 0 ? `<button type="button" class="btn ghost" onclick="tagihWaClient('${id}')">${uiIcon("wa")}<span>Tagih WA</span></button>` : ""}<button type="button" class="btn ghost" onclick="printClientStatement('${id}')">${uiIcon("printer")}<span>Cetak Rekap</span></button><button type="button" class="btn secondary" onclick="openTrxModal('${id}')">+ Piutang</button><button type="button" class="btn primary" onclick="openClientPaymentPicker('${id}')">+ Pembayaran</button></div></div>
  <div class="card"><div class="cardbody"><div class="clienthero"><div><div class="clientname">${esc(c.name)} <span class="badge green">Aktif</span></div><div class="muted" style="margin-top:6px">${esc(c.pic || "-")} · ${esc(c.phone || "-")} · ${esc(c.address || "-")}</div></div></div>
  <div class="mini-grid"><div class="mini"><div class="muted">Total Piutang</div><div class="v num">${moneyHtml(total)}</div></div><div class="mini"><div class="muted">Total Dibayar</div><div class="v num" style="color:var(--green)">${moneyHtml(paid)}</div></div><div class="mini"><div class="muted">Sisa Piutang</div><div class="v num" style="color:var(--red)">${moneyHtml(sisa)}</div>${credit ? `<div class="muted" style="margin-top:4px">Saldo Lebih ${moneyHtml(credit)}</div>` : ""}</div><div class="mini"><div class="muted">Jumlah Nota</div><div class="v num">${tx.length}</div></div></div></div></div>
  <div class="card list-card" style="margin-top:16px"><div class="cardhead"><h2>Riwayat Transaksi</h2></div><div class="cardbody">${tx.length ? `<div class="table-mobile-hidden"><table class="table"><thead><tr><th>No. Transaksi</th><th>Tanggal</th><th>Keterangan</th><th class="right">Total</th><th class="right">Sisa</th><th>Status</th></tr></thead><tbody>${tx.map((t) => `<tr class="clickable" role="button" tabindex="0" onclick="openTrx('${t.id}')"><td><b class="inv-code" style="color:var(--brand-text)">${esc(t.invoice)}</b></td><td>${fmtDate(t.date)}</td><td>${esc(t.note || "-")}</td><td class="right">${moneyHtml(totalTx(t))}</td><td class="right">${moneyHtml(balanceTx(t))}</td><td><div style="display:flex;gap:5px;flex-wrap:wrap">${badge(statusTx(t))}${agingBadgeHtml(t)}</div></td></tr>`).join("")}</tbody></table></div><div class="mobile-list">${tx.map((t) => `<div class="mobile-data-card" role="button" tabindex="0" onclick="openTrx('${t.id}')"><div class="mobile-data-top"><div><div class="mobile-data-title inv-code">${esc(t.invoice)}</div><div class="mobile-data-sub">${fmtDate(t.date)} · ${esc(t.note || "-")}</div></div><div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end">${badge(statusTx(t))}${agingBadgeHtml(t)}</div></div><div class="mobile-data-grid"><div><span>Total</span><b>${moneyHtml(totalTx(t))}</b></div><div><span>Sisa</span><b>${moneyHtml(balanceTx(t))}</b></div></div></div>`).join("")}</div>` : `<div class="empty">Belum ada transaksi.</div>`}</div></div>`;
}

function filterTxList(q) {
  return [...data.tx].sort((a, b) => b.date.localeCompare(a.date)).filter((t) => {
    if (q && !(t.invoice + " " + t.note + " " + (clientById(t.client)?.name || "")).toLowerCase().includes(q)) return false;
    if (state.trxFilter === "ALL") return true;
    const bal = t.balanceApi ?? balanceTx(t), paid = t.paidApi ?? paidTx(t.id);
    if (state.trxFilter === "LUNAS") return bal <= 0;
    if (state.trxFilter === "SEBAGIAN") return bal > 0 && paid > 0;
    if (state.trxFilter === "BELUM") return paid <= 0 && bal > 0;
    if (state.trxFilter === "OVERDUE") return agingDays(t) > 14;
    return true;
  });
}
function transactionsPage() {
  const overdueCnt = overdueTxList().length;
  return `<div class="toolbar"><div class="filter-pills">${[["ALL", "Semua"], ["BELUM", "Belum Bayar"], ["SEBAGIAN", "Sebagian"], ["LUNAS", "Lunas"], ["OVERDUE", `Menunggak (>14 hr)${overdueCnt ? ` (${overdueCnt})` : ""}`]].map(([k, l]) => `<button type="button" class="pill-btn ${state.trxFilter === k ? "active" : ""}" onclick="state.trxFilter='${k}';render()">${l}</button>`).join("")}</div><div class="actions"><div class="search"><span class="sico">${uiIcon("search")}</span><input id="trxSearch" oninput="filterTx()" placeholder="Cari invoice / client..."></div><button type="button" class="btn ghost" onclick="exportTransactionsCsv()">${uiIcon("download")}<span>Export CSV</span></button><button type="button" class="btn primary" onclick="openTrxModal()">+ Buat Piutang</button></div></div>
  <div class="card list-card"><div class="cardbody" id="trxTable">${txListHtml(filterTxList(""))}</div></div>`;
}
function exportTransactionsCsv() {
  const q = (document.getElementById("trxSearch")?.value || "").toLowerCase();
  const arr = filterTxList(q);
  if (!arr.length) return toast("Tidak ada transaksi untuk diekspor.", { type: "info" });
  const rows = arr.map((t) => {
    const c = clientById(t.client), tot = t.totalApi ?? totalTx(t), bal = t.balanceApi ?? balanceTx(t), st = t.statusApi || statusTx(t);
    return [t.invoice, c?.name || "-", t.date, t.note || "", tot, bal, st, agingDays(t) || 0, userDisplayName(t.createdBy)];
  });
  exportCsv(`transaksi-piutang-${localDateStr()}.csv`, ["No. Invoice", "Client", "Tanggal", "Keterangan", "Total", "Sisa", "Status", "Umur (Hari)", "Diinput"], rows);
}
function txListHtml(arr) {
  if (!arr.length) return `<div class="empty">Transaksi tidak ditemukan.</div>`;
  const desktop = `<div class="table-mobile-hidden"><table class="table"><thead><tr><th>No. Transaksi</th><th>Client</th><th>Tanggal</th><th>Keterangan</th><th class="right">Total</th><th class="right">Sisa</th><th>Status</th><th>Diinput</th></tr></thead><tbody>${arr.map((t) => { const c = clientById(t.client), tot = t.totalApi ?? totalTx(t), bal = t.balanceApi ?? balanceTx(t), st = t.statusApi || statusTx(t); return `<tr class="clickable" role="button" tabindex="0" onclick="openTrx('${t.id}')"><td><b class="inv-code" style="color:var(--brand-text)">${esc(t.invoice)}</b></td><td><div style="display:flex;align-items:center;gap:8px">${clientAvatarHtml(c)}<span>${esc(c?.name || "-")}</span></div></td><td>${fmtDate(t.date)}</td><td>${esc(t.note || "-")}</td><td class="right">${moneyHtml(tot)}</td><td class="right"><b>${moneyHtml(bal)}</b></td><td><div style="display:flex;gap:5px;flex-wrap:wrap">${badge(st)}${agingBadgeHtml(t)}</div></td><td>${esc(userDisplayName(t.createdBy))}</td></tr>`; }).join("")}</tbody></table></div>`;
  const mobile = `<div class="mobile-list">${arr.map((t) => { const c = clientById(t.client), tot = t.totalApi ?? totalTx(t), bal = t.balanceApi ?? balanceTx(t), st = t.statusApi || statusTx(t); return `<div class="mobile-data-card" role="button" tabindex="0" onclick="openTrx('${t.id}')"><div class="mobile-data-top"><div style="display:flex;align-items:center;gap:9px;min-width:0">${clientAvatarHtml(c)}<div style="min-width:0"><div class="mobile-data-title ellipsis inv-code">${esc(t.invoice)}</div><div class="mobile-data-sub ellipsis">${esc(c?.name || "-")} · ${fmtDate(t.date)}</div></div></div><div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end">${badge(st)}${agingBadgeHtml(t)}</div></div><div class="mobile-data-grid"><div><span>Total</span><b>${moneyHtml(tot)}</b></div><div><span>Sisa</span><b>${moneyHtml(bal)}</b></div></div></div>`; }).join("")}</div>`;
  return desktop + mobile;
}
function filterTx() { const q = (document.getElementById("trxSearch")?.value || "").toLowerCase(); document.getElementById("trxTable").innerHTML = txListHtml(filterTxList(q)); }

function filteredPayments() {
  return [...data.payments].sort((a, b) => b.date.localeCompare(a.date)).filter((p) => (state.payFilter === "ALL" || p.method === state.payFilter) && matchPeriod(p.date, state.payPeriod));
}
function exportPaymentsCsv() {
  const ps = filteredPayments();
  if (!ps.length) return toast("Tidak ada pembayaran untuk diekspor.", { type: "info" });
  const rows = ps.map((p) => {
    const t = txById(p.trx), c = clientById(t?.client);
    return [p.date, t?.invoice || p.trx, c?.name || "-", p.type || "Pembayaran", p.method, p.amount, p.note || "", userDisplayName(p.by)];
  });
  exportCsv(`pembayaran-piutang-${localDateStr()}.csv`, ["Tanggal", "No. Invoice", "Client", "Jenis", "Metode", "Nominal", "Catatan", "Diinput"], rows);
}
function paymentsPage() {
  const ps = filteredPayments();
  const tfList = ps.filter((p) => p.method === "Transfer"), cashList = ps.filter((p) => p.method === "Cash");
  const tfSum = tfList.reduce((a, p) => a + Number(p.amount || 0), 0), cashSum = cashList.reduce((a, p) => a + Number(p.amount || 0), 0);
  const desktop = ps.length ? `<div class="table-mobile-hidden"><table class="table"><thead><tr><th>Tanggal</th><th>Transaksi</th><th>Client</th><th>Jenis</th><th>Metode</th><th class="right">Nominal</th><th>Bukti</th><th>Input</th></tr></thead><tbody>${ps.map((p) => { const t = txById(p.trx), c = clientById(t?.client); return `<tr><td>${fmtDate(p.date)}</td><td><button type="button" class="inv-code" style="border:0;background:none;color:var(--brand-text);font-weight:600;padding:0" onclick="openTrx('${p.trx}')">${esc(t?.invoice || p.trx)}</button></td><td><div style="display:flex;align-items:center;gap:8px">${clientAvatarHtml(c)}<span>${esc(c?.name || "-")}</span></div></td><td><b>${esc(p.type || "Pembayaran")}</b></td><td>${esc(p.method)}</td><td class="right"><b>${moneyHtml(p.amount)}</b></td><td>${p.proof ? `<button type="button" class="btn ghost sm" onclick="viewProof('${esc(p.proof)}')">${uiIcon("image")}<span>Lihat</span></button>` : "-"}</td><td>${esc(userDisplayName(p.by))}</td></tr>`; }).join("")}</tbody></table></div>` : `<div class="empty">Belum ada pembayaran.</div>`;
  const mobile = ps.length ? `<div class="mobile-list">${ps.map((p) => { const t = txById(p.trx), c = clientById(t?.client), bal = t ? balanceTx(t) : 0, st = t ? statusTx(t) : "-"; return `<div class="mobile-data-card" role="button" tabindex="0" onclick="openTrx('${p.trx}')"><div class="mobile-data-top"><div style="display:flex;align-items:center;gap:9px;min-width:0">${clientAvatarHtml(c)}<div style="min-width:0"><div class="mobile-data-title ellipsis inv-code">${esc(t?.invoice || p.trx)}</div><div class="mobile-data-sub ellipsis">${esc(c?.name || "-")} · ${esc(p.method)} · ${fmtDate(p.date)}</div></div></div>${badge(st)}</div><div class="mobile-data-grid"><div><span>Nominal Bayar</span><b style="color:var(--green)">${moneyHtml(p.amount)}</b></div><div><span>Sisa Nota</span><b>${moneyHtml(bal)}</b></div></div></div>`; }).join("")}</div>` : "";
  return `<div class="pay-summary-grid">
    <div class="pay-sum-card"><div><div class="muted">Total Transfer (${tfList.length})</div><div class="ps-val num" style="color:var(--brand-text)">${moneyHtml(tfSum)}</div></div><span class="badge green">Transfer</span></div>
    <div class="pay-sum-card"><div><div class="muted">Total Cash (${cashList.length})</div><div class="ps-val num" style="color:var(--green)">${moneyHtml(cashSum)}</div></div><span class="badge orange">Cash</span></div>
  </div>
  <div class="toolbar">
    <div class="filter-pills">${[["ALL", "Semua Metode"], ["Transfer", "Transfer"], ["Cash", "Cash"]].map(([k, l]) => `<button type="button" class="pill-btn ${state.payFilter === k ? "active" : ""}" onclick="state.payFilter='${k}';render()">${l}</button>`).join("")}</div>
    <div class="actions">
      <div class="filter-pills">${[["ALL", "Semua"], ["TODAY", "Hari Ini"], ["THIS_MONTH", "Bulan Ini"], ["LAST_MONTH", "Bulan Lalu"]].map(([k, l]) => `<button type="button" class="pill-btn ${state.payPeriod === k ? "active" : ""}" onclick="state.payPeriod='${k}';render()">${l}</button>`).join("")}</div>
      <button type="button" class="btn ghost" onclick="exportPaymentsCsv()">${uiIcon("download")}<span>Export CSV</span></button>
    </div>
  </div>
  <div class="card list-card"><div class="cardbody">${desktop}${mobile}</div></div>`;
}

function accountsPage() {
  const admin = session.role === "admin";
  const activeAccounts = data.accounts.filter((a) => String(a.status || "").toLowerCase() === "aktif");
  const cards = activeAccounts.map((a) => {
    const b = String(a.bank || "").toLowerCase(), cls = b.includes("bca") ? "bca" : b.includes("bri") ? "bri" : "alt";
    const formattedNum = String(a.number || "").replace(/(.{4})/g, "$1 ").trim();
    return `<div class="atm-card ${cls}">
      <div class="atm-top"><span class="atm-bank">${esc(a.bank)}</span><span class="atm-status">${esc(a.status)}</span></div>
      <div class="atm-chip-row"><svg width="36" height="26" viewBox="0 0 36 26" fill="none"><rect x="1" y="1" width="34" height="24" rx="5" fill="#fbbf24" fill-opacity=".85" stroke="#fde68a"/><path d="M1 10h34M12 1v24M24 1v24" stroke="#92400e" stroke-opacity=".55"/></svg><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.75)" stroke-width="2" stroke-linecap="round"><path d="M8.5 16.5a5 5 0 0 1 0-9"/><path d="M12 19a8.5 8.5 0 0 1 0-14"/><path d="M15.5 21.5a12 12 0 0 1 0-19"/></svg></div>
      <div class="atm-number">${esc(formattedNum)}</div>
      <div class="atm-bottom"><div><div class="atm-owner-lbl">Pemilik Rekening</div><div class="atm-owner">${esc(a.owner)}</div></div></div>
    </div>`;
  }).join("");
  const addCard = admin ? `<button type="button" class="atm-add-card" onclick="openAccountModal()"><div><div style="font-size:24px;font-weight:700;margin-bottom:4px">+</div><b>Tambah Rekening ATM</b><div class="muted">Rekening aktif untuk invoice</div></div></button>` : "";
  return `<div class="pagehead"><div><h2>Rekening Pembayaran</h2><div class="muted">Kartu rekening tujuan transfer yang tampil di invoice</div></div>${admin ? `<button type="button" class="btn primary" onclick="openAccountModal()">+ Rekening</button>` : ""}</div><div class="atm-grid">${cards}${addCard}</div>`;
}

function productsPage() {
  const admin = session.role === "admin";
  const cards = (data.products || []).map((p) => `<div class="product-card">
    <div class="product-illus"><span class="product-cat-pill">${esc(p.cat || "Produk")}</span>${productIllustration(p.cat, p.name)}</div>
    <div class="product-body"><div><div class="product-title">${esc(p.name)}</div><div class="muted">Satuan: ${esc(p.unit)}</div></div><div class="product-price-row"><div class="product-price num">${moneyHtml(p.price)}</div>${admin ? `<button type="button" class="btn secondary sm" onclick="openProductEditModal('${esc(p.id)}')">Edit Harga</button>` : ""}</div></div>
  </div>`).join("");
  return `<div class="pagehead"><div><h2>Produk / Jasa</h2><div class="muted">Katalog item untuk mempercepat input rincian piutang</div></div>${admin ? `<button type="button" class="btn primary" onclick="openProductModal()">+ Produk / Jasa</button>` : ""}</div>${(data.products || []).length ? `<div class="product-grid">${cards}</div>` : `<div class="card"><div class="empty">Belum ada produk / jasa.</div></div>`}`;
}

function usersPage() {
  const rows = data.users.map((u) => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.username)}</td><td>${esc(u.email || "-")}</td><td>${esc(u.role)}</td><td><span class="badge ${String(u.status).toLowerCase() === "aktif" ? "green" : "red"}">${esc(u.status)}</span></td></tr>`).join("");
  const mobile = data.users.map((u) => `<div class="mobile-data-card"><div class="mobile-data-top"><div><div class="mobile-data-title">${esc(u.name)}</div><div class="mobile-data-sub">${esc(u.email || u.username || "-")}</div></div><span class="badge ${String(u.status).toLowerCase() === "aktif" ? "green" : "red"}">${esc(u.status)}</span></div><div class="mobile-data-grid"><div><span>Username</span><b>${esc(u.username)}</b></div><div><span>Role</span><b>${esc(u.role)}</b></div></div></div>`).join("");
  return `<div class="pagehead"><div><h2>Manajemen User</h2><div class="muted">Kelola akun login dan hak akses Admin / User</div></div><button type="button" class="btn primary" onclick="openUserModal()">+ Tambah User</button></div><div class="card list-card"><div class="cardbody">${data.users.length ? `<div class="table-mobile-hidden"><table class="table"><thead><tr><th>Nama</th><th>Username</th><th>Email</th><th>Role</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div><div class="mobile-list">${mobile}</div>` : `<div class="empty">Belum ada user.</div>`}</div></div>`;
}

/* =========================
 * AUTH (SUPABASE)
 * ========================= */
function openTrx(id) { state.trxId = id; state.modal = "trx"; render(); }
function openClient(id) { state.clientId = id; state.page = "clients"; render(); }
function go(p) { state.page = p; state.clientId = null; state.trxId = null; state.modal = null; state.notifOpen = false; state.userMenuOpen = false; render(); }
let curtainBusy = false;
function isReducedMotion() { return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }
function waitCurtain(el, fallbackMs = 1050) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (done) return; done = true; el.removeEventListener("transitionend", onEnd); clearTimeout(timer); resolve(); };
    const onEnd = (e) => { if (e.target === el && e.propertyName === "transform") finish(); };
    el.addEventListener("transitionend", onEnd);
    const timer = setTimeout(finish, fallbackMs);
  });
}
function loginPageHtml() {
  return `<main class="login-page">
    <div style="position:absolute;top:16px;right:16px">${themeButtonHtml()}</div>
    <section class="login-card" aria-label="Masuk Indomedia Piutang">
      <div class="login-hero">
        <div class="brandmark"><img src="assets/logo.webp" alt="Logo Indomedia" width="52" height="52"></div>
        <div><h1>INDOMEDIA</h1><p>SISTEM PIUTANG</p></div>
      </div>
      <div class="login-body">
        <h2 style="margin:0 0 4px;font-size:17px">Selamat Datang</h2>
        <p class="muted" style="margin:0 0 18px">Masuk dengan akun Indomedia Anda untuk mengelola piutang.</p>
        <div class="field" style="margin-bottom:13px"><label for="lu">Email</label><input id="lu" type="email" placeholder="nama@indomedia.id" autocomplete="username"></div>
        <div class="field" style="margin-bottom:14px">
          <label for="lp">Password</label>
          <div class="pw-wrap">
            <input id="lp" type="password" placeholder="Masukkan password" autocomplete="current-password" onkeydown="if(event.key==='Enter')login()">
            <button type="button" id="pwToggleBtn" class="pw-toggle" onclick="togglePwVis()" aria-label="Tampilkan password">${uiIcon("eye")}</button>
          </div>
        </div>
        <button type="button" id="loginBtn" class="btn primary" style="width:100%;min-height:44px;font-size:13.5px" onclick="login()">Masuk ke Dashboard</button>
        <div id="loginerr" role="alert" style="color:var(--red);background:var(--red-soft);padding:10px 12px;border-radius:9px;font-size:12px;margin-top:12px;display:none"></div>
      </div>
    </section>
  </main>`;
}
async function logout() {
  if (curtainBusy) return;
  curtainBusy = true;
  const reduced = isReducedMotion();
  const signOutPromise = sb ? sb.auth.signOut().catch((e) => console.error(e)) : Promise.resolve();
  try {
    if (!reduced) {
      const wrap = document.createElement("div");
      wrap.innerHTML = loginPageHtml();
      const curtain = wrap.firstElementChild;
      curtain.classList.add("login-curtain", "from-top");
      curtain.setAttribute("aria-hidden", "true");
      curtain.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
      document.body.appendChild(curtain);
      curtain.getBoundingClientRect();
      await new Promise((r) => requestAnimationFrame(r));
      curtain.classList.remove("from-top");
      curtain.classList.add("slide-down");
      await Promise.all([waitCurtain(curtain, 1050), signOutPromise]);
      authUser = null; session = null; state.page = "dashboard"; state.modal = null;
      renderLogin();
      curtain.remove();
    } else {
      await signOutPromise;
      authUser = null; session = null; state.page = "dashboard"; state.modal = null;
      render();
    }
  } finally {
    curtainBusy = false;
  }
}

function togglePwVis() {
  const inp = document.getElementById("lp"), btn = document.getElementById("pwToggleBtn");
  if (!inp || !btn) return;
  const show = inp.type === "password";
  inp.type = show ? "text" : "password";
  btn.innerHTML = uiIcon(show ? "eyeOff" : "eye");
  btn.setAttribute("aria-label", show ? "Sembunyikan password" : "Tampilkan password");
}
function renderLogin() {
  document.getElementById("root").innerHTML = loginPageHtml();
}
async function login() {
  if (curtainBusy) return;
  if (!SUPABASE_ENABLED || !sb) return toast("Supabase belum dikonfigurasi", { type: "error" });
  const email = document.getElementById("lu").value.trim(), password = document.getElementById("lp").value;
  if (!email || !password) return showLoginError("Email dan password wajib diisi.");
  curtainBusy = true;
  const btn = document.getElementById("loginBtn"); if (btn) { btn.disabled = true; btn.textContent = "Memproses..."; }
  try {
    const { data, error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw error;
    authUser = data.user; await loadAuthProfile();
    if (!session) throw new Error("Akun berhasil login, tetapi belum terhubung ke data User.");
    await loadFromApi(true, true);
    const reduced = isReducedMotion();
    const lpEl = !reduced ? document.querySelector(".login-page") : null;
    if (lpEl) {
      lpEl.classList.add("login-curtain");
      lpEl.setAttribute("aria-hidden", "true");
      lpEl.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
      document.body.appendChild(lpEl);
      state.page = "dashboard";
      render();
      const contentEl = document.querySelector(".content");
      if (contentEl) contentEl.classList.add("curtain-reveal");
      lpEl.getBoundingClientRect();
      requestAnimationFrame(() => {
        lpEl.classList.add("slide-up");
        if (contentEl) contentEl.classList.add("curtain-reveal-in");
      });
      await waitCurtain(lpEl, 1050);
      lpEl.remove();
      if (contentEl) contentEl.classList.remove("curtain-reveal", "curtain-reveal-in");
    } else {
      state.page = "dashboard";
      render();
    }
  } catch (e) { console.error(e); showLoginError(e.message || "Login gagal."); }
  finally { curtainBusy = false; if (btn) { btn.disabled = false; btn.textContent = "Masuk ke Dashboard"; } }
}
function showLoginError(msg) { const e = document.getElementById("loginerr"); if (e) { e.textContent = msg; e.style.display = "block"; } else toast(msg); }
async function loadAuthProfile() {
  session = null; if (!authUser) return;
  const { data, error } = await sb.from("users").select("user_id,username,email,nama,role,status").eq("auth_user_id", authUser.id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Akun Auth belum dihubungkan ke users.auth_user_id.");
  if (String(data.status).toLowerCase() !== "aktif") throw new Error("User tidak aktif.");
  session = { id: data.user_id, name: data.nama, role: data.role, username: data.username, email: data.email || authUser.email || "" };
}
function loadPreviewDummy() {
  const today = new Date(), dOff = (n) => { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  session = { id: "U001", name: "Admin Indomedia", role: "admin", username: "admin", email: "admin@indomedia.id" };
  data = {
    users: [{ id: "U001", username: "admin", email: "admin@indomedia.id", name: "Admin Indomedia", role: "admin", status: "Aktif" }, { id: "U002", username: "kasir", email: "kasir@indomedia.id", name: "Staff Kasir", role: "user", status: "Aktif" }],
    accounts: [{ id: "R001", bank: "BCA", number: "1234567890", owner: "INDOMEDIA", status: "Aktif" }, { id: "R002", bank: "BRI", number: "9876543210", owner: "INDOMEDIA", status: "Aktif" }],
    products: [{ id: "P001", name: "Banner Flexi 280gr", unit: "m2", cat: "Outdoor", price: 25000 }, { id: "P002", name: "Sticker Vinyl Glossy", unit: "Pcs", cat: "Sticker", price: 5000 }, { id: "P003", name: "Brosur A4 Art Paper", unit: "Pcs", cat: "Offset", price: 1500 }, { id: "P004", name: "Kartu Nama Art Carton", unit: "Box", cat: "Kartu Nama", price: 75000 }],
    clients: [{ id: "CL-0001", name: "PT ABC Advertising", pic: "Budi Santoso", phone: "0812-3456-7890", address: "Jl. Merdeka No. 123", active: true, status: "Aktif" }, { id: "CL-0002", name: "CV Maju Bersama", pic: "Andi Wijaya", phone: "0852-1111-2222", address: "Jl. Pelabuhan", active: true, status: "Aktif" }, { id: "CL-0003", name: "Toko Sinar Jaya", pic: "Siti Rahma", phone: "0821-3333-4444", address: "Jl. Ahmad Yani", active: true, status: "Aktif" }, { id: "CL-0004", name: "PT Kreatif Nusantara", pic: "Rian Pratama", phone: "0813-5555-6666", address: "Jl. Industri No. 7", active: true, status: "Aktif" }],
    tx: [
      { id: "TRX-001", client: "CL-0001", date: dOff(1), invoice: "INV-20261209-001", note: "Cetak banner & sticker event", account: "R001", createdBy: "U001", items: [{ name: "Banner Flexi 280gr", spec: "3 × 1 m", qty: 4, unit: "m2", price: 75000, discount: 0 }, { name: "Sticker Vinyl Glossy", spec: "20 × 30 cm", qty: 100, unit: "Pcs", price: 5000, discount: 0 }] },
      { id: "TRX-002", client: "CL-0001", date: dOff(3), invoice: "INV-20261207-001", note: "Brosur promosi", account: "R001", createdBy: "U001", items: [{ name: "Brosur A4 Art Paper", spec: "2 Sisi", qty: 500, unit: "Pcs", price: 1500, discount: 0 }] },
      { id: "TRX-003", client: "CL-0002", date: dOff(20), invoice: "INV-20261120-001", note: "Spanduk kegiatan", account: "R002", createdBy: "U002", items: [{ name: "Banner Flexi 280gr", spec: "4 × 1 m", qty: 6, unit: "m2", price: 50000, discount: 0 }] },
      { id: "TRX-004", client: "CL-0004", date: dOff(35), invoice: "INV-20261105-001", note: "Paket branding pameran", account: "R002", createdBy: "U001", items: [{ name: "Banner Flexi 280gr", spec: "Backdrop 5 × 3 m", qty: 15, unit: "m2", price: 35000, discount: 5 }, { name: "Brosur A4 Art Paper", spec: "Lipat 3", qty: 1000, unit: "Pcs", price: 1500, discount: 10 }] }
    ],
    payments: [
      { id: "PAY-001", trx: "TRX-001", date: dOff(1), amount: 350000, method: "Transfer", account: "R001", proof: "", note: "DP", type: "DP / Uang Muka", by: "U001" },
      { id: "PAY-002", trx: "TRX-002", date: dOff(2), amount: 750000, method: "Transfer", account: "R001", proof: "", note: "Lunas", type: "Pelunasan", by: "U001" },
      { id: "PAY-003", trx: "TRX-003", date: dOff(18), amount: 100000, method: "Cash", account: "", proof: "", note: "Cicilan cash", type: "Pembayaran", by: "U001" }
    ]
  };
  apiDashboard = null;
  render();
}
async function restoreAuth() {
  if (PREVIEW_NO_LOGIN) { loadPreviewDummy(); return; }
  if (!SUPABASE_ENABLED || !sb) { render(); return; }
  const { data: { session: s } } = await sb.auth.getSession();
  if (!s) { render(); return; }
  authUser = s.user;
  try { await loadAuthProfile(); if (session) { render(); requestAnimationFrame(() => requestAnimationFrame(() => loadFromApi())); return; } }
  catch (e) { console.error(e); await sb.auth.signOut(); }
  render();
}

/* =========================
 * MODALS & SUPABASE CRUD
 * ========================= */
function closeModal() { state.modal = null; state.clientEditId = null; state.editId = null; state.productEditId = null; render(); }
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (state.modal) { closeModal(); return; }
    if (state.notifOpen || state.userMenuOpen || state.mobileSearchOpen || state.dashQuery) {
      state.notifOpen = false; state.userMenuOpen = false; state.mobileSearchOpen = false; state.dashQuery = "";
      render();
    }
    return;
  }
  if ((e.key === "Enter" || e.key === " ") && e.target?.getAttribute?.("role") === "button") {
    e.preventDefault();
    e.target.click();
  }
});
document.addEventListener("click", (e) => {
  if (e.target.classList?.contains("modal") && e.target.classList?.contains("open")) { closeModal(); return; }
  if ((state.notifOpen || state.userMenuOpen || state.mobileSearchOpen || state.dashQuery) && !e.target.closest?.(".topbar-right")) {
    state.notifOpen = false; state.userMenuOpen = false; state.mobileSearchOpen = false; state.dashQuery = "";
    render();
  }
});

function modalHtml() {
  if (!state.modal) return "";
  if (state.modal === "trx") return trxModal();
  if (state.modal === "newtrx") return trxFormModal();
  if (state.modal === "payment") return paymentModal();
  if (state.modal === "client-payment-picker") return clientPaymentPicker();
  if (state.modal === "client") return clientModal();
  if (state.modal === "account") return accountModal();
  if (state.modal === "product" || state.modal === "product-edit") return productModal();
  if (state.modal === "user") return userModal();
  if (state.modal === "mobile-more") return mobileMoreModal();
  if (state.modal === "print") return printPickerModal();
  if (state.modal === "recap") return recapModal();
  return "";
}
function openRecapModal(status) { state.recapStatus = status || "BELUM"; state.modal = "recap"; render(); }
function recapModal() {
  const st = state.recapStatus || "BELUM";
  const list = [...data.tx].filter((t) => {
    const bal = t.balanceApi ?? balanceTx(t), paid = t.paidApi ?? paidTx(t.id);
    if (st === "LUNAS") return bal <= 0;
    if (st === "SEBAGIAN") return bal > 0 && paid > 0;
    return paid <= 0 && bal > 0;
  }).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const sumTot = list.reduce((a, t) => a + (t.totalApi ?? totalTx(t)), 0);
  const sumBal = list.reduce((a, t) => a + (t.balanceApi ?? balanceTx(t)), 0);
  const titleMap = { BELUM: "Belum Lunas", SEBAGIAN: "Dibayar Sebagian", LUNAS: "Lunas" };
  return `<div class="modal open" role="dialog" aria-modal="true"><div class="modalbox">
    <div class="modalhead"><div><b>Rekapan Nota · ${titleMap[st]}</b><div class="muted">${list.length} nota · Total ${moneyHtml(sumTot)}${st !== "LUNAS" ? ` · Sisa ${moneyHtml(sumBal)}` : ""}</div></div><button type="button" class="close" aria-label="Tutup" onclick="closeModal()">×</button></div>
    <div class="modalbody">
      <div class="filter-pills" style="margin-bottom:14px">${[["BELUM", "Belum Lunas"], ["SEBAGIAN", "Sebagian"], ["LUNAS", "Lunas"]].map(([k, l]) => `<button type="button" class="pill-btn ${st === k ? "active" : ""}" onclick="state.recapStatus='${k}';render()">${l}</button>`).join("")}</div>
      ${list.length ? `<div class="table-mobile-hidden"><table class="table"><thead><tr><th>Invoice</th><th>Client</th><th>Tanggal</th><th class="right">Total</th><th class="right">Sisa</th><th>Status</th></tr></thead><tbody>${list.map((t) => { const c = clientById(t.client), tot = t.totalApi ?? totalTx(t), bal = t.balanceApi ?? balanceTx(t), s = t.statusApi || statusTx(t); return `<tr class="clickable" onclick="openTrx('${t.id}')"><td><b class="inv-code" style="color:var(--brand)">${esc(t.invoice)}</b></td><td><div style="display:flex;align-items:center;gap:8px">${clientAvatarHtml(c)}<span>${esc(c?.name || "-")}</span></div></td><td>${fmtDate(t.date)}</td><td class="right">${moneyHtml(tot)}</td><td class="right"><b>${moneyHtml(bal)}</b></td><td>${badge(s)}</td></tr>`; }).join("")}</tbody></table></div>
      <div class="mobile-list">${list.map((t) => { const c = clientById(t.client), tot = t.totalApi ?? totalTx(t), bal = t.balanceApi ?? balanceTx(t), s = t.statusApi || statusTx(t); return `<div class="mobile-data-card" onclick="openTrx('${t.id}')"><div class="mobile-data-top"><div style="display:flex;align-items:center;gap:9px;min-width:0">${clientAvatarHtml(c)}<div style="min-width:0"><div class="mobile-data-title ellipsis inv-code">${esc(t.invoice)}</div><div class="mobile-data-sub ellipsis">${esc(c?.name || "-")} · ${fmtDate(t.date)}</div></div></div>${badge(s)}</div><div class="mobile-data-grid"><div><span>Total</span><b>${moneyHtml(tot)}</b></div><div><span>Sisa</span><b>${moneyHtml(bal)}</b></div></div></div>`; }).join("")}</div>` : `<div class="empty">Tidak ada nota dengan status ${titleMap[st]}.</div>`}
    </div>
  </div></div>`;
}
function openPrintModal(id) { state.printTrxId = id; state.modal = "print"; render(); }
function printPickerModal() {
  const t = txById(state.printTrxId);
  return `<div class="modal open" role="dialog" aria-modal="true"><div class="modalbox md">
    <div class="modalhead"><div><b>Pilih Ukuran Cetak Invoice</b><div class="muted inv-code">${esc(t?.invoice || "")}</div></div><button type="button" class="close" onclick="state.modal='trx';render()">×</button></div>
    <div class="modalbody">
      <div class="print-grid">
        <button type="button" class="print-opt" onclick="printInvoice('${esc(state.printTrxId)}','a4')"><div class="print-opt-head">${uiIcon("fileText")}<b>Kertas HVS / Resmi (A4)</b></div><span>210 × 297 mm · Desain modern Indomedia Pink</span></button>
        <button type="button" class="print-opt" onclick="printInvoice('${esc(state.printTrxId)}','dotmatrix')"><div class="print-opt-head">${uiIcon("receipt")}<b>Continuous Form (Dot Matrix)</b></div><span>½ A4 / 9.5" × 5.5" · Hemat tinta + TTD</span></button>
        <button type="button" class="print-opt" onclick="printInvoice('${esc(state.printTrxId)}','thermal80')"><div class="print-opt-head">${uiIcon("printer")}<b>Struk Thermal 80mm</b></div><span>Printer POS / Kasir standar 80 mm</span></button>
        <button type="button" class="print-opt" onclick="printInvoice('${esc(state.printTrxId)}','thermal58')"><div class="print-opt-head">${uiIcon("printer")}<b>Struk Thermal 58mm</b></div><span>Printer POS / Kasir mini 58 mm</span></button>
      </div>
    </div>
  </div></div>`;
}
function mobileMoreModal() {
  const items = [["payments", "Pembayaran"], ["products", "Produk / Jasa"], ["accounts", "Rekening"], ...(session.role === "admin" ? [["users", "User"]] : [])];
  return `<div class="modal open" role="dialog" aria-modal="true"><div class="modalbox sm">
    <div class="modalhead"><b>Menu Lainnya</b><button type="button" class="close" onclick="closeModal()">×</button></div>
    <div class="modalbody"><div class="mobile-more-grid">${items.map(([k, l]) => `<button type="button" class="mobile-more-item ${state.page === k ? "active" : ""}" onclick="go('${k}')">${navIcon(k)}<span>${l}</span></button>`).join("")}</div></div>
  </div></div>`;
}

function trxModal() {
  const t = txById(state.trxId), c = clientById(t.client), ps = data.payments.filter((p) => p.trx === t.id);
  return `<div class="modal open" role="dialog" aria-modal="true"><div class="modalbox">
    <div class="modalhead"><div><b class="inv-code">${esc(t.invoice)}</b><div class="muted">${esc(c?.name || "-")} · ${fmtDate(t.date)}</div></div><button type="button" class="close" onclick="closeModal()">×</button></div>
    <div class="modalbody">
      <div style="display:flex;justify-content:space-between;gap:15px;align-items:flex-start"><div><div class="muted">Keterangan</div><b>${esc(t.note || "-")}</b></div><div class="right">${badge(statusTx(t))}<div class="num" style="font-size:22px;font-weight:700;margin-top:6px">${moneyHtml(balanceTx(t))}</div><div class="muted">sisa</div></div></div>
      <div class="tabs" style="margin-top:16px"><button type="button" class="tab ${state.detailTab === "detail" ? "active" : ""}" onclick="state.detailTab='detail';render()">Rincian Barang</button><button type="button" class="tab ${state.detailTab === "pay" ? "active" : ""}" onclick="state.detailTab='pay';render()">Pembayaran (${ps.length})</button></div>
      ${state.detailTab === "detail" ? `
        <div class="trx-items-desktop"><table class="table"><thead><tr><th>No</th><th>Barang/Jasa</th><th>Spesifikasi</th><th class="right">Qty</th><th class="right">Harga</th><th class="right">Diskon</th><th class="right">Subtotal</th></tr></thead><tbody>${(t.items || []).map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.name)}</td><td>${esc(i.spec)}</td><td class="right">${i.qty} ${esc(i.unit)}</td><td class="right">${moneyHtml(i.price)}</td><td class="right">${i.discount || 0}%</td><td class="right"><b>${moneyHtml(i.qty * i.price * (1 - (i.discount || 0) / 100))}</b></td></tr>`).join("")}</tbody></table></div>
        <div class="trx-items-mobile">${(t.items || []).map((i, n) => `<div class="mobile-data-card"><div class="mobile-data-top"><b>${n + 1}. ${esc(i.name)}</b><b>${moneyHtml(i.qty * i.price * (1 - (i.discount || 0) / 100))}</b></div><div class="mobile-data-sub">${esc(i.spec || "-")}</div><div class="mobile-data-grid"><div><span>Qty</span><b>${i.qty} ${esc(i.unit)}</b></div><div><span>Harga</span><b>${moneyHtml(i.price)}</b></div></div></div>`).join("")}</div>
        <div class="summary"><div class="summarybox"><div class="sumline"><span>Total</span><b>${moneyHtml(totalTx(t))}</b></div><div class="sumline"><span>Sudah dibayar</span><b style="color:var(--green)">${moneyHtml(paidTx(t.id))}</b></div><div class="sumline total"><span>Sisa</span><span class="num" style="color:var(--red)">${moneyHtml(balanceTx(t))}</span></div></div></div>
        <div class="actions no-print" style="margin-top:16px"><button type="button" class="btn ghost" onclick="openPrintModal('${t.id}')">${uiIcon("printer")}<span>Print / PDF</span></button>${balanceTx(t) > 0 ? `<button type="button" class="btn wa" onclick="tagihWaTrx('${t.id}')">${uiIcon("wa")}<span>Tagih WA</span></button>` : ""}${(session.role === "admin" || balanceTx(t) > 0) ? `<button type="button" class="btn primary" onclick="openPayment('${t.id}')">+ Pembayaran</button>` : ""}${session.role === "admin" || t.createdBy === session.id ? `<button type="button" class="btn ghost" onclick="openTrxModal('${t.client}','${t.id}')">Edit</button>` : ""}</div>
      ` : `
        <div>${ps.length ? ps.map((p) => `<div class="pay-row"><div><b>${esc(p.type || "Pembayaran")}</b><div class="muted">${esc(p.method)} · ${fmtDate(p.date)}${p.note ? ` · ${esc(p.note)}` : ""}</div>${p.proof ? `<button type="button" class="btn ghost sm" style="margin-top:6px" onclick="viewProof('${esc(p.proof)}')">${uiIcon("image")}<span>Lihat bukti</span></button>` : (p.method === "Transfer" ? `<button type="button" class="btn ghost sm" style="margin-top:6px" onclick="uploadProof('${p.id}','${p.trx}')">${uiIcon("upload")}<span>Upload bukti</span></button>` : "")}</div><b class="num" style="color:var(--green);white-space:nowrap">${moneyHtml(p.amount)}</b></div>`).join("") : `<div class="empty">Belum ada pembayaran.</div>`}</div>
        <div class="summary"><div class="summarybox"><div class="sumline total"><span>Total dibayar</span><span class="num" style="color:var(--green)">${moneyHtml(paidTx(t.id))}</span></div></div></div>
        <div class="actions no-print" style="margin-top:16px"><button type="button" class="btn ghost" onclick="openPrintModal('${t.id}')">${uiIcon("printer")}<span>Print / PDF</span></button>${balanceTx(t) > 0 ? `<button type="button" class="btn primary" onclick="openPayment('${t.id}')">+ Pembayaran</button>` : ""}</div>
      `}
    </div>
  </div></div>`;
}

function openTrxModal(clientId = "", editId = "") { state.modal = "newtrx"; state.clientId = clientId || state.clientId; state.editId = editId; render(); }
function trxFormModal() {
  const editing = state.editId ? txById(state.editId) : null, cId = editing?.client || state.clientId || data.clients[0]?.id;
  const items = editing ? editing.items : [{ name: "", spec: "", qty: 1, unit: "Pcs", price: 0, discount: 0 }];
  const prodOpts = (data.products || []).map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${money(p.price)}/${esc(p.unit)})</option>`).join("");
  return `<div class="modal open" role="dialog" aria-modal="true"><div class="modalbox lg">
    <div class="modalhead"><div><b>${editing ? "Edit Piutang" : "Buat Piutang"}</b><div class="muted">Rincian barang / jasa</div></div><button type="button" class="close" onclick="closeModal()">×</button></div>
    <div class="modalbody">
      <div class="formgrid">
        <div class="field"><label for="fdate">Tanggal</label><input id="fdate" type="date" value="${editing?.date || localDateStr()}"></div>
        <div class="field"><label for="fclient">Client</label><select id="fclient">${data.clients.filter((c) => c.active).map((c) => `<option value="${c.id}" ${c.id === cId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
        <div class="field"><label for="finvoice">Nomor Transaksi</label><input id="finvoice" value="${editing?.invoice || nextInvoice()}" readonly></div>
        <div class="field"><label for="faccount">Rekening di Invoice</label><select id="faccount">${data.accounts.filter((a) => a.status === "Aktif").map((a) => `<option value="${a.id}" ${(editing?.account || data.accounts[0]?.id) === a.id ? "selected" : ""}>${esc(a.bank)} - ${esc(a.number)} (a.n. ${esc(a.owner)})</option>`).join("")}</select></div>
        <div class="field full"><label for="fnote">Keterangan</label><input id="fnote" value="${esc(editing?.note || "")}"></div>
      </div>
      <div style="margin-top:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px"><b style="font-size:13px">Rincian Barang / Jasa</b><div class="actions">${(data.products || []).length ? `<select onchange="addProductItem(this)" style="border:1px solid var(--line-strong);border-radius:7px;padding:6px 9px;font-size:12px;background:var(--surface)"><option value="">+ Pilih Master Produk...</option>${prodOpts}</select>` : ""}<button type="button" class="btn secondary sm" onclick="addItemRow()">+ Item Kosong</button></div></div>
        <div id="items">${items.map((i, n) => itemEditor(i, n)).join("")}</div>
      </div>
      <div class="summary"><div class="summarybox"><div class="sumline total"><span>Total</span><span id="formTotal">${money(items.reduce((a, i) => a + i.qty * i.price * (1 - (i.discount || 0) / 100), 0))}</span></div></div></div>
      <div class="actions no-print" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" onclick="closeModal()">Batal</button><button type="button" id="saveTrxBtn" class="btn primary" onclick="saveTrx()">Simpan Piutang</button></div>
    </div>
  </div></div>`;
}
function addProductItem(sel) { const p = (data.products || []).find((x) => String(x.id) === String(sel.value)); sel.value = ""; if (!p) return; const box = document.getElementById("items"); if (box.children.length === 1 && !box.children[0].querySelector(".iname")?.value.trim()) box.innerHTML = ""; box.insertAdjacentHTML("beforeend", itemEditor({ name: p.name, spec: "", qty: 1, unit: p.unit || "Pcs", price: p.price || 0, discount: 0 }, box.children.length)); calcForm(); }
function itemEditor(i, n) { const sub = (Number(i.qty) || 0) * (Number(i.price) || 0) * (1 - (Number(i.discount) || 0) / 100); return `<div class="itemrow" data-i="${n}"><div><label style="font-size:10.5px;color:var(--muted)">Barang/Jasa</label><input class="iname" value="${esc(i.name)}" placeholder="Banner"></div><div><label style="font-size:10.5px;color:var(--muted)">Spesifikasi</label><input class="ispec" value="${esc(i.spec)}" placeholder="3 × 1 m"></div><div><label style="font-size:10.5px;color:var(--muted)">Qty</label><input class="iqty" type="number" min="0" value="${i.qty}"></div><div><label style="font-size:10.5px;color:var(--muted)">Satuan</label><input class="iunit" value="${esc(i.unit)}"></div><div><label style="font-size:10.5px;color:var(--muted)">Harga</label><input class="iprice" type="number" min="0" value="${i.price}"></div><div><label style="font-size:10.5px;color:var(--muted)">Diskon %</label><input class="idiscount" type="number" min="0" max="100" value="${i.discount || 0}"></div><div class="isubtotal"><label style="font-size:10.5px;color:var(--muted)">Subtotal</label><div class="item-subtotal">${money(sub)}</div></div><button type="button" class="remove" onclick="this.parentElement.remove();calcForm()">×</button></div>`; }
function addItemRow() { const box = document.getElementById("items"); box.insertAdjacentHTML("beforeend", itemEditor({ name: "", spec: "", qty: 1, unit: "Pcs", price: 0, discount: 0 }, box.children.length)); calcForm(); }
document.addEventListener("input", (e) => { if (e.target.closest("#items")) calcForm(); });
function calcForm() { let sum = 0; document.querySelectorAll(".itemrow").forEach((r) => { const q = +r.querySelector(".iqty").value || 0, p = +r.querySelector(".iprice").value || 0, d = +r.querySelector(".idiscount").value || 0; const sub = q * p * (1 - d / 100); sum += sub; const se = r.querySelector(".item-subtotal"); if (se) se.textContent = money(sub); }); const e = document.getElementById("formTotal"); if (e) e.textContent = money(sum); }
function collectItems() { return [...document.querySelectorAll(".itemrow")].map((r) => ({ name: r.querySelector(".iname").value.trim(), spec: r.querySelector(".ispec").value.trim(), qty: +r.querySelector(".iqty").value || 0, unit: r.querySelector(".iunit").value.trim() || "Pcs", price: +r.querySelector(".iprice").value || 0, discount: +r.querySelector(".idiscount").value || 0 })).filter((i) => i.name && i.qty > 0); }
function nextInvoice() {
  const today = localDateStr();
  const prefix = `INV-${today.replaceAll("-", "")}-`;
  const maxSeq = (data.tx || []).reduce((max, t) => {
    const inv = String(t.invoice || "");
    if (!inv.startsWith(prefix)) return max;
    const seq = parseInt(inv.slice(prefix.length), 10);
    return Number.isFinite(seq) && seq > max ? seq : max;
  }, 0);
  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
}
async function saveTrx() {
  if (!SUPABASE_ENABLED) return toast("Isi Supabase config dulu.", { type: "error" });
  const items = collectItems(); if (!items.length) return toast("Minimal 1 item harus diisi.", { type: "error" });
  const obj = { id: state.editId, client: document.getElementById("fclient").value, date: document.getElementById("fdate").value, invoice: document.getElementById("finvoice").value, note: document.getElementById("fnote").value.trim(), account: document.getElementById("faccount").value, items };
  const tot = items.reduce((a, i) => a + i.qty * i.price * (1 - (i.discount || 0) / 100), 0);
  const btn = document.getElementById("saveTrxBtn"); if (btn) { btn.disabled = true; btn.textContent = "Menyimpan..."; }
  try { const result = await saveToSupabaseTransaction(obj); state.modal = null; state.editId = null; await loadFromApi(true); toast(result.edited ? "Transaksi diperbarui" : "Piutang tersimpan", { type: "success", amount: tot, sub: result.invoice }); }
  catch (e) { console.error(e); toast("Gagal simpan piutang: " + e.message, { type: "error" }); }
  finally { if (btn) { btn.disabled = false; btn.textContent = "Simpan Piutang"; } }
}

function openPayment(id) { state.trxId = id; state.modal = "payment"; render(); }
function paymentModal() {
  const t = txById(state.trxId);
  return `<div class="modal open" role="dialog" aria-modal="true"><div class="modalbox md">
    <div class="modalhead"><div><b>Input Pembayaran</b><div class="muted"><span class="inv-code">${esc(t.invoice)}</span> · Sisa ${moneyHtml(balanceTx(t))}</div></div><button type="button" class="close" onclick="state.modal='trx';render()">×</button></div>
    <div class="modalbody">
      <div class="formgrid">
        <div class="field"><label for="pdate">Tanggal</label><input id="pdate" type="date" value="${localDateStr()}"></div>
        <div class="field"><label for="pamount">Nominal</label><input id="pamount" type="number" min="1" max="${balanceTx(t)}" placeholder="Nominal pembayaran"></div>
        <div class="field"><label for="ptype">Jenis Pembayaran</label><select id="ptype" onchange="togglePaymentType()"><option>DP / Uang Muka</option><option selected>Pembayaran</option><option>Pelunasan</option></select><div id="paytypehint" class="muted" style="margin-top:5px">Pembayaran biasa tidak boleh melebihi sisa piutang.</div></div>
        <div class="field"><label for="pmethod">Metode Pembayaran</label><select id="pmethod" onchange="toggleProof()"><option>Transfer</option>${session.role === "admin" ? `<option>Cash</option>` : ""}</select></div>
        <div class="field"><label for="prekening">Rekening Tujuan</label><select id="prekening">${data.accounts.filter((a) => a.status.toLowerCase() === "aktif").map((a) => `<option value="${esc(a.id)}" ${a.id === t.account ? "selected" : ""}>${esc(a.bank)} - ${esc(a.number)} · a.n. ${esc(a.owner)}</option>`).join("")}</select></div>
        <div class="field"><label for="pproof">Bukti Transfer (maks. 3 MB)</label><input id="pproof" type="file" accept=".jpg,.jpeg,.png,.pdf" onchange="previewProof(event)"><div id="proofname" class="muted" style="margin-top:5px"></div></div>
        <div class="field full"><label for="pnote">Catatan</label><input id="pnote" placeholder="DP / Pelunasan / keterangan"></div>
      </div>
      <div class="hint">Bukti transfer disimpan di Supabase Storage secara private.</div>
      <div class="actions" style="justify-content:flex-end"><button type="button" class="btn ghost" onclick="state.modal='trx';render()">Batal</button><button type="button" id="savePayBtn" class="btn primary" onclick="savePayment()">Simpan Pembayaran</button></div>
    </div>
  </div></div>`;
}
function togglePaymentType() { const type = document.getElementById("ptype")?.value, amt = document.getElementById("pamount"), t = txById(state.trxId), hint = document.getElementById("paytypehint"); if (!amt) return; if (type === "DP / Uang Muka") { amt.removeAttribute("max"); if (hint) hint.textContent = "DP boleh lebih dari total nota."; } else { amt.max = balanceTx(t); if (hint) hint.textContent = type === "Pelunasan" ? "Pelunasan harus sama dengan sisa piutang." : "Pembayaran biasa tidak boleh melebihi sisa piutang."; } }
function toggleProof() { const m = document.getElementById("pmethod").value; document.getElementById("pproof").disabled = m === "Cash"; const r = document.getElementById("prekening"); if (r) r.disabled = m === "Cash"; if (m === "Cash") { document.getElementById("pproof").value = ""; if (r) r.value = ""; } else if (r && !r.value) { const a = data.accounts.find((a) => a.status.toLowerCase() === "aktif"); if (a) r.value = a.id; } }
function previewProof(e) { const f = e.target.files[0]; if (!f) return; if (f.size > 3 * 1024 * 1024) { e.target.value = ""; return toast("Bukti maksimal 3 MB.", { type: "error" }); } document.getElementById("proofname").textContent = f.name; }
async function savePayment() {
  const t = txById(state.trxId), amt = +document.getElementById("pamount").value; if (!amt) return toast("Nominal wajib diisi.", { type: "error" });
  const method = document.getElementById("pmethod").value, type = document.getElementById("ptype").value;
  if (method === "Cash" && session.role !== "admin") return toast("Cash hanya Admin.", { type: "error" });
  if (type === "Pelunasan" && amt !== balanceTx(t)) return toast("Pelunasan harus sama dengan sisa piutang", { type: "error", amount: balanceTx(t), sub: t.invoice });
  if (type !== "DP / Uang Muka" && amt > balanceTx(t)) return toast("Nominal melebihi sisa piutang.", { type: "error" });
  const btn = document.getElementById("savePayBtn"); if (btn) { btn.disabled = true; btn.textContent = "Menyimpan..."; }
  try { await savePaymentToSupabase(t, amt, method, type, document.getElementById("pnote").value.trim()); const over = type === "DP / Uang Muka" && amt > balanceTx(t); state.modal = null; await loadFromApi(true); toast(over ? "DP tersimpan" : "Pembayaran tersimpan", { type: "success", amount: amt, sub: over ? `${t.invoice} · Kelebihan jadi saldo client` : `${t.invoice} · ${method}` }); }
  catch (e) { toast("Gagal simpan pembayaran: " + e.message, { type: "error" }); }
  finally { if (btn) { btn.disabled = false; btn.textContent = "Simpan Pembayaran"; } }
}

function openClientPaymentPicker(clientId) { state.clientPaymentClientId = clientId; state.modal = "client-payment-picker"; state.clientPaymentAmount = ""; render(); }
function clientPaymentRows(clientId, amount) {
  const tx = data.tx.filter((t) => t.client === clientId && balanceTx(t) > 0).sort((a, b) => a.date.localeCompare(b.date) || String(a.invoice).localeCompare(String(b.invoice)));
  let remaining = Math.max(0, Number(amount) || 0);
  return tx.map((t) => { const bal = Number(balanceTx(t) || 0); const alloc = Math.min(remaining, bal); remaining -= alloc; return { t, bal, alloc }; });
}
function clientPaymentAllocHtml(rows) {
  return rows.length ? rows.map((r) => `<div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin-bottom:7px;background:${r.alloc > 0 ? "var(--brand-soft)" : "var(--surface)"}"><div><b class="inv-code">${esc(r.t.invoice)}</b><div class="muted">${fmtDate(r.t.date)} · ${esc(r.t.note || "")}</div></div><div class="right"><div class="muted">Sisa ${moneyHtml(r.bal)}</div><b class="num" style="color:${r.alloc >= r.bal ? "var(--green)" : "var(--orange)"}">${r.alloc > 0 ? moneyHtml(r.alloc) : "-"}</b></div></div>`).join("") : `<div class="empty">Tidak ada nota yang masih memiliki sisa piutang.</div>`;
}
function updateClientPaymentPreview(val) {
  state.clientPaymentAmount = val;
  const id = state.clientPaymentClientId;
  const total = data.tx.filter((t) => t.client === id).reduce((n, t) => n + balanceTx(t), 0);
  const amount = Number(val) || 0;
  const rows = clientPaymentRows(id, amount);
  const allocated = rows.reduce((n, r) => n + r.alloc, 0);
  const after = Math.max(0, total - allocated);
  const afterEl = document.getElementById("cpAfter");
  if (afterEl) { afterEl.innerHTML = moneyHtml(after); afterEl.style.color = after === 0 ? "var(--green)" : "var(--red)"; }
  const rowsEl = document.getElementById("cpAllocRows");
  if (rowsEl) rowsEl.innerHTML = clientPaymentAllocHtml(rows);
  const btn = document.getElementById("saveClientPayBtn");
  if (btn) btn.disabled = !amount || amount > total || allocated <= 0;
}
function clientPaymentPicker() {
  const id = state.clientPaymentClientId, c = clientById(id), total = data.tx.filter((t) => t.client === id).reduce((n, t) => n + balanceTx(t), 0);
  const amount = Number(state.clientPaymentAmount) || 0, rows = clientPaymentRows(id, amount), allocated = rows.reduce((n, r) => n + r.alloc, 0), after = Math.max(0, total - allocated);
  const rowHtml = clientPaymentAllocHtml(rows);
  return `<div class="modal open" role="dialog" aria-modal="true"><div class="modalbox md">
    <div class="modalhead"><div><b>Pembayaran Client</b><div class="muted">${esc(c?.name || "")}</div></div><button type="button" class="close" onclick="closeModal()">×</button></div>
    <div class="modalbody">
      <div class="formgrid" style="margin-bottom:12px"><div class="hint" style="margin:0"><div class="muted">Total Sisa Piutang</div><b class="num" style="font-size:18px">${moneyHtml(total)}</b></div><div class="hint" style="margin:0"><div class="muted">Sisa Setelah Bayar</div><b id="cpAfter" class="num" style="font-size:18px;color:${after === 0 ? "var(--green)" : "var(--red)"}">${moneyHtml(after)}</b></div></div>
      <div class="formgrid">
        <div class="field"><label for="cpmdate">Tanggal</label><input id="cpmdate" type="date" value="${localDateStr()}"></div>
        <div class="field"><label for="cpamount">Nominal Pembayaran</label><input id="cpamount" type="number" min="1" max="${total}" value="${amount || ""}" placeholder="Masukkan nominal" oninput="updateClientPaymentPreview(this.value)"></div>
        <div class="field"><label for="cpmethod">Metode</label><select id="cpmethod" onchange="toggleClientPaymentProof()"><option>Transfer</option>${session.role === "admin" ? `<option>Cash</option>` : ""}</select></div>
        <div class="field"><label for="cprekening">Rekening Tujuan</label><select id="cprekening">${data.accounts.filter((a) => a.status.toLowerCase() === "aktif").map((a) => `<option value="${esc(a.id)}">${esc(a.bank)} - ${esc(a.number)} · a.n. ${esc(a.owner)}</option>`).join("")}</select></div>
        <div class="field"><label for="cpproof">Bukti Transfer (maks. 3 MB)</label><input id="cpproof" type="file" accept=".jpg,.jpeg,.png,.pdf" onchange="previewClientProof(event)"><div id="cpproofname" class="muted" style="margin-top:5px"></div></div>
        <div class="field"><label for="cpnote">Catatan</label><input id="cpnote" placeholder="Keterangan pembayaran"></div>
      </div>
      <div class="hint"><b>Alokasi otomatis:</b> Dialokasikan dari invoice <b>tertua ke terbaru</b>.</div>
      <div id="cpAllocRows" style="margin-top:10px">${rowHtml}</div>
      <div class="actions" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" onclick="closeModal()">Batal</button><button type="button" id="saveClientPayBtn" class="btn primary" onclick="saveClientPayment()" ${!amount || amount > total || allocated <= 0 ? "disabled" : ""}>Simpan Pembayaran</button></div>
    </div>
  </div></div>`;
}
function toggleClientPaymentProof() { const m = document.getElementById("cpmethod")?.value, file = document.getElementById("cpproof"), r = document.getElementById("cprekening"); if (m === "Cash") { if (file) { file.value = ""; file.disabled = true; } if (r) { r.value = ""; r.disabled = true; } } else { if (file) file.disabled = false; if (r) { r.disabled = false; if (!r.value) { const a = data.accounts.find((a) => a.status.toLowerCase() === "aktif"); if (a) r.value = a.id; } } } }
function previewClientProof(e) { const f = e.target.files[0]; if (!f) return; if (f.size > 3 * 1024 * 1024) { e.target.value = ""; return toast("Bukti maksimal 3 MB.", { type: "error" }); } document.getElementById("cpproofname").textContent = f.name; }
async function saveClientPayment() {
  const clientId = state.clientPaymentClientId, amount = Number(document.getElementById("cpamount")?.value || 0), c = clientById(clientId);
  if (!clientId || !c) return toast("Client tidak ditemukan.", { type: "error" }); if (!amount) return toast("Nominal wajib diisi.", { type: "error" });
  const method = document.getElementById("cpmethod").value; if (method === "Cash" && session.role !== "admin") return toast("Cash hanya Admin.", { type: "error" });
  const date = document.getElementById("cpmdate")?.value || localDateStr(), note = document.getElementById("cpnote").value.trim(), rekeningId = method === "Transfer" ? (document.getElementById("cprekening")?.value || "") : "";
  if (method === "Transfer" && !rekeningId) return toast("Rekening tujuan wajib dipilih.", { type: "error" });
  const file = document.getElementById("cpproof")?.files?.[0]; if (file && file.size > 3 * 1024 * 1024) return toast("Bukti maksimal 3 MB.", { type: "error" });
  const batchId = makeId(); let proofPath = ""; let insertedIds = [];
  const btn = document.getElementById("saveClientPayBtn"); if (btn) { btn.disabled = true; btn.textContent = "Menyimpan..."; }
  try {
    const { data: latestTx, error: fetchErr } = await sb.from("v_transactions").select("trx_id,tanggal,no_invoice,sisa").eq("client_id", clientId);
    if (fetchErr) throw new Error("Gagal verifikasi sisa terbaru: " + fetchErr.message);
    const freshUnpaid = (latestTx || []).filter((t) => Number(t.sisa || 0) > 0).sort((a, b) => String(a.tanggal || "").localeCompare(String(b.tanggal || "")) || String(a.no_invoice || "").localeCompare(String(b.no_invoice || "")));
    const serverTotal = freshUnpaid.reduce((n, t) => n + Number(t.sisa || 0), 0);
    if (amount > serverTotal) {
      await loadFromApi(true);
      throw new Error(`Sisa piutang di server berubah. Nominal ${money(amount)} melebihi sisa aktual ${money(serverTotal)}.`);
    }
    let rem = amount;
    const allocations = freshUnpaid.map((t) => { const bal = Number(t.sisa || 0); const alloc = Math.min(rem, bal); rem -= alloc; return { id: t.trx_id, alloc }; }).filter((r) => r.alloc > 0);
    if (rem > 0 || !allocations.length) throw new Error("Nominal belum dapat dialokasikan penuh.");
    if (method === "Transfer" && file) { const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_"); proofPath = `${clientId}/${batchId}-${safeName}`; const { error: upErr } = await sb.storage.from("bukti-pembayaran").upload(proofPath, file, { upsert: false, contentType: file.type || undefined }); if (upErr) throw new Error("Upload bukti gagal: " + upErr.message); }
    const paymentRows = allocations.map((r) => ({ payment_id: makeId(), trx_id: r.id, tanggal: date, nominal: r.alloc, metode: method, jenis: "Pembayaran", rekening_id: rekeningId || null, bukti: proofPath, keterangan: note, created_by: session.id }));
    const { error: e } = await sb.from("payments").insert(paymentRows); if (e) throw e;
    insertedIds = paymentRows.map((r) => r.payment_id);
    if (method === "Transfer" && rekeningId) { for (const r of allocations) { const { error: te } = await sb.from("transactions").update({ rekening_id: rekeningId }).eq("trx_id", r.id); if (te) throw te; } }
    state.modal = null; state.clientPaymentAmount = ""; await loadFromApi(true); toast("Pembayaran client dialokasikan", { type: "success", amount, sub: `${c.name} · ${allocations.length} invoice (${method})` });
  } catch (e) {
    if (insertedIds.length) { try { await sb.from("payments").delete().in("payment_id", insertedIds); } catch (_) {} }
    if (proofPath) { try { await sb.storage.from("bukti-pembayaran").remove([proofPath]); } catch (_) {} }
    toast("Gagal simpan pembayaran: " + e.message, { type: "error" });
  }
  finally { if (btn) { btn.disabled = false; btn.textContent = "Simpan Pembayaran"; } }
}

function openClientModal(id = "") { if (id && session.role !== "admin") return toast("Edit client hanya untuk Admin.", { type: "error" }); state.clientEditId = id || null; state.modal = "client"; render(); }
function clientModal() { const c = state.clientEditId ? clientById(state.clientEditId) : null, editing = !!c; return `<div class="modal open" role="dialog" aria-modal="true"><div class="modalbox md"><div class="modalhead"><b>${editing ? "Edit Client" : "Tambah Client"}</b><button type="button" class="close" onclick="closeModal()">×</button></div><div class="modalbody"><div class="formgrid"><div class="field full"><label for="cn">Nama Client</label><input id="cn" value="${esc(c?.name || "")}"></div><div class="field"><label for="cp">PIC / Kontak</label><input id="cp" value="${esc(c?.pic || "")}"></div><div class="field"><label for="ct">No. HP</label><input id="ct" value="${esc(c?.phone || "")}"></div><div class="field full"><label for="ca">Alamat</label><input id="ca" value="${esc(c?.address || "")}"></div></div><div class="actions" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" onclick="closeModal()">Batal</button><button type="button" id="saveClientBtn" class="btn primary" onclick="saveClient()">${editing ? "Simpan Perubahan" : "Simpan"}</button></div></div></div></div>`; }
async function saveClientToSupabase() {
  const name = document.getElementById("cn").value.trim(); if (!name) throw new Error("Nama client wajib diisi.");
  const payload = { nama_client: name, pic: document.getElementById("cp").value.trim(), no_hp: document.getElementById("ct").value.trim(), alamat: document.getElementById("ca").value.trim() };
  if (state.clientEditId) { const { error } = await sb.from("clients").update(payload).eq("client_id", state.clientEditId); if (error) throw error; return "edit"; }
  const id = "CL-" + Date.now().toString().slice(-6); const { error } = await sb.from("clients").insert({ client_id: id, ...payload, status: "Aktif" }); if (error) throw error; return "add";
}
async function saveClient() {
  if (!SUPABASE_ENABLED) return toast("Isi Supabase config dulu.", { type: "error" });
  const editing = !!state.clientEditId; if (editing && session.role !== "admin") return toast("Edit client hanya Admin.", { type: "error" });
  const btn = document.getElementById("saveClientBtn"); if (btn) { btn.disabled = true; btn.textContent = "Menyimpan..."; }
  try { const mode = await saveClientToSupabase(); state.modal = null; state.clientEditId = null; await loadFromApi(true); toast(mode === "edit" ? "Client diperbarui" : "Client tersimpan", { type: "success" }); }
  catch (e) { toast("Gagal: " + e.message, { type: "error" }); }
  finally { if (btn) { btn.disabled = false; btn.textContent = editing ? "Simpan Perubahan" : "Simpan"; } }
}
async function deleteClient(id) {
  if (session.role !== "admin") return toast("Hapus client hanya untuk Admin.", { type: "error" });
  const c = clientById(id); if (!c) return;
  const txCount = data.tx.filter((t) => t.client === id).length;
  if (txCount > 0) return toast("Client tidak bisa dihapus karena sudah memiliki " + txCount + " transaksi.", { type: "error" });
  if (!confirm(`Hapus client "${c.name}"?`)) return;
  try { const { error } = await sb.from("clients").delete().eq("client_id", id); if (error) throw error; await loadFromApi(true); toast("Client dihapus", { type: "success" }); }
  catch (e) { toast("Gagal hapus client: " + e.message, { type: "error" }); }
}

function openAccountModal() { state.modal = "account"; render(); }
function accountModal() { return `<div class="modal open" role="dialog" aria-modal="true"><div class="modalbox sm"><div class="modalhead"><b>Tambah Rekening</b><button type="button" class="close" onclick="closeModal()">×</button></div><div class="modalbody"><div class="formgrid"><div class="field"><label for="ab">Bank</label><input id="ab" placeholder="BCA / BRI"></div><div class="field"><label for="an">Nomor Rekening</label><input id="an"></div><div class="field full"><label for="ao">Nama Pemilik</label><input id="ao" value="INDOMEDIA"></div></div><div class="actions" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" onclick="closeModal()">Batal</button><button type="button" id="saveAccBtn" class="btn primary" onclick="saveAccount()">Simpan</button></div></div></div></div>`; }
async function saveAccount() {
  if (!SUPABASE_ENABLED) return toast("Isi Supabase config dulu.", { type: "error" });
  const btn = document.getElementById("saveAccBtn"); if (btn) { btn.disabled = true; btn.textContent = "Menyimpan..."; }
  try { const { error } = await sb.from("accounts").insert({ rekening_id: "R" + Date.now().toString().slice(-8), bank: document.getElementById("ab").value.trim(), nomor_rekening: document.getElementById("an").value.trim(), nama_pemilik: document.getElementById("ao").value.trim(), status: "Aktif" }); if (error) throw error; state.modal = null; await loadFromApi(true); toast("Rekening tersimpan", { type: "success" }); }
  catch (e) { toast("Gagal: " + e.message, { type: "error" }); }
  finally { if (btn) { btn.disabled = false; btn.textContent = "Simpan"; } }
}

function openProductModal() { if (session.role !== "admin") return toast("Hanya Admin.", { type: "error" }); state.modal = "product"; state.productEditId = null; render(); }
function openProductEditModal(id) { if (session.role !== "admin") return toast("Hanya Admin.", { type: "error" }); state.modal = "product-edit"; state.productEditId = id; render(); }
function productModal() { const edit = state.modal === "product-edit", p = edit ? (data.products || []).find((x) => String(x.id) === String(state.productEditId)) : null; return `<div class="modal open" role="dialog" aria-modal="true"><div class="modalbox sm"><div class="modalhead"><b>${edit ? "Update Harga Produk / Jasa" : "Tambah Produk / Jasa"}</b><button type="button" class="close" onclick="closeModal()">×</button></div><div class="modalbody">${edit ? `<div class="field"><label>Nama</label><input value="${esc(p?.name || "")}" disabled></div><div class="field" style="margin-top:12px"><label for="pp">Harga Default</label><input id="pp" type="number" value="${Number(p?.price) || 0}" min="0"></div>` : `<div class="formgrid"><div class="field"><label for="pn">Nama</label><input id="pn"></div><div class="field"><label for="pu">Satuan</label><input id="pu" value="Pcs"></div><div class="field"><label for="pc">Kategori</label><input id="pc" placeholder="Outdoor / Offset / Sticker"></div><div class="field"><label for="pp">Harga Default</label><input id="pp" type="number" min="0"></div></div>`}<div class="actions" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" onclick="closeModal()">Batal</button><button type="button" id="saveProdBtn" class="btn primary" onclick="${edit ? "updateProductPrice()" : "saveProduct()"}">${edit ? "Update Harga" : "Simpan"}</button></div></div></div></div>`; }
async function saveProduct() {
  if (!SUPABASE_ENABLED) return toast("Isi Supabase config dulu.", { type: "error" }); if (session.role !== "admin") return toast("Hanya Admin.", { type: "error" });
  const btn = document.getElementById("saveProdBtn"); if (btn) { btn.disabled = true; btn.textContent = "Menyimpan..."; }
  try { const price = +document.getElementById("pp").value || 0; const { error } = await sb.from("products").insert({ product_id: "P" + Date.now().toString().slice(-8), nama: document.getElementById("pn").value.trim(), satuan: document.getElementById("pu").value.trim(), kategori: document.getElementById("pc").value.trim(), harga_default: price }); if (error) throw error; state.modal = null; await loadFromApi(true); toast("Produk tersimpan", { type: "success", amount: price || undefined }); }
  catch (e) { toast("Gagal: " + e.message, { type: "error" }); }
  finally { if (btn) { btn.disabled = false; btn.textContent = "Simpan"; } }
}
async function updateProductPrice() {
  if (!SUPABASE_ENABLED) return toast("Isi Supabase config dulu.", { type: "error" }); if (session.role !== "admin") return toast("Hanya Admin.", { type: "error" });
  const id = state.productEditId, price = +document.getElementById("pp").value || 0; if (price < 0) return toast("Harga tidak boleh negatif.", { type: "error" });
  const btn = document.getElementById("saveProdBtn"); if (btn) { btn.disabled = true; btn.textContent = "Menyimpan..."; }
  try { const { error } = await sb.from("products").update({ harga_default: price }).eq("product_id", id); if (error) throw error; state.modal = null; state.productEditId = null; await loadFromApi(true); toast("Harga produk diperbarui", { type: "success", amount: price }); }
  catch (e) { toast("Gagal update: " + e.message, { type: "error" }); }
  finally { if (btn) { btn.disabled = false; btn.textContent = "Update Harga"; } }
}

function openUserModal() { state.modal = "user"; render(); }
function userModal() { return `<div class="modal open" role="dialog" aria-modal="true"><div class="modalbox sm"><div class="modalhead"><b>Tambah User</b><button type="button" class="close" onclick="closeModal()">×</button></div><div class="modalbody"><div class="formgrid"><div class="field"><label for="un">Nama</label><input id="un"></div><div class="field"><label for="uu">Username</label><input id="uu"></div><div class="field"><label for="ue">Email Login</label><input id="ue" type="email"></div><div class="field"><label for="up">Password</label><input id="up" type="password"></div><div class="field"><label for="ur">Role</label><select id="ur"><option value="user">User</option><option value="admin">Admin</option></select></div><div class="field"><label for="us">Status</label><select id="us"><option value="Aktif">Aktif</option><option value="Nonaktif">Nonaktif</option></select></div></div><div class="actions" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn ghost" onclick="closeModal()">Batal</button><button type="button" id="saveUserBtn" class="btn primary" onclick="saveUser()">Buat User</button></div></div></div></div>`; }
async function saveUser() {
  if (!SUPABASE_ENABLED) return toast("Isi Supabase config dulu.", { type: "error" }); if (session.role !== "admin") return toast("Hanya Admin.", { type: "error" });
  const u = document.getElementById("uu").value.trim(), name = document.getElementById("un").value.trim(), email = document.getElementById("ue").value.trim(), password = document.getElementById("up").value, role = document.getElementById("ur").value, status = document.getElementById("us").value;
  if (!name || !u || !email || !password) return toast("Semua field wajib diisi.", { type: "error" }); if (password.length < 8) return toast("Password minimal 8 karakter.", { type: "error" });
  const btn = document.getElementById("saveUserBtn"); if (btn) { btn.disabled = true; btn.textContent = "Membuat..."; }
  try {
    const { data: { session: authSession }, error: sessionError } = await sb.auth.getSession();
    if (sessionError || !authSession?.access_token) throw new Error("Sesi Admin tidak ditemukan.");
    const { data, error } = await sb.functions.invoke("create-user", { body: { name, username: u, email, password, role, status }, headers: { Authorization: `Bearer ${authSession.access_token}` } });
    if (error) { let msg = error.message || "Gagal membuat User."; try { const body = await error.context?.json(); if (body?.error) msg = body.error; } catch (_) {} throw new Error(msg); }
    if (!data?.ok) throw new Error(data?.error || "Gagal membuat User.");
    state.modal = null; await loadFromApi(true); toast("User & akun login berhasil dibuat", { type: "success" });
  } catch (e) { console.error(e); toast("Gagal: " + (e.message || "Tidak dapat membuat User."), { type: "error" }); }
  finally { if (btn) { btn.disabled = false; btn.textContent = "Buat User"; } }
}

function printClientStatement(clientId) {
  const c = clientById(clientId); if (!c) return toast("Client tidak ditemukan.", { type: "error" });
  const unpaid = data.tx.filter((t) => t.client === clientId && (t.balanceApi ?? balanceTx(t)) > 0).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!unpaid.length) return toast("Semua nota client ini sudah lunas.", { type: "info" });
  const accs = (data.accounts || []).filter((a) => String(a.status || "").toLowerCase() === "aktif");
  const totAll = unpaid.reduce((a, t) => a + (t.totalApi ?? totalTx(t)), 0);
  const paidAll = unpaid.reduce((a, t) => a + (t.paidApi ?? paidTx(t.id)), 0);
  const sisaAll = unpaid.reduce((a, t) => a + (t.balanceApi ?? balanceTx(t)), 0);
  const todayStr = fmtDate(localDateStr());
  const rows = unpaid.map((t, n) => {
    const tot = t.totalApi ?? totalTx(t), paid = t.paidApi ?? paidTx(t.id), sisa = t.balanceApi ?? balanceTx(t), age = agingDays(t);
    return `<tr><td>${n + 1}</td><td><b>${esc(t.invoice)}</b></td><td>${fmtDate(t.date)}</td><td class="r">${age} hr</td><td>${esc(t.note || "-")}</td><td class="r">${money(tot)}</td><td class="r">${money(paid)}</td><td class="r"><b>${money(sisa)}</b></td></tr>`;
  }).join("");
  const w = window.open("", "_blank"); if (!w) return toast("Popup diblokir browser. Izinkan popup untuk mencetak.", { type: "error" });
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Rekap Piutang - ${esc(c.name)}</title><style>*{box-sizing:border-box}body{margin:0;background:#f4f6f9;font-family:"Inter",Arial,sans-serif;color:#0f172a;font-variant-numeric:tabular-nums}.page{width:210mm;min-height:297mm;margin:0 auto;background:#fff}.invoice{padding:30px 34px;min-height:297mm;display:flex;flex-direction:column}.hero{background:linear-gradient(135deg,#2d0718,#5c0c30);color:#fff;border-radius:14px;padding:18px 22px;display:flex;justify-content:space-between;align-items:center}.hero-brand{display:flex;align-items:center;gap:12px}.hero-brand img{width:50px;height:50px;border-radius:10px;background:#fff;padding:4px;object-fit:contain}.hero h2{margin:0;font-size:20px}.hero small{font-size:10px;letter-spacing:1.6px;color:#ff85b8;font-weight:700}.info{display:flex;justify-content:space-between;gap:20px;margin-top:18px;padding:14px 16px;border:1px solid #e5e9f0;border-radius:12px;background:#f8fafc}table{width:100%;border-collapse:collapse;margin-top:18px;font-size:11px}thead th{padding:9px 7px;background:#f8fafc;border-bottom:1.5px solid #e5e9f0;color:#64748b;font-size:10px;text-transform:uppercase;text-align:left}td{padding:9px 7px;border-bottom:1px solid #e5e9f0}.r{text-align:right!important}.totals{margin-left:auto;width:280px;margin-top:16px;border:1px solid #e5e9f0;border-radius:12px;padding:12px 16px}.line{display:flex;justify-content:space-between;padding:4px 0;font-size:12px;color:#64748b}.line b{color:#0f172a}.line.total{border-top:1.5px solid #0f172a;margin-top:6px;padding-top:8px;font-size:15px;font-weight:700;color:#ed0b68}.bank{margin-top:18px;padding:13px 16px;border:1px solid #f7c6d8;border-left:4px solid #ed0b68;border-radius:12px;background:#fff1f6;font-size:11.5px;line-height:1.5}.sigs{display:flex;justify-content:space-between;gap:24px;margin-top:30px;padding:0 16px;text-align:center}.sig-col{width:170px}.sig-title{font-size:11px;color:#64748b;margin-bottom:50px}.sig-line{border-top:1.5px solid #0f172a;padding-top:5px;font-size:11.5px;font-weight:700}.foot{margin-top:auto;padding-top:14px;border-top:1px solid #e5e9f0;font-size:10px;color:#64748b;display:flex;justify-content:space-between}@page{size:A4;margin:0}@media print{body{background:#fff}}</style></head><body><div class="page"><div class="invoice"><div class="hero"><div class="hero-brand"><img src="${location.origin}/assets/logo.webp" alt="Logo"><div><h2>INDOMEDIA</h2><small>STATEMENT OF ACCOUNT · REKAP PIUTANG</small></div></div><div style="text-align:right"><div style="font-size:10px;opacity:.75">TANGGAL CETAK</div><div style="font-size:15px;font-weight:700;margin-top:2px">${todayStr}</div><div style="font-size:11px;opacity:.85">${unpaid.length} Nota Belum Lunas</div></div></div><div class="info"><div><div style="font-size:10px;color:#64748b;font-weight:700;text-transform:uppercase">Kepada Client</div><b style="font-size:14px">${esc(c.name)}</b><div style="font-size:11.5px;color:#64748b;margin-top:2px">${esc(c.pic || "-")} · ${esc(c.phone || "-")}</div><div style="font-size:11.5px;color:#64748b">${esc(c.address || "-")}</div></div><div style="text-align:right"><div style="font-size:10px;color:#64748b;font-weight:700;text-transform:uppercase">Total Sisa Piutang</div><div style="font-size:20px;font-weight:800;color:#ed0b68;margin-top:4px">${money(sisaAll)}</div></div></div><table><thead><tr><th>No</th><th>No. Invoice</th><th>Tanggal</th><th class="r">Umur</th><th>Keterangan</th><th class="r">Total</th><th class="r">Dibayar</th><th class="r">Sisa</th></tr></thead><tbody>${rows}</tbody></table><div class="totals"><div class="line"><span>Total Tagihan</span><b>${money(totAll)}</b></div><div class="line"><span>Total Dibayar</span><b>${money(paidAll)}</b></div><div class="line total"><span>Sisa Akhir</span><span>${money(sisaAll)}</span></div></div>${accs.length ? `<div class="bank"><b style="color:#0f172a">Rekening Pembayaran Transfer</b><br>${accs.map((a) => `${esc(a.bank)} · <b>${esc(a.number)}</b> a.n. ${esc(a.owner)}`).join("<br>")}</div>` : ""}<div class="sigs"><div class="sig-col"><div class="sig-title">Penerima,</div><div class="sig-line">${esc(c.name)}</div></div><div class="sig-col"><div class="sig-title">Hormat Kami,</div><div class="sig-line">INDOMEDIA</div></div></div><div class="foot"><span>Mohon konfirmasi setelah melakukan transfer.</span><span>Dicetak oleh ${esc(session?.name || "-")} · INDOMEDIA PIUTANG</span></div></div></div><script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}

function printInvoice(id, format = "a4") {
  const t = txById(id), c = clientById(t.client), acc = data.accounts.find((a) => a.id === t.account), paid = paidTx(id), tot = totalTx(t), bal = balanceTx(t), st = statusTx(t);
  const w = window.open("", "_blank"); if (!w) return toast("Popup diblokir browser. Izinkan popup untuk mencetak.", { type: "error" });
  let html = "";
  if (format === "thermal80" || format === "thermal58") {
    const mm = format === "thermal58" ? "58mm" : "80mm";
    const rows = (t.items || []).map((i) => `<div class="it"><div><b>${esc(i.name)}</b>${i.spec ? ` <small>(${esc(i.spec)})</small>` : ""}</div><div class="row"><span>${i.qty} ${esc(i.unit)} × ${money(i.price)}${i.discount ? ` -${i.discount}%` : ""}</span><b>${money(i.qty * i.price * (1 - (i.discount || 0) / 100))}</b></div></div>`).join("");
    html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(t.invoice)}</title><style>*{box-sizing:border-box}body{margin:0;background:#f4f4f5;font-family:"Inter",Arial,sans-serif;color:#111;font-variant-numeric:tabular-nums}.ticket{width:${mm};margin:8px auto;background:#fff;padding:10px 9px;font-size:11px;line-height:1.4}.ctr{text-align:center}.ctr img{width:38px;height:38px;object-fit:contain;margin-bottom:3px}.dash{border-top:1px dashed #999;margin:8px 0}.row{display:flex;justify-content:space-between;gap:6px}.it{margin-bottom:6px}.tot{font-size:13px;font-weight:800}@page{size:${mm} auto;margin:2mm}@media print{body{background:#fff}.ticket{margin:0;width:100%}}</style></head><body><div class="ticket"><div class="ctr"><img src="${location.origin}/assets/logo.webp" alt="Logo"><div style="font-weight:800;font-size:13px">INDOMEDIA</div><div style="font-size:9px;letter-spacing:1.4px;color:#ed0b68;font-weight:700">PERCETAKAN</div></div><div class="dash"></div><div class="row"><span>No</span><b>${esc(t.invoice)}</b></div><div class="row"><span>Tgl</span><span>${fmtDate(t.date)}</span></div><div class="row"><span>Client</span><b>${esc(c?.name || "-")}</b></div><div class="row"><span>Status</span><b>${esc(st)}</b></div><div class="dash"></div>${rows}<div class="dash"></div><div class="row"><span>Total</span><b>${money(tot)}</b></div><div class="row"><span>Dibayar</span><span>${money(paid)}</span></div><div class="row tot"><span>Sisa</span><span>${money(bal)}</span></div>${acc ? `<div class="dash"></div><div class="ctr" style="font-size:10px"><b>Transfer ${esc(acc.bank)}</b><br>${esc(acc.number)} a.n. ${esc(acc.owner)}</div>` : ""}<div class="dash"></div><div class="ctr" style="font-size:9px;color:#666">Terima kasih · ${esc(session?.name || "-")}</div></div><script>window.onload=()=>window.print()<\/script></body></html>`;
  } else if (format === "dotmatrix") {
    const rows = (t.items || []).map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.name)}</td><td>${esc(i.spec || "-")}</td><td class="r">${i.qty} ${esc(i.unit)}</td><td class="r">${money(i.price)}</td><td class="r">${i.discount || 0}%</td><td class="r">${money(i.qty * i.price * (1 - (i.discount || 0) / 100))}</td></tr>`).join("");
    html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(t.invoice)}</title><style>*{box-sizing:border-box}body{margin:0;font-family:"Courier New",Courier,monospace;color:#000;font-size:11.5px;background:#fff}.nota{width:210mm;min-height:140mm;margin:0 auto;padding:12mm 14mm}.head{display:flex;justify-content:space-between;border-bottom:1.5px solid #000;padding-bottom:8px;margin-bottom:10px}.meta{display:flex;justify-content:space-between;margin-bottom:10px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #000;padding:5px 7px;text-align:left}.r{text-align:right}.bot{display:flex;justify-content:space-between;align-items:flex-end;margin-top:14px}.sigs{display:flex;gap:42px;text-align:center}.sig-box{width:120px;border-top:1px solid #000;padding-top:4px;margin-top:38px;font-size:10.5px}.tots{width:240px}.tots .row{display:flex;justify-content:space-between;padding:3px 0}.tots .grand{border-top:1.5px solid #000;font-weight:700;padding-top:5px;margin-top:3px}@page{size:210mm 148mm;margin:0}</style></head><body><div class="nota"><div class="head"><div><b style="font-size:15px">INDOMEDIA PERCETAKAN</b><br>Nota Piutang / Tagihan</div><div style="text-align:right"><b>${esc(t.invoice)}</b><br>${fmtDate(t.date)} · ${esc(st)}</div></div><div class="meta"><div>Kepada: <b>${esc(c?.name || "-")}</b> (${esc(c?.address || "-")})</div><div>${acc ? `Transfer: ${esc(acc.bank)} ${esc(acc.number)} a.n. ${esc(acc.owner)}` : ""}</div></div><table><thead><tr><th>No</th><th>Barang / Jasa</th><th>Spesifikasi</th><th class="r">Qty</th><th class="r">Harga</th><th class="r">Disk</th><th class="r">Subtotal</th></tr></thead><tbody>${rows}</tbody></table><div class="bot"><div class="sigs"><div><div class="sig-box">Penerima</div></div><div><div class="sig-box">Hormat Kami</div></div></div><div class="tots"><div class="row"><span>Total</span><b>${money(tot)}</b></div><div class="row"><span>Dibayar</span><span>${money(paid)}</span></div><div class="row grand"><span>Sisa</span><span>${money(bal)}</span></div></div></div></div><script>window.onload=()=>window.print()<\/script></body></html>`;
  } else {
    const items = (t.items || []).map((i, n) => `<tr><td>${n + 1}</td><td><b>${esc(i.name)}</b></td><td>${esc(i.spec || "-")}</td><td class="r">${i.qty} ${esc(i.unit)}</td><td class="r">${money(i.price)}</td><td class="r">${i.discount || 0}%</td><td class="r"><b>${money(i.qty * i.price * (1 - (i.discount || 0) / 100))}</b></td></tr>`).join("");
    const stCls = st === "LUNAS" ? "g" : st === "BELUM BAYAR" ? "r" : "o";
    html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(t.invoice)}</title><style>*{box-sizing:border-box}body{margin:0;background:#f4f6f9;font-family:"Inter",Arial,sans-serif;color:#0f172a;font-variant-numeric:tabular-nums}.page{width:210mm;min-height:297mm;margin:0 auto;background:#fff}.invoice{padding:32px 36px;min-height:297mm;display:flex;flex-direction:column}.hero{background:linear-gradient(135deg,#2d0718,#5c0c30);color:#fff;border-radius:14px;padding:20px 24px;display:flex;justify-content:space-between;align-items:center}.hero-brand{display:flex;align-items:center;gap:12px}.hero-brand img{width:54px;height:54px;border-radius:10px;background:#fff;padding:4px;object-fit:contain}.hero h2{margin:0;font-size:21px;letter-spacing:-.3px}.hero small{font-size:10px;letter-spacing:1.8px;color:#ff85b8;font-weight:700}.meta{text-align:right}.meta .no{font-size:16px;font-weight:700;margin-top:3px}.info{display:flex;justify-content:space-between;gap:20px;margin-top:20px;padding:14px 16px;border:1px solid #e5e9f0;border-radius:12px;background:#f8fafc}.pill{display:inline-block;padding:3px 10px;border-radius:99px;font-size:10px;font-weight:700}.pill.g{background:#ecfdf5;color:#10b981}.pill.o{background:#fffbeb;color:#f59e0b}.pill.r{background:#fef2f2;color:#ef4444}table{width:100%;border-collapse:collapse;margin-top:20px;font-size:11.5px}thead th{padding:10px 8px;background:#f8fafc;border-bottom:1.5px solid #e5e9f0;color:#64748b;font-size:10px;text-transform:uppercase;text-align:left}td{padding:10px 8px;border-bottom:1px solid #e5e9f0}.r{text-align:right!important}.totals{margin-left:auto;width:280px;margin-top:18px;border:1px solid #e5e9f0;border-radius:12px;padding:12px 16px}.line{display:flex;justify-content:space-between;padding:4px 0;font-size:12px;color:#64748b}.line b{color:#0f172a}.line.total{border-top:1.5px solid #0f172a;margin-top:6px;padding-top:8px;font-size:15px;font-weight:700;color:#ed0b68}.bank{margin-top:20px;padding:14px 16px;border:1px solid #f7c6d8;border-left:4px solid #ed0b68;border-radius:12px;background:#fff1f6;font-size:11.5px}.sigs{display:flex;justify-content:space-between;gap:24px;margin-top:34px;padding:0 16px;text-align:center}.sig-col{width:170px}.sig-title{font-size:11px;color:#64748b;margin-bottom:54px}.sig-line{border-top:1.5px solid #0f172a;padding-top:5px;font-size:11.5px;font-weight:700}.foot{margin-top:auto;padding-top:14px;border-top:1px solid #e5e9f0;font-size:10px;color:#64748b;display:flex;justify-content:space-between}@page{size:A4;margin:0}@media print{body{background:#fff}}</style></head><body><div class="page"><div class="invoice"><div class="hero"><div class="hero-brand"><img src="${location.origin}/assets/logo.webp" alt="Logo"><div><h2>INDOMEDIA</h2><small>PERCETAKAN · INVOICE RESMI</small></div></div><div class="meta"><div style="font-size:10px;opacity:.75">NO. INVOICE</div><div class="no">${esc(t.invoice)}</div><div style="font-size:11px;opacity:.85">${fmtDate(t.date)}</div></div></div><div class="info"><div><div style="font-size:10px;color:#64748b;font-weight:700;text-transform:uppercase">Tagihan Kepada</div><b style="font-size:14px">${esc(c?.name || "-")}</b><div style="font-size:11.5px;color:#64748b;margin-top:2px">${esc(c?.address || "-")}</div></div><div style="text-align:right"><div style="font-size:10px;color:#64748b;font-weight:700;text-transform:uppercase;margin-bottom:4px">Status Pembayaran</div><span class="pill ${stCls}">${esc(st)}</span></div></div><table><thead><tr><th style="width:32px">No</th><th>Barang / Jasa</th><th>Spesifikasi</th><th class="r">Qty</th><th class="r">Harga</th><th class="r">Diskon</th><th class="r">Subtotal</th></tr></thead><tbody>${items}</tbody></table><div class="totals"><div class="line"><span>Total</span><b>${money(tot)}</b></div><div class="line"><span>Sudah Dibayar</span><b>${money(paid)}</b></div><div class="line total"><span>Sisa Piutang</span><span>${money(bal)}</span></div></div>${acc ? `<div class="bank"><b style="color:#0f172a">Pembayaran Transfer</b><br>${esc(acc.bank)} · <b>${esc(acc.number)}</b> a.n. ${esc(acc.owner)}</div>` : ""}<div class="sigs"><div class="sig-col"><div class="sig-title">Penerima,</div><div class="sig-line">${esc(c?.name || "...................")}</div></div><div class="sig-col"><div class="sig-title">Hormat Kami,</div><div class="sig-line">INDOMEDIA</div></div></div><div class="foot"><span>Terima kasih atas kepercayaan Anda.</span><span>Dicetak oleh ${esc(session?.name || "-")} · INDOMEDIA PIUTANG</span></div></div></div><script>window.onload=()=>window.print()<\/script></body></html>`;
  }
  w.document.write(html);
  w.document.close();
}

restoreAuth();
