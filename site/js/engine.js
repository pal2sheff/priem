// Логика анкеты без интерфейса: порядок разделов, переходы, проверка ответов, подсчёт баллов.
// Ответы: { [id вопроса]: строка | массив строк | число }, «Другое» — в `${id}__other`.

export const OTHER = "__other";
export const items = (form) => form.sections.flatMap((s) => s.items.map((i) => ({ ...i, section: s.id })));
export const sectionById = (form, id) => form.sections.find((s) => s.id === id);
export const roleItem = (form, role) => items(form).find((i) => i.role === role);
export const answerOf = (form, answers, role) => { const it = roleItem(form, role); return it ? answers[it.id] : undefined; };
export const optionValue = (item, label) => { const o = (item.options || []).find((x) => x.label === label); return o ? (o.value || o.label) : undefined; };

const optIndex = (it, label) => it.options.findIndex((o) => o.label === label);
const isEmpty = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

// Следующий раздел после sec: переход по выбранному варианту (последний такой вопрос в разделе),
// иначе переход раздела, иначе следующий по порядку. "submit" — конец анкеты.
export function nextSectionId(form, sec, answers) {
  if (sec.end === "submit" || sec.end === "decline") return null;
  let goto;
  for (const it of sec.items) {
    if (it.type !== "single" || isEmpty(answers[it.id])) continue;
    const o = it.options.find((x) => x.label === answers[it.id]);
    if (o && o.goto) goto = o.goto;
  }
  let target = goto || sec.next;
  if (target === "submit") return null;
  if (!target) {
    const after = form.sections[form.sections.indexOf(sec) + 1];
    target = after ? after.id : null;
  }
  // раздел с условием по баллу (например, PHQ-9 — только при PHQ-2 ≥ 3) пропускается, если условие не выполнено
  const t = target && sectionById(form, target);
  if (t && t.if && !conditionMet(form, t.if, answers)) return nextSectionId(form, t, answers);
  return target;
}

function conditionMet(form, cond, answers) {
  const its = items(form).filter((i) => i.score === cond.score);
  if (its.some((i) => isEmpty(answers[i.id]) || optIndex(i, answers[i.id]) < 0)) return false;
  const sum = its.reduce((s, i) => s + optIndex(i, answers[i.id]), 0);
  return sum >= (cond.min ?? -Infinity) && sum <= (cond.max ?? Infinity);
}

// Путь по разделам от startId с учётом ответов (с защитой от циклов).
export function pathOf(form, answers, startId) {
  const path = [];
  let id = startId;
  while (id && !path.includes(id) && path.length < form.sections.length) {
    const s = sectionById(form, id);
    if (!s) break;
    path.push(id);
    id = nextSectionId(form, s, answers);
  }
  return path;
}

// Только ответы на вопросы разделов, через которые прошёл пациент (смена ветки не оставляет «хвостов»).
export function prune(form, answers, path) {
  const keep = new Set(path.flatMap((sid) => sectionById(form, sid).items.map((i) => i.id)));
  const out = {};
  for (const [k, v] of Object.entries(answers)) {
    const base = k.endsWith(OTHER) ? k.slice(0, -OTHER.length) : k;
    if (keep.has(base) && !isEmpty(v)) out[k] = v;
  }
  return out;
}

const num = (s) => {
  const v = Number(String(s ?? "").trim().replace(",", "."));
  return String(s ?? "").trim() !== "" && Number.isFinite(v) ? v : NaN;
};
const RANGES = { age: [18, 110, "Укажите возраст от 18 лет"], height: [100, 250, "Рост — в сантиметрах, например 172"],
  weight: [25, 350, "Вес — в килограммах, например 70"], neck: [20, 70, "Обхват шеи — в сантиметрах"],
  waist: [40, 250, "Обхват талии — в сантиметрах"], pulse: [30, 220, "Пульс — ударов в минуту"] };

// Ошибки раздела: { [id]: текст }.
export function validateSection(sec, answers) {
  const errs = {};
  for (const it of sec.items) {
    if (it.type === "info") continue;
    const v = answers[it.id];
    if (it.required && isEmpty(v)) { errs[it.id] = "Ответьте на этот вопрос"; continue; }
    if (isEmpty(v)) continue;
    const s = String(v).trim();
    if (it.role === "code" && !/^\d{4,8}$/.test(s)) errs[it.id] = "Код — 4 цифры, его выдаёт координатор";
    else if (it.role === "name" && s.length < 3) errs[it.id] = "Укажите фамилию и имя";
    else if (it.role === "bp" && !/^\d{2,3}\s*[/\\]\s*\d{2,3}$/.test(s)) errs[it.id] = "Укажите оба числа: верхнее и нижнее, например 120 и 80";
    else if (RANGES[it.role]) {
      const [lo, hi, msg] = RANGES[it.role];
      const n = num(s);
      if (!(n >= lo && n <= hi)) errs[it.id] = msg;
    } else if (it.inputmode === "numeric" && !(num(s) >= 0 && num(s) <= 100000)) errs[it.id] = "Введите число";
    if (it.other && Array.isArray(v) && v.includes("Другое") && isEmpty(answers[it.id + OTHER])) errs[it.id] = "Уточните, что именно";
    if (it.other && v === "Другое" && isEmpty(answers[it.id + OTHER])) errs[it.id] = "Уточните, что именно";
  }
  return errs;
}

