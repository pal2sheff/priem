// ИИ-коннектор «Анкета первичного приёма» — MCP-сервер (Streamable HTTP, ответы JSON) для Claude и ChatGPT.
// Только чтение: список анкет, анкета целиком, данные для записи в медкарту.
// Доступ — по ключу коннектора в адресе (…/priem-mcp/<ключ>); ключ выдаёт врач в кабинете и может отозвать.
import { computeScores, answerOf } from "./engine.js";
import { buildReport, reportText, sexLabel } from "./report.js";

const SITE = "https://pal2sheff.github.io/priem/";
const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

export const RECORD_TEMPLATE = `Составь черновик записи первичного приёма для медицинской карты по данным анкеты пациента.
Правила:
1. Используй только сведения из анкеты; ничего не придумывай. Всё, что сообщил пациент, — «со слов пациента».
2. Не ставь диагнозы и не назначай лечение. Объективный осмотр, диагноз и план оставь пустыми: «[заполнить на приёме]».
3. Пиши кратко, медицинским языком, по-русски, без ФИО (пациент обозначен кодом).
4. Баллы опросников приводи с названием шкалы и градацией; это ориентир для врача, не диагноз.
5. Если в анкете есть тревожные признаки (например, PHQ-9, вопрос 9 > 0), вынеси их первой строкой раздела «Обратить внимание».

Структура записи:
- Дата анкеты, код пациента, возраст, пол.
- Жалобы (основная и дополнительные, давность, выраженность по шкале 0–10).
- Анамнез заболевания (что беспокоит, с какого времени).
- Анамнез жизни: хронические заболевания; операции, травмы, госпитализации; наследственность; аллергологический анамнез; постоянные лекарства, БАДы, гормоны; питание и пищеварение; алкоголь и курение; сон; работа и физическая активность.
- Для женщин — акушерско-гинекологический анамнез и симптомы менопаузы; для мужчин — андрологический и урологический (эрекция, мочеиспускание).
- Данные со слов пациента: рост, вес, ИМТ, окружность талии, АД, пульс.
- Опросники: GAD-7, PHQ-2/PHQ-9, ISI, STOP-Bang, MRS, МИЭФ-5, IPSS — только заполненные.
- Обследования за последний год (со слов).
- Обратить внимание на приёме.
- Объективный статус: [заполнить на приёме]. Диагноз: [заполнить на приёме]. План обследования и лечения: [заполнить на приёме].`;

const TOOLS = [
  {
    name: "list_questionnaires",
    title: "Список анкет",
    description: "Список отправленных анкет первичного приёма клиники LMB (новые сверху): номер, дата, код пациента, пометка врача, пол, возраст и баллы опросников, требующие внимания.",
    inputSchema: { type: "object", properties: {
      limit: { type: "integer", minimum: 1, maximum: 200, description: "Сколько анкет вернуть (по умолчанию 20)" },
      days: { type: "integer", minimum: 1, maximum: 365, description: "Только анкеты за последние N дней" },
      only_flagged: { type: "boolean", description: "Только анкеты, где есть отметки «обратить внимание»" },
    } },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_questionnaire",
    title: "Анкета пациента",
    description: "Анкета целиком: основные данные, рассчитанные баллы опросников (ИМТ, GAD-7, PHQ-9, ISI, STOP-Bang, MRS, МИЭФ-5, IPSS) и все ответы по разделам. Укажите номер анкеты или код пациента.",
    inputSchema: { type: "object", properties: {
      id: { type: "integer", description: "Номер анкеты" },
      code: { type: "string", description: "Код пациента (4–8 цифр); берётся последняя анкета с этим кодом" },
    } },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "prepare_medical_record",
    title: "Данные для записи в медкарту",
    description: "Анкета пациента вместе с шаблоном и правилами записи первичного приёма в медицинскую карту. Используйте, чтобы составить черновик записи: жалобы, анамнез, данные со слов пациента, опросники, на что обратить внимание.",
    inputSchema: { type: "object", properties: {
      id: { type: "integer", description: "Номер анкеты" },
      code: { type: "string", description: "Код пациента; берётся последняя анкета с этим кодом" },
    } },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "search",
    title: "Поиск анкет",
    description: "Поиск анкет по коду пациента, пометке врача или тексту ответов. Возвращает список результатов с id для инструмента fetch.",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "Код пациента, слово из пометки или ответа" } }, required: ["query"] },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "fetch",
    title: "Открыть анкету",
    description: "Полный текст анкеты по id из результатов search.",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "id анкеты из search" } }, required: ["id"] },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

