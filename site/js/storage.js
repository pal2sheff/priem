// Хранилище анкеты «Первичный приём»: Supabase (рабочая версия) или localStorage (демо).
// Пациент может только отправить анкету; читать анкеты может только врач с токеном,
// выданным после ввода кода активации.
const CFG = window.PRIEM_CONFIG || { mode: "demo" };
export const DEMO = CFG.mode !== "supabase";

const KEY_TOKEN = "pr.doctorToken";
const KEY_DEMO = "pr.demoSubmissions";
export const KEY_DRAFT = "pr.draft";

export function safeGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
export function safeSet(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } }
export function safeDel(key) { try { localStorage.removeItem(key); } catch { /* ignore */ } }
const token = () => safeGet(KEY_TOKEN) || "";

async function rpc(fn, args, keepalive = false) {
  const key = CFG.supabaseKey || "";
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  let res;
  try {
    res = await fetch(`${String(CFG.supabaseUrl || "").replace(/\/$/, "")}/rest/v1/rpc/${fn}`, {
      method: "POST", headers, body: JSON.stringify(args), cache: "no-store", keepalive,
    });
  } catch {
    throw new Error("Нет соединения с сервером. Проверьте интернет и повторите попытку — ответы сохранены на этом устройстве.");
  }
  let json = null;
  try { json = await res.json(); } catch { /* пустой ответ */ }
  if (!res.ok) {
    const denied = res.status === 401 || res.status === 403 || (json && json.code === "42501");
    const err = new Error(denied ? "Доступ запрещён" : (json && json.code === "P0001" && json.message) || `Ошибка сервера (${res.status})`);
    err.status = denied ? 403 : res.status;
    throw err;
  }
  return json;
}

const supa = {
  submit: (answers, version, link) => rpc("pr_submit", { p_answers: answers, p_version: version, p_token: link || null }),
  linkInfo: (link) => rpc("pr_link_info", { p_token: link }),
  codeCheck: (code) => rpc("pr_code_check", { p_code: code }),
  draftSave: (link, d, keepalive) => rpc("pr_draft_save", { p_token: link, p_draft: d }, keepalive),
  codes: () => rpc("pr_doctor_codes", { p_token: token() }),
  newCode: (note) => rpc("pr_doctor_new_code", { p_token: token(), p_note: note || null }),
  updateCode: (code, note) => rpc("pr_doctor_update_code", { p_token: token(), p_code: code, p_note: note || null }),
  deleteCode: (code) => rpc("pr_doctor_delete_code", { p_token: token(), p_code: code }),
  setShort: (code, short) => rpc("pr_doctor_set_short", { p_token: token(), p_code: code, p_short: short || null }),
  connectors: () => rpc("pr_doctor_connectors", { p_token: token() }),
  newConnector: (label) => rpc("pr_doctor_new_connector", { p_token: token(), p_label: label || null }),
  revokeConnector: (id) => rpc("pr_doctor_revoke_connector", { p_token: token(), p_id: id }),
  connectorUrl: (key) => `${String(CFG.supabaseUrl || "").replace(/\/$/, "")}/functions/v1/priem-mcp/${key}`,
  async doctorCheck() {
    if (!token()) return false;
    try { const ok = await rpc("pr_doctor_check", { p_token: token() }); if (!ok) safeDel(KEY_TOKEN); return !!ok; } catch { return false; }
  },
  async doctorActivate(code) {
    const r = await rpc("pr_doctor_activate", { p_code: code });
    if (!r || !r.token) throw new Error((r && r.error) || "Не удалось открыть кабинет врача");
    if (!safeSet(KEY_TOKEN, r.token)) throw new Error("Браузер не позволяет сохранить настройки (возможно, включён приватный режим).");
  },
  async doctorLogout() { try { await rpc("pr_doctor_logout", { p_token: token() }); } finally { safeDel(KEY_TOKEN); } },
  list: () => rpc("pr_doctor_list", { p_token: token() }),
  remove: (id) => rpc("pr_doctor_delete", { p_token: token(), p_id: id }),
};

