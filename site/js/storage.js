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

async function rpc(fn, args) {
  const key = CFG.supabaseKey || "";
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  let res;
  try {
    res = await fetch(`${String(CFG.supabaseUrl || "").replace(/\/$/, "")}/rest/v1/rpc/${fn}`, {
      method: "POST", headers, body: JSON.stringify(args), cache: "no-store",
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
  submit: (answers, version) => rpc("pr_submit", { p_answers: answers, p_version: version }),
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
const demoList = () => { try { return JSON.parse(safeGet(KEY_DEMO) || "[]"); } catch { return []; } };
const local = {
  async submit(answers, version) {
    const list = demoList();
    const id = list.reduce((m, x) => Math.max(m, x.id), 0) + 1;
    list.push({ id, created_at: new Date().toISOString(), version, answers });
    safeSet(KEY_DEMO, JSON.stringify(list));
    return { id };
  },
  doctorCheck: async () => !!token(),
  async doctorActivate(code) {
    if (String(code).trim().toLowerCase() !== "demo") throw new Error("В демо-версии код врача: demo");
    safeSet(KEY_TOKEN, "demo");
  },
  doctorLogout: async () => safeDel(KEY_TOKEN),
  list: async () => demoList().slice().reverse(),
  async remove(id) { safeSet(KEY_DEMO, JSON.stringify(demoList().filter((x) => x.id !== id))); return true; },
};

export const api = DEMO ? local : supa;