const PROMPTS = [{
  name: "zapis_v_medkartu",
  title: "Запись первичного приёма в медкарту",
  description: "Черновик записи в медицинскую карту по анкете пациента",
  arguments: [{ name: "id", description: "Номер анкеты (или код пациента)", required: true }],
}];

const flagged = (form, s) => computeScores(form, s.answers)
  .filter((x) => x.alert || (!x.partial && /выраж|тяж|высок|ожирение|положительный|умеренн|дисфункция/.test(x.label || "") && !/нет признаков/.test(x.label || "")))
  .map((x) => `${x.title.replace(/\s*\(.*$/, "")}${x.value !== "" ? ` ${String(x.value).replace(".", ",")}${x.max ? `/${x.max}` : ""}` : ""}${x.label ? ` (${x.label})` : ""}`);

function summaryLine(form, s) {
  const r = buildReport(form, s, s.note);
  const sex = sexLabel(form, s.answers);
  const age = answerOf(form, s.answers, "age");
  const f = flagged(form, s);
  return `№ ${r.id} · ${r.created} · ${r.who}${s.note ? ` · пометка: ${s.note}` : ""}${sex ? ` · пол ${sex}` : ""}${age ? ` · ${age} лет` : ""}`
    + (f.length ? `\n  обратить внимание: ${f.join("; ")}` : "");
}