// Демо: всё хранится в этом браузере, код врача — demo.
const KEY_DEMO_CODES = "pr.demoCodes";
const demoList = () => { try { return JSON.parse(safeGet(KEY_DEMO) || "[]"); } catch { return []; } };
const demoCodes = () => { try { return JSON.parse(safeGet(KEY_DEMO_CODES) || "[]"); } catch { return []; } };
const saveCodes = (c) => safeSet(KEY_DEMO_CODES, JSON.stringify(c));
const USED = "Анкета по этому коду уже отправлена. Если нужно заполнить заново, попросите новую ссылку.";
const BADLINK = "Ссылка недействительна. Попросите у координатора новую.";
const NOCODE = "Код не найден. Проверьте код или попросите у координатора ссылку.";
const local = {
  async submit(answers, version, link, codeId) {
    const codes = demoCodes();
    const c = link ? codes.find((x) => x.token === link) : codes.find((x) => Object.values(answers).includes(x.code));
    if (link && !c) throw new Error(BADLINK);
    if (!c) throw new Error(NOCODE);
    if (c.used_at) throw new Error(USED);
    const list = demoList();
    const id = list.reduce((m, x) => Math.max(m, x.id), 0) + 1;
    if (codeId) answers = { ...answers, [codeId]: c.code };
    list.push({ id, created_at: new Date().toISOString(), version, answers });
    safeSet(KEY_DEMO, JSON.stringify(list));
    c.used_at = new Date().toISOString(); c.submission_id = id; c.draft = null; saveCodes(codes);
    return { id };
  },
  async linkInfo(link) { const c = demoCodes().find((x) => x.token === link); return c ? { code: c.code, used: !!c.used_at, draft: c.used_at ? null : c.draft || null } : { error: BADLINK }; },
  async draftSave(link, d) { const cs = demoCodes(); const c = cs.find((x) => x.token === link && !x.used_at); if (!c) return false; c.draft = d; c.draft_at = new Date().toISOString(); saveCodes(cs); return true; },
  async codeCheck(code) { const c = demoCodes().find((x) => x.code === String(code).trim()); return !c ? { error: NOCODE } : c.used_at ? { error: USED } : { ok: true }; },
  codes: async () => demoCodes().slice().reverse(),
  async newCode(note) {
    const codes = demoCodes();
    let code;
    do { code = String(1000 + Math.floor(Math.random() * 9000)); } while (codes.some((x) => x.code === code));
    const abc = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    const token = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => abc[b % 32]).join("");
    codes.push({ code, token, note: note || null, created_at: new Date().toISOString(), used_at: null, submission_id: null });
    saveCodes(codes);
    return { code, token };
  },
  async updateCode(code, note) { const c = demoCodes(); const x = c.find((y) => y.code === code); if (x) { x.note = note || null; saveCodes(c); } return !!x; },
  async deleteCode(code) { const c = demoCodes(); const n = c.filter((x) => !(x.code === code && !x.used_at)); saveCodes(n); return n.length !== c.length; },
  doctorCheck: async () => !!token(),
  async setShort(code, short) { const c = demoCodes(); const x = c.find((y) => y.code === code); if (x) { x.short_url = short || null; saveCodes(c); } return !!x; },
  connectors: async () => [],
  async newConnector() { throw new Error("ИИ-коннектор работает только с рабочей базой, не в демо-версии."); },
  revokeConnector: async () => true,
  connectorUrl: (key) => `https://<проект>.supabase.co/functions/v1/priem-mcp/${key}`,
  async doctorActivate(code) {
    if (String(code).trim().toLowerCase() !== "demo") throw new Error("В демо-версии код врача: demo");
    safeSet(KEY_TOKEN, "demo");
  },
  doctorLogout: async () => safeDel(KEY_TOKEN),
  list: async () => demoList().slice().reverse(),
  async remove(id) { safeSet(KEY_DEMO, JSON.stringify(demoList().filter((x) => x.id !== id))); return true; },
};

// Короткая ссылка через clck.ru (Яндекс): адрес вида https://clck.ru/XXXXXX. null — если сервис недоступен.
export async function shortenUrl(url) {
  if (DEMO) return null;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch(`https://clck.ru/--?url=${encodeURIComponent(url)}`, { signal: ctl.signal, referrerPolicy: "no-referrer", cache: "no-store" });
    clearTimeout(t);
    const text = (await res.text()).trim();
    return res.ok && /^https:\/\/clck\.ru\/[A-Za-z0-9_-]{3,20}$/.test(text) ? text : null;
  } catch { return null; }
}

export const api = DEMO ? local : supa;
