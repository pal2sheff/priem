// Отчёт по анкете без интерфейса: используется для PDF в кабинете врача и в ИИ-коннекторе (MCP).
import { OTHER, answerOf, roleItem, optionValue, computeScores } from "./engine.js";

export function answerText(it, ans) {
  const v = ans[it.id];
  if (v === undefined || v === null || v === "") return "";
  let t = Array.isArray(v) ? v.join("; ") : String(v);
  if (ans[it.id + OTHER]) t = t.replace("Другое", `Другое: ${ans[it.id + OTHER]}`);
  if (it.type === "scale") t = `${v} из ${it.max}`;
  return t;
}

export const sexLabel = (form, ans) => {
  const it = roleItem(form, "sex");
  const v = it && optionValue(it, ans[it.id]);
  return v === "female" ? "женский" : v === "male" ? "мужской" : "";
};

const fmtDT = (iso) => {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

// s: { id, created_at, answers }, note — пометка врача к коду (необязательно)
export function buildReport(form, s, note = "") {
  const ans = s.answers || {};
  const code = answerOf(form, ans, "code");
  const name = answerOf(form, ans, "name");
  const key = [["Возраст", "age", " лет"], ["Пол", null, ""], ["Рост", "height", " см"], ["Вес", "weight", " кг"],
    ["Окружность талии", "waist", " см"], ["Артериальное давление", "bp", " мм рт. ст."], ["Пульс в покое", "pulse", " уд/мин"]]
    .map(([t, r, u]) => [t, r ? (answerOf(form, ans, r) ? `${answerOf(form, ans, r)}${u}` : "") : sexLabel(form, ans)])
    .filter(([, v]) => v);
  const sections = form.sections.map((sec) => ({
    title: sec.title || "Начало",
    rows: sec.items.filter((it) => it.type !== "info" && it.role !== "code" && it.role !== "name" && answerText(it, ans))
      .map((it) => [it.label, answerText(it, ans)]),
  })).filter((x) => x.rows.length);
  return {
    title: form.title, id: s.id, created: fmtDT(s.created_at), created_at: s.created_at,
    who: name ? String(name) : code ? `Код ${code}` : "—", code: code ? String(code) : "", note: note || "",
    key, scores: computeScores(form, ans), sections,
  };
}

const scoreLine = (sc) => `${sc.title}${sc.value !== "" ? `: ${String(sc.value).replace(".", ",")}${sc.max ? ` из ${sc.max}` : sc.unit ? ` ${sc.unit}` : ""}` : ""}`
  + `${sc.label ? ` — ${sc.label}` : ""}${sc.extra ? `; ${sc.extra}` : ""}${sc.note ? ` (${sc.note})` : ""}`;

// Текст для ИИ-ассистента или выгрузки: все ответы пациента и расчёты.
export function reportText(r) {
  const out = [`${r.title}`, `Анкета № ${r.id} от ${r.created}. ${r.who}${r.note ? `. Пометка врача: ${r.note}` : ""}`, ""];
  if (r.key.length) out.push("ОСНОВНЫЕ ДАННЫЕ (со слов пациента)", ...r.key.map(([k, v]) => `- ${k}: ${v}`), "");
  if (r.scores.length) out.push("ОПРОСНИКИ И РАСЧЁТЫ (подсказка для врача, не диагноз)", ...r.scores.map((sc) => `- ${scoreLine(sc)}`), "");
  for (const sec of r.sections) {
    out.push(sec.title.toUpperCase(), ...sec.rows.map(([q, a]) => `- ${q}: ${a}`), "");
  }
  return out.join("\n").trim();
}

export { scoreLine };