export function createHandler({ rpc, form }) {
  const text = (t) => ({ content: [{ type: "text", text: t }] });
  const fail = (t) => ({ content: [{ type: "text", text: t }], isError: true });

  async function findOne(key, { id, code }) {
    if (id) return await rpc("pr_connector_get", { p_key: key, p_id: Number(id) });
    if (code) {
      const list = await rpc("pr_connector_list", { p_key: key, p_limit: 500 });
      return list.find((s) => String(answerOf(form, s.answers, "code") || "") === String(code).trim()) || null;
    }
    return null;
  }

  async function callTool(key, name, args = {}) {
    if (name === "list_questionnaires") {
      let list = await rpc("pr_connector_list", { p_key: key, p_limit: Math.min(Number(args.limit) || 20, 200) });
      if (args.days) list = list.filter((s) => Date.now() - new Date(s.created_at).getTime() <= args.days * 864e5);
      if (args.only_flagged) list = list.filter((s) => flagged(form, s).length);
      return text(list.length ? list.map((s) => summaryLine(form, s)).join("\n") : "Анкет не найдено.");
    }
    if (name === "get_questionnaire" || name === "prepare_medical_record") {
      if (!args.id && !args.code) return fail("Укажите номер анкеты (id) или код пациента (code).");
      const s = await findOne(key, args);
      if (!s) return fail("Анкета не найдена.");
      const body = reportText(buildReport(form, s, s.note));
      return text(name === "prepare_medical_record" ? `${RECORD_TEMPLATE}\n\n=== АНКЕТА ===\n${body}` : body);
    }
    if (name === "search") {
      const q = String(args.query || "").trim().toLowerCase();
      const list = await rpc("pr_connector_list", { p_key: key, p_limit: 500 });
      const hits = list.filter((s) => !q || [String(s.id), answerOf(form, s.answers, "code") || "", s.note || "", JSON.stringify(s.answers)]
        .some((v) => String(v).toLowerCase().includes(q))).slice(0, 20);
      const results = hits.map((s) => { const r = buildReport(form, s, s.note); return { id: String(s.id), title: `Анкета № ${s.id} — ${r.who}, ${r.created}`, url: `${SITE}#/doctor/${s.id}` }; });
      return text(JSON.stringify({ results }));
    }
    if (name === "fetch") {
      const s = await findOne(key, { id: args.id });
      if (!s) return fail("Анкета не найдена.");
      const r = buildReport(form, s, s.note);
      return text(JSON.stringify({ id: String(s.id), title: `Анкета № ${s.id} — ${r.who}, ${r.created}`, text: reportText(r), url: `${SITE}#/doctor/${s.id}`, metadata: { code: r.code, note: r.note } }));
    }
    return fail(`Неизвестный инструмент: ${name}`);
  }

  async function handleRpc(key, msg) {
    const { id, method, params = {} } = msg;
    const ok = (result) => ({ jsonrpc: "2.0", id, result });
    const err = (code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
    try {
      switch (method) {
        case "initialize": {
          const v = VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0];
          return ok({ protocolVersion: v, capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
            serverInfo: { name: "lmb-priem", title: "Анкета первичного приёма клиники LMB", version: "1.0.0" },
            instructions: "Анкеты пациентов клиники LMB перед первичным приёмом (только чтение). Пациенты обозначены кодами, без ФИО. "
              + "Для записи в медкарту используйте prepare_medical_record или подсказку zapis_v_medkartu. Баллы опросников — ориентир для врача, не диагноз." });
        }
        case "ping": return ok({});
        case "tools/list": return ok({ tools: TOOLS });
        case "tools/call": return ok(await callTool(key, params.name, params.arguments || {}));
        case "prompts/list": return ok({ prompts: PROMPTS });
        case "prompts/get": {
          const a = String((params.arguments && params.arguments.id) || "").trim();
          // сначала как номер анкеты, затем как код пациента
          const s = (/^\d+$/.test(a) && await findOne(key, { id: a })) || await findOne(key, { code: a });
          if (!s) return err(-32602, "Анкета не найдена");
          return ok({ description: "Запись первичного приёма", messages: [{ role: "user", content: { type: "text",
            text: `${RECORD_TEMPLATE}\n\n=== АНКЕТА ===\n${reportText(buildReport(form, s, s.note))}` } }] });
        }
        case "resources/list": return ok({ resources: [] });
        case "resources/templates/list": return ok({ resourceTemplates: [] });
        default: return err(-32601, `Метод не поддерживается: ${method}`);
      }
    } catch (e) {
      if (e && e.denied) return err(-32001, "Ключ коннектора недействителен или отозван. Создайте новый в кабинете врача.");
      return err(-32603, (e && e.message) || "Внутренняя ошибка");
    }
  }

  const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, GET, OPTIONS, DELETE",
    "Access-Control-Allow-Headers": "content-type, authorization, mcp-session-id, mcp-protocol-version, accept" };
  const json = (status, body) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

  return async function handle(req) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const url = new URL(req.url);
    const parts = url.pathname.split("/").filter(Boolean);
    const auth = req.headers.get("authorization") || "";
    const key = (parts.find((p) => /^[0-9a-f]{64}$/.test(p))) || (auth.match(/^Bearer\s+([0-9a-f]{64})$/i) || [])[1] || "";
    if (!key) return json(404, { error: "not found" }); // без ключа — как будто адреса нет (и без запроса OAuth)
    if (req.method === "GET") return json(405, { error: "Используйте POST (MCP Streamable HTTP)" });
    if (req.method === "DELETE") return json(200, {});
    if (req.method !== "POST") return json(405, { error: "method not allowed" });
    let body;
    try { body = await req.json(); } catch { return json(400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }
    const batch = Array.isArray(body) ? body : [body];
    const replies = [];
    for (const m of batch) {
      if (!m || m.jsonrpc !== "2.0" || !m.method) { replies.push({ jsonrpc: "2.0", id: m && m.id !== undefined ? m.id : null, error: { code: -32600, message: "Invalid Request" } }); continue; }
      if (m.id === undefined || m.id === null) continue; // уведомление — ответ не нужен
      replies.push(await handleRpc(key, m));
    }
    if (!replies.length) return new Response(null, { status: 202, headers: CORS });
    return json(200, Array.isArray(body) ? replies : replies[0]);
  };
}

// Вызов функций базы (PostgREST RPC) с публичным ключом проекта.
export function makeRpc(baseUrl, apiKey) {
  return async (fn, args) => {
    const headers = { apikey: apiKey, "Content-Type": "application/json" };
    if (apiKey.startsWith("eyJ")) headers.Authorization = `Bearer ${apiKey}`;
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/rest/v1/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(args) });
    const j = await res.json().catch(() => null);
    if (!res.ok) {
      const e = new Error((j && j.message) || `Ошибка базы (${res.status})`);
      e.denied = res.status === 401 || res.status === 403 || (j && j.code === "42501");
      throw e;
    }
    return j;
  };
}