// ------------------------------------------------------------------ баллы
const band = (bands, v) => { const b = (bands || []).find(([lo, hi]) => v >= lo && v <= hi); return b ? b[2] : ""; };
// Ответы IPSS из первой версии анкеты (5 вариантов вместо стандартных 6) пересчитываются в диапазон баллов:
// «Часто» — это 3 или 4, «Иногда» — 2 или 3. Точный балл по таким ответам назвать нельзя, поэтому итог — от и до.
const LEGACY = { lut: { "Никогда": [0, 0], "Редко": [1, 1], "Иногда": [2, 3], "Часто": [3, 4], "Почти всегда": [5, 5], "4 раза и более": [4, 5] } };
const bandSpan = (bands, lo, hi) => { const a = band(bands, lo), b = band(bands, hi); return a === b ? a : `${a} или ${b}`; };
// Возвращает [{ id, title, value, max, label, note, partial }] только для заполненных опросников.
export function computeScores(form, answers) {
  const all = items(form);
  const out = [];
  const sexIt0 = roleItem(form, "sex");
  const sexV = sexIt0 ? optionValue(sexIt0, answers[sexIt0.id]) : undefined;
  for (const sc of form.scores) {
    if (sc.kind === "risk") {
      const it = all.find((i) => i.role === "risk");
      if (it && !isEmpty(answers[it.id]) && optIndex(it, answers[it.id]) > 0) {
        out.push({ id: sc.id, title: sc.title, value: "", label: `${String(answers[it.id]).toLowerCase()} — обсудить на приёме в первую очередь`, alert: true });
      }
      continue;
    }
    if (sc.kind === "waist") {
      const w = num(answerOf(form, answers, "waist"));
      if (!(w > 0) || (sexV !== "male" && sexV !== "female")) continue;
      const [hi1, hi2] = sexV === "male" ? [94, 102] : [80, 88];
      out.push({ id: sc.id, title: sc.title, value: w, unit: "см",
        label: w >= hi2 ? "высокий риск" : w >= hi1 ? "повышенный риск" : "в норме",
        note: `порог для ${sexV === "male" ? "мужчин" : "женщин"}: ${hi1} и ${hi2} см` });
      continue;
    }
    if (sc.kind === "bmi") {
      const h = num(answerOf(form, answers, "height")), w = num(answerOf(form, answers, "weight"));
      if (h > 0 && w > 0) {
        const v = Math.round((w / (h / 100) ** 2) * 10) / 10;
        out.push({ id: sc.id, title: sc.title, value: v, label: band(sc.bands, v) });
      }
      continue;
    }
    if (sc.kind === "stopbang") {
      const its = all.filter((i) => i.score === "stopbang");
      const ans = its.map((i) => answers[i.id]);
      if (ans.every(isEmpty)) continue;
      let v = ans.filter((a) => a === "Да").length;
      const unknown = ans.filter((a) => a !== "Да" && a !== "Нет").length;
      const h = num(answerOf(form, answers, "height")), w = num(answerOf(form, answers, "weight"));
      const bmi = h > 0 && w > 0 ? w / (h / 100) ** 2 : NaN;
      const age = num(answerOf(form, answers, "age"));
      const neck = num(answerOf(form, answers, "neck"));
      const sexIt = roleItem(form, "sex");
      const sex = sexIt ? optionValue(sexIt, answers[sexIt.id]) : undefined;
      if (bmi > 35) v++;
      if (age > 50) v++;
      if (neck > 40) v++;
      if (sex === "male") v++;
      const missing = unknown + [bmi, age, neck].filter((x) => Number.isNaN(x)).length + (sex === "male" || sex === "female" ? 0 : 1);
      out.push({ id: sc.id, title: sc.title, value: v, max: sc.max, label: band(sc.bands, v),
        note: missing ? `без ${missing} из 8 пунктов (нет ответа или «не знаю») — балл может быть выше` : "", partial: !!missing });
      continue;
    }
    const its = all.filter((i) => (sc.from || [sc.id]).includes(i.score));
    if (sc.needs && !all.some((i) => i.score === sc.needs && !isEmpty(answers[i.id]))) continue;
    // ответы старой версии анкеты, которых нет среди нынешних вариантов: если для шкалы есть таблица пересчёта (LEGACY),
    // они входят в сумму диапазоном «от и до», иначе в сумму не входят
    const legacy = LEGACY[sc.id] || {};
    const span = (i) => {
      const a = answers[i.id];
      if (isEmpty(a)) return null;
      const k = optIndex(i, a);
      if (k >= 0) return [k, k];
      return legacy[a] || null;
    };
    const answered = its.filter((i) => span(i));
    if (!answered.length) continue;
    const lo = answered.reduce((s, i) => s + span(i)[0] + (sc.offset || 0), 0);
    const hi = answered.reduce((s, i) => s + span(i)[1] + (sc.offset || 0), 0);
    const v = lo;
    const approx = hi !== lo;
    const partial = answered.length < its.length;
    const r = { id: sc.id, title: sc.title, value: v, max: sc.max, label: partial ? "" : approx ? bandSpan(sc.bands, lo, hi) : band(sc.bands, v), note: sc.note || "", partial };
    if (approx) r.note = `ответы первой версии анкеты, балл ориентировочно от ${lo} до ${hi}` + (r.note ? `; ${r.note}` : "");
    if (partial) r.note = `отвечено ${answered.length} из ${its.length}` + (r.note ? `; ${r.note}` : "");
    if (sc.qol) {
      const q = all.find((i) => i.score === sc.id + "_qol");
      if (q && !isEmpty(answers[q.id]) && optIndex(q, answers[q.id]) >= 0) r.extra = `качество жизни: ${optIndex(q, answers[q.id])} из ${q.options.length - 1} — ${String(answers[q.id]).toLowerCase()}`;
    }
    if (sc.subscales && !partial && !approx) {
      r.extra = sc.subscales.map((sub) => `${sub.title} ${sub.idx.reduce((t, k) => t + optIndex(its[k], answers[its[k].id]) + (sc.offset || 0), 0)} из ${sub.max}`).join(", ");
    }
    out.push(r);
  }
  return out;
}
