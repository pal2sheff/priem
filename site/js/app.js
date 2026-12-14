// «Первичный приём»: анкета пациента перед консультацией и кабинет врача.
import { icon } from "./icon-map.js?v=__BUILD__";
import { downloadCsv, downloadXlsx } from "./export.js?v=__BUILD__";
import { api, DEMO, KEY_DRAFT, safeGet, safeSet, safeDel } from "./storage.js?v=__BUILD__";
import { OTHER, items, sectionById, roleItem, answerOf, optionValue, nextSectionId, prune, validateSection, computeScores } from "./engine.js?v=__BUILD__";

const CFG = window.PRIEM_CONFIG || {};
const $app = document.getElementById("app");
const I = (name, o = {}) => icon(name, { color: false, ...o });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nl2br = (s) => esc(s).replace(/\n/g, "<br>");
const DRAFT_DAYS = 14;
const EXCLUSIVE = /^(Ничего из этого|Никаких|Не знаю|Результатов нет|Предпочитаю обсудить с врачом|Нет)$/;

let form;
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; const b = document.getElementById("install"); if (b) b.hidden = false; });
window.addEventListener("appinstalled", () => { installPrompt = null; const b = document.getElementById("install"); if (b) b.hidden = true; });
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

function showSteps(title, lines) {
  const dlg = document.createElement("div");
  dlg.className = "modal";
  dlg.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="i-t">
    <h2 id="i-t">${esc(title)}</h2><ol class="steps">${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ol>
    <div class="actions"><button class="btn" data-a="ok">Понятно</button></div></div>`;
  document.body.appendChild(dlg);
  dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-a]")) dlg.remove(); });
  dlg.querySelector("[data-a]").focus();
}

async function install() {
  if (installPrompt) {
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null;
    return;
  }
  showSteps("Установить приложение", isIos()
    ? ["Откройте анкету в Safari.", "Нажмите «Поделиться» — квадрат со стрелкой вверх.", "Выберите «На экран „Домой“» и нажмите «Добавить».", "Дальше открывайте анкету с иконки «Анкета LMB»."]
    : ["Откройте меню браузера (⋮ или ⋯).", "Выберите «Установить приложение» или «Добавить на главный экран».", "Подтвердите установку.", "Дальше открывайте анкету с иконки «Анкета LMB»."]);
}
let draft = null; // { answers, steps, savedAt }
let doctorCache = null;

function toast(text, bad = false) {
  const t = document.getElementById("toast");
  t.textContent = text;
  t.classList.toggle("err", bad);
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 3500);
}

function askConfirm(text, okLabel, okClass = "") {
  return new Promise((resolve) => {
    const dlg = document.createElement("div");
    dlg.className = "modal";
    dlg.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="m-t"><p id="m-t">${esc(text)}</p>
      <div class="actions"><button class="btn ${okClass}" data-a="ok">${esc(okLabel)}</button>
      <button class="btn ghost" data-a="no">Отмена</button></div></div>`;
    document.body.appendChild(dlg);
    const done = (v) => { dlg.remove(); resolve(v); };
    dlg.addEventListener("click", (e) => { const a = e.target.closest("[data-a]"); if (a) done(a.dataset.a === "ok"); else if (e.target === dlg) done(false); });
    dlg.querySelector('[data-a="no"]').focus();
  });
}

// ------------------------------------------------------------------ черновик
const startId = () => (CFG.nameEntry ? "start" : roleItem(form, "code").section);
function loadDraft() {
  try {
    const d = JSON.parse(safeGet(KEY_DRAFT) || "null");
    if (d && d.version === form.version && Date.now() - d.savedAt < DRAFT_DAYS * 864e5 && Array.isArray(d.steps) && d.steps.length) return d;
  } catch { /* испорченный черновик */ }
  safeDel(KEY_DRAFT);
  return null;
}
function saveDraft() {
  draft.savedAt = Date.now();
  if (!safeSet(KEY_DRAFT, JSON.stringify(draft))) toast("Браузер не сохраняет черновик (приватный режим) — не закрывайте страницу до отправки", true);
}
function newDraft() {
  const answers = {};
  if (!CFG.nameEntry) {
    const first = sectionById(form, "start").items.find((i) => i.type === "single");
    if (first) answers[first.id] = first.options[0].label; // «По коду пациента»
  }
  draft = { version: form.version, answers, steps: [startId()], savedAt: Date.now() };
  saveDraft();
}

// ------------------------------------------------------------------ маршруты
async function route() {
  const h = location.hash || "#/";
  window.scrollTo(0, 0);
  if (h.startsWith("#/doctor")) return renderDoctor(h);
  document.body.classList.remove("doctor");
  if (h.startsWith("#/f/")) {
    if (!draft) draft = loadDraft();
    if (!draft) { location.replace("#/"); return; }
    const k = Number(h.slice(4));
    if (Number.isInteger(k) && k >= 1 && k < draft.steps.length) { draft.steps = draft.steps.slice(0, k); saveDraft(); }
    if (k !== draft.steps.length) { location.replace(`#/f/${draft.steps.length}`); return; }
    return renderSection();
  }
  if (h.startsWith("#/done")) return renderDone(h.split("/")[2]);
  return renderStart();
}

function renderStart() {
  const d = loadDraft();
  $app.innerHTML = `<div class="page">
    <div class="pr-hero">${I("clipboard-pen-line", { size: "hero", cls: "ic-cyan" })}
      <h1>${esc(form.title)}</h1></div>
    <section class="card">
      <ul class="pr-points">
        <li>${I("clock")}<span>Анкета обезличенная. Ответы сохраняются на этом устройстве — можно прерваться и продолжить.</span></li>
        <li>${I("shield-check")}<span>Отправленную анкету видит только врач. Любой вопрос без звёздочки можно пропустить.</span></li>
      </ul>
      ${d ? `<div class="actions"><a class="btn wide" href="#/f/${d.steps.length}" id="cont">Продолжить заполнение${I("chevron-right")}</a></div>
             <div class="actions"><button class="btn ghost" id="restart">Начать заново</button></div>`
          : `<div class="actions"><button class="btn wide" id="start">Начать${I("chevron-right")}</button></div>`}
    </section>
    ${isStandalone() ? "" : `<button type="button" class="choice-btn plain row-card" id="install">${icon("smartphone", { size: "tile", cls: "ic-cyan" })}
      <span class="rc-text"><span class="t">Установить приложение</span><span class="s">Анкета откроется как приложение</span></span>${icon("chevron-right", { color: false, cls: "rc-chev" })}</button>`}
  </div>`;
  const ib = document.getElementById("install");
  if (ib) ib.addEventListener("click", install);
  const st = document.getElementById("start");
  if (st) st.addEventListener("click", () => { newDraft(); location.hash = "#/f/1"; });
  const cont = document.getElementById("cont");
  if (cont) cont.addEventListener("click", () => { draft = d; });
  const rs = document.getElementById("restart");
  if (rs) rs.addEventListener("click", async () => {
    if (!(await askConfirm("Удалить сохранённые ответы и начать анкету сначала?", "Начать заново", "danger"))) return;
    newDraft(); location.hash = "#/f/1";
  });
}

// ------------------------------------------------------------------ вопросы
function itemHtml(it, a) {
  const v = a[it.id];
  const req = it.required ? '<span class="req" aria-label="обязательный вопрос">*</span>' : "";
  const hint = it.hint ? `<p class="hint">${nl2br(it.hint)}</p>` : "";
  const lbl = `<span class="pr-q" id="l-${it.id}">${esc(it.label)}${req}</span>`;
  const err = `<p class="error" id="e-${it.id}" role="alert"></p>`;
  const other = (show) => `<input type="text" class="pr-other" data-other="${it.id}" maxlength="300" placeholder="Уточните" aria-label="Другое: уточните" value="${esc(a[it.id + OTHER] || "")}" ${show ? "" : "hidden"}>`;
  switch (it.type) {
    case "info":
      return `<div class="field"><div class="pr-info">${it.label ? `<b>${esc(it.label)}</b>` : ""}<p>${nl2br(it.text)}</p></div></div>`;
    case "single": {
      const opts = it.options.map((o) => `<button type="button" class="pr-opt" role="radio" aria-checked="${v === o.label}" data-single="${it.id}" data-v="${esc(o.label)}">${esc(o.label)}</button>`).join("")
        + (it.other ? `<button type="button" class="pr-opt" role="radio" aria-checked="${v === "Другое"}" data-single="${it.id}" data-v="Другое">Другое</button>` : "");
      return `<div class="field" data-field="${it.id}">${lbl}${hint}<div class="pr-opts" role="radiogroup" aria-labelledby="l-${it.id}">${opts}</div>${it.other ? other(v === "Другое") : ""}${err}</div>`;
    }
    case "multi": {
      const arr = Array.isArray(v) ? v : [];
      const all = it.options.map((o) => o.label).concat(it.other ? ["Другое"] : []);
      const boxes = all.map((l) => `<label class="check pr-check"><input type="checkbox" data-multi="${it.id}" value="${esc(l)}" ${arr.includes(l) ? "checked" : ""}><span>${esc(l)}</span></label>`).join("");
      return `<div class="field" data-field="${it.id}" role="group" aria-labelledby="l-${it.id}">${lbl}${hint}<p class="hint">Можно выбрать несколько</p>${boxes}${it.other ? other(arr.includes("Другое")) : ""}${err}</div>`;
    }
    case "scale": {
      const btns = Array.from({ length: it.max - it.min + 1 }, (_, k) => it.min + k)
        .map((n) => `<button type="button" role="radio" aria-checked="${v === n}" data-scale="${it.id}" data-v="${n}" aria-label="${n}">${n}</button>`).join("");
      return `<div class="field scale-item" data-field="${it.id}"><div class="q">${lbl}<span class="val" data-val="${it.id}">${v ?? ""}</span></div>${hint}
        <div class="scale" role="radiogroup" aria-labelledby="l-${it.id}">${btns}</div>
        <div class="pr-ends"><span>${esc(it.minLabel)}</span><span>${esc(it.maxLabel)}</span></div>${err}</div>`;
    }
    case "paragraph":
      return `<div class="field" data-field="${it.id}"><label for="f-${it.id}">${lbl}</label>${hint}<textarea id="f-${it.id}" data-text="${it.id}" maxlength="2000" rows="3">${esc(v || "")}</textarea>${err}</div>`;
    case "time":
      return `<div class="field" data-field="${it.id}"><label for="f-${it.id}">${lbl}</label>${hint}<input type="time" id="f-${it.id}" data-text="${it.id}" value="${esc(v || "")}">${err}</div>`;
    default: {
      const num = it.inputmode === "numeric";
      const mode = it.role === "bp" ? 'inputmode="numeric"' : num ? 'inputmode="decimal"' : "";
      return `<div class="field" data-field="${it.id}"><label for="f-${it.id}">${lbl}</label>${hint}
        <input type="text" id="f-${it.id}" data-text="${it.id}" ${mode} maxlength="${num ? 12 : 500}" autocomplete="off" value="${esc(v || "")}" class="${num || it.role === "bp" ? "pr-short" : ""}">${err}</div>`;
    }
  }
}

function progress() {
  // Оценка: пройденные разделы / (пройденные + оставшиеся по текущим ответам)
  const cur = draft.steps[draft.steps.length - 1];
  let rest = 0, id = nextSectionId(form, sectionById(form, cur), draft.answers);
  const seen = new Set(draft.steps);
  while (id && !seen.has(id)) { seen.add(id); rest++; const s = sectionById(form, id); id = s ? nextSectionId(form, s, draft.answers) : null; }
  return Math.round((draft.steps.length / (draft.steps.length + rest)) * 100);
}

function renderSection() {
  const sec = sectionById(form, draft.steps[draft.steps.length - 1]);
  const a = draft.answers;
  const last = sec.end === "submit" || (!sec.end && !nextSectionId(form, sec, a));
  if (sec.end === "decline") {
    $app.innerHTML = `<div class="page pr-page">${topBar(100)}
      <section class="card"><h1>${esc(sec.title)}</h1><p>${nl2br(sec.description.replace(/\s*Если нажмёте «Отправить».*$/s, ""))}</p>
      <p class="muted">Ответы не отправлены. Если передумаете, вернитесь к согласию.</p></section>
      <div class="actions"><button class="btn wide" id="back2">${I("chevron-left")}Вернуться к согласию</button></div></div>`;
    document.getElementById("back2").addEventListener("click", () => history.back());
    document.getElementById("pr-back").addEventListener("click", () => history.back());
    return;
  }
  $app.innerHTML = `<div class="page pr-page">${topBar(progress())}
    ${sec.title ? `<h1 class="pr-title">${esc(sec.title)}</h1>` : ""}
    ${sec.description ? `<p class="muted pr-desc">${nl2br(sec.description)}</p>` : ""}
    ${sec.items.length ? `<section class="card pr-card">${sec.items.map((it) => itemHtml(it, a)).join("")}</section>` : ""}
    <p class="error" id="err" role="alert"></p>
    <div class="actions pr-nav">
      ${draft.steps.length > 1 ? `<button class="btn ghost" id="prev">${I("chevron-left")}Назад</button>` : ""}
      <button class="btn ${last ? "" : ""} pr-next" id="next">${last ? `${I("circle-check")}Отправить анкету` : `Далее${I("chevron-right")}`}</button>
    </div>
  </div>`;
  mountInputs(sec);
  const prev = document.getElementById("prev");
  if (prev) prev.addEventListener("click", () => history.back());
  document.getElementById("pr-back").addEventListener("click", () => (draft.steps.length > 1 ? history.back() : (location.hash = "#/")));
  document.getElementById("next").addEventListener("click", (ev) => goNext(sec, ev.currentTarget));
}

const topBar = (pct) => `<div class="pr-top"><button class="back linklike" id="pr-back" aria-label="Назад">${I("chevron-left")}</button>
  <div class="pr-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Пройдено ${pct}%"><span class="w${Math.round(pct / 5) * 5}"></span></div>
  <span class="pr-pct">${pct}%</span></div>`;

function mountInputs(sec) {
  const a = draft.answers;
  const root = $app.querySelector(".pr-card");
  if (!root) return;
  const clearErr = (id) => { const e = document.getElementById(`e-${id}`); if (e) e.textContent = ""; };
  root.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-single], [data-scale]");
    if (!b) return;
    const id = b.dataset.single || b.dataset.scale;
    const val = b.dataset.scale ? Number(b.dataset.v) : b.dataset.v;
    const group = root.querySelectorAll(`[data-${b.dataset.single ? "single" : "scale"}="${id}"]`);
    if (a[id] === val) { delete a[id]; } else a[id] = val; // повторное нажатие снимает выбор
    group.forEach((x) => x.setAttribute("aria-checked", String((b.dataset.scale ? Number(x.dataset.v) : x.dataset.v) === a[id])));
    const vv = root.querySelector(`[data-val="${id}"]`);
    if (vv) vv.textContent = a[id] ?? "";
    const o = root.querySelector(`[data-other="${id}"]`);
    if (o) { o.hidden = a[id] !== "Другое"; if (!o.hidden) o.focus(); }
    clearErr(id);
    saveDraft();
    if (b.dataset.single) updateNextLabel(sec);
  });
  root.addEventListener("change", (ev) => {
    const c = ev.target.closest("[data-multi]");
    if (!c) return;
    const id = c.dataset.multi;
    const boxes = [...root.querySelectorAll(`[data-multi="${id}"]`)];
    if (c.checked && EXCLUSIVE.test(c.value)) boxes.forEach((x) => { if (x !== c) x.checked = false; });
    else if (c.checked) boxes.forEach((x) => { if (EXCLUSIVE.test(x.value)) x.checked = false; });
    a[id] = boxes.filter((x) => x.checked).map((x) => x.value);
    if (!a[id].length) delete a[id];
    const o = root.querySelector(`[data-other="${id}"]`);
    if (o) { o.hidden = !(a[id] || []).includes("Другое"); if (!o.hidden && c.value === "Другое") o.focus(); }
    clearErr(id);
    saveDraft();
  });
  root.addEventListener("input", (ev) => {
    const t = ev.target.closest("[data-text], [data-other]");
    if (!t) return;
    const key = t.dataset.text || t.dataset.other + OTHER;
    if (t.value.trim()) a[key] = t.value; else delete a[key];
    clearErr(t.dataset.text || t.dataset.other);
    clearTimeout(mountInputs.t);
    mountInputs.t = setTimeout(saveDraft, 300);
  });
}

function updateNextLabel(sec) {
  const last = sec.end === "submit" || (!sec.end && !nextSectionId(form, sec, draft.answers));
  const n = document.getElementById("next");
  n.innerHTML = last ? `${I("circle-check")}Отправить анкету` : `Далее${I("chevron-right")}`;
  const p = progress();
  const bar = $app.querySelector(".pr-bar span");
  bar.className = `w${Math.round(p / 5) * 5}`;
  $app.querySelector(".pr-pct").textContent = `${p}%`;
}

async function goNext(sec, btn) {
  saveDraft();
  const errs = validateSection(sec, draft.answers);
  const ids = Object.keys(errs);
  ids.forEach((id) => { document.getElementById(`e-${id}`).textContent = errs[id]; });
  document.getElementById("err").textContent = ids.length ? "Проверьте отмеченные вопросы" : "";
  if (ids.length) {
    document.querySelector(`[data-field="${ids[0]}"]`).scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  const next = nextSectionId(form, sec, draft.answers);
  if (next && sec.end !== "submit") {
    draft.steps.push(next);
    saveDraft();
    location.hash = `#/f/${draft.steps.length}`;
    return;
  }
  // отправка
  btn.disabled = true;
  btn.textContent = "Отправляем…";
  try {
    const answers = prune(form, draft.answers, draft.steps);
    const res = await api.submit(answers, form.version);
    safeDel(KEY_DRAFT);
    draft = null;
    location.replace(`#/done/${res.id}`);
  } catch (e) {
    document.getElementById("err").textContent = e.message || "Не удалось отправить анкету";
    btn.disabled = false;
    btn.innerHTML = `${I("circle-check")}Отправить анкету`;
  }
}

function renderDone(id) {
  $app.innerHTML = `<div class="page"><section class="card pr-done">${I("circle-check", { size: "hero", cls: "ic-cyan" })}
    <h1>Спасибо! Анкета отправлена</h1>
    <p>Врач прочитает её перед консультацией.${id && /^\d+$/.test(id) ? ` Номер анкеты: <b>${esc(id)}</b>.` : ""}</p>
    <p class="muted">Эту страницу можно закрыть. Ответы удалены с устройства.</p></section></div>`;
}

// ------------------------------------------------------------------ кабинет врача
async function renderDoctor(h) {
  document.body.classList.add("doctor");
  $app.innerHTML = '<p class="muted center">Загрузка…</p>';
  if (!(await api.doctorCheck())) return renderActivate();
  try {
    if (!doctorCache || h === "#/doctor") doctorCache = await api.list();
  } catch (e) {
    if (e.status === 403) return renderActivate();
    $app.innerHTML = `<div class="page"><p class="error">${esc(e.message)}</p></div>`;
    return;
  }
  const id = Number(h.split("/")[2]);
  if (id) return renderSubmission(doctorCache.find((x) => x.id === id));
  return renderList();
}

function renderActivate() {
  $app.innerHTML = `<div class="page"><h1>Кабинет врача</h1>
    <section class="card"><form id="act"><div class="field"><label for="code">Код доступа</label>
      <input type="password" id="code" autocomplete="off" required></div>
      ${DEMO ? '<p class="hint">Демо-версия: код <b>demo</b>, анкеты хранятся только в этом браузере.</p>' : '<p class="hint">Код вводится один раз на этом устройстве.</p>'}
      <p class="error" id="err" role="alert"></p>
      <div class="actions"><button class="btn" type="submit">Открыть</button></div></form></section></div>`;
  document.getElementById("act").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await api.doctorActivate(document.getElementById("code").value); doctorCache = null; route(); }
    catch (err) { document.getElementById("err").textContent = err.message; }
  });
}

const fmtDT = (iso) => { const d = new Date(iso); return `${d.toLocaleDateString("ru-RU")} ${d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`; };
const who = (s) => {
  const code = answerOf(form, s.answers, "code"), name = answerOf(form, s.answers, "name");
  return name ? String(name) : code ? `Код ${code}` : "—";
};
const sexOf = (s) => { const it = roleItem(form, "sex"); const v = it && optionValue(it, s.answers[it.id]); return v === "female" ? "Ж" : v === "male" ? "М" : ""; };
function level(sc) {
  if (sc.partial || !sc.label) return "none";
  if (/^(норма|минимальная|нет или минимальные|низкий|нет признаков дисфункции|скрининг отрицательный)$/.test(sc.label)) return "better";
  if (/^(лёгкая|лёгкие|промежуточный|избыточная масса|от лёгкой до умеренной|дефицит массы)$/.test(sc.label)) return "same";
  return "worse";
}
const scoreHtml = (sc) => `<li><div class="pr-sc-top"><b>${esc(sc.title)}</b><span class="pr-num">${esc(String(sc.value).replace(".", ","))}${sc.max ? `<small> / ${sc.max}</small>` : ""}</span></div>
  ${sc.label ? `<span class="badge ${level(sc)} wrap">${esc(sc.label)}</span>` : ""}${sc.extra ? `<div class="meta">${esc(sc.extra)}</div>` : ""}${sc.note ? `<div class="meta">${esc(sc.note)}</div>` : ""}</li>`;

function renderList() {
  const list = doctorCache || [];
  $app.innerHTML = `<div class="page"><div class="card-head"><h1>Анкеты пациентов</h1>
      <button class="btn small ghost" id="reload">${I("refresh-cw")}Обновить</button></div>
    ${DEMO ? '<div class="note warn">Демо-версия: анкеты хранятся только в этом браузере.</div>' : ""}
    <div class="field"><input type="search" id="q" placeholder="Поиск по коду или фамилии" aria-label="Поиск"></div>
    <section class="card">${list.length ? `<ul class="list" id="subs">${list.map((s) => {
      const sc = computeScores(form, s.answers).filter((x) => level(x) === "worse").map((x) => x.title.replace(/\s*\(.*$/, ""));
      return `<li data-q="${esc((who(s) + " " + (answerOf(form, s.answers, "code") || "")).toLowerCase())}"><a class="pr-row" href="#/doctor/${s.id}">
        <div><b>${esc(who(s))}</b> <span class="muted">№ ${s.id}</span>
        <div class="meta">${fmtDT(s.created_at)}${sexOf(s) ? ` · ${sexOf(s)}` : ""}${answerOf(form, s.answers, "age") ? ` · ${esc(answerOf(form, s.answers, "age"))} лет` : ""}</div>
        ${sc.length ? `<div class="meta pr-flag">Обратить внимание: ${esc(sc.join(", "))}</div>` : ""}</div>${I("chevron-right")}</a></li>`;
    }).join("")}</ul>` : '<p class="muted">Анкет пока нет.</p>'}</section>
    <div class="actions"><button class="btn small ghost" id="csv">${I("file-down")}Экспорт CSV</button>
      <button class="btn small ghost" id="xlsx">${I("file-down")}Экспорт Excel</button></div>
    <div class="actions"><button class="btn small danger" id="logout">${I("x")}Выйти из кабинета на этом устройстве</button></div></div>`;
  document.getElementById("reload").addEventListener("click", () => { doctorCache = null; route(); });
  document.getElementById("q").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    document.querySelectorAll("#subs li").forEach((li) => { li.hidden = !!q && !li.dataset.q.includes(q); });
  });
  document.getElementById("csv").addEventListener("click", () => downloadCsv(exportRows(list), "priem-ankety.csv"));
  document.getElementById("xlsx").addEventListener("click", () => downloadXlsx(exportRows(list), "priem-ankety.xlsx"));
  document.getElementById("logout").addEventListener("click", async () => {
    if (!(await askConfirm("Выйти из кабинета врача на этом устройстве? Для входа снова понадобится код.", "Выйти", "danger"))) return;
    await api.doctorLogout(); doctorCache = null; location.hash = "#/doctor"; route();
  });
}

function answerText(it, ans) {
  const v = ans[it.id];
  if (v === undefined || v === null || v === "") return "";
  let t = Array.isArray(v) ? v.join("; ") : String(v);
  if (ans[it.id + OTHER]) t = t.replace("Другое", `Другое: ${ans[it.id + OTHER]}`);
  if (it.type === "scale") t = `${v} из ${it.max}`;
  return t;
}

function renderSubmission(s) {
  if (!s) { $app.innerHTML = '<div class="page"><p>Анкета не найдена.</p><a href="#/doctor">К списку</a></div>'; return; }
  const ans = s.answers;
  const scores = computeScores(form, ans);
  const key = [["Возраст", "age", " лет"], ["Рост", "height", " см"], ["Вес", "weight", " кг"], ["Талия", "waist", " см"], ["Давление", "bp", ""], ["Пульс", "pulse", " уд/мин"]]
    .map(([t, r, u]) => { const v = answerOf(form, ans, r); return v ? `<div><span class="muted">${t}</span><b>${esc(v)}${u}</b></div>` : ""; }).join("");
  const sections = form.sections.map((sec) => {
    const rows = sec.items.filter((it) => it.type !== "info" && answerText(it, ans) && it.role !== "code" && it.role !== "name")
      .map((it) => `<div class="pr-ans"><div class="muted">${esc(it.label)}</div><div>${nl2br(answerText(it, ans))}</div></div>`).join("");
    return rows ? `<section class="card pr-sec"><h2>${esc(sec.title || "Начало")}</h2>${rows}</section>` : "";
  }).join("");
  $app.innerHTML = `<div class="page pr-sheet"><div class="actions noprint"><a class="btn small ghost" href="#/doctor">${I("chevron-left")}К списку</a></div>
    <div class="card-head"><h1>${esc(who(s))}</h1><span class="muted">№ ${s.id} · ${fmtDT(s.created_at)}</span></div>
    ${key ? `<section class="card pr-key">${key}</section>` : ""}
    ${scores.length ? `<section class="card"><h2>Опросники и расчёты</h2><ul class="list pr-scores">${scores.map(scoreHtml).join("")}</ul>
      <p class="hint">Подсказка для врача, не диагноз. Формулировки вопросов в анкете могут отличаться от валидированных версий.</p></section>` : ""}
    ${sections}
    <div class="actions noprint"><button class="btn" id="print">${I("file-text")}Печать / PDF</button>
      <button class="btn danger" id="del">${I("trash-2")}Удалить анкету</button></div></div>`;
  document.getElementById("print").addEventListener("click", () => window.print());
  document.getElementById("del").addEventListener("click", async () => {
    if (!(await askConfirm("Удалить эту анкету безвозвратно?", "Удалить", "danger"))) return;
    try { await api.remove(s.id); doctorCache = null; toast("Анкета удалена"); location.hash = "#/doctor"; }
    catch (e) { toast(e.message, true); }
  });
}

function exportRows(list) {
  const its = items(form).filter((i) => i.type !== "info");
  const head = ["№", "Дата", "Код пациента", "ФИО", "Пол"].concat(form.scores.map((s) => s.title), its.map((i) => i.label));
  const rows = list.slice().sort((a, b) => a.id - b.id).map((s) => {
    const sc = computeScores(form, s.answers);
    return [s.id, fmtDT(s.created_at), String(answerOf(form, s.answers, "code") || ""), String(answerOf(form, s.answers, "name") || ""), sexOf(s)]
      .concat(form.scores.map((d) => { const x = sc.find((y) => y.id === d.id); return x ? x.value : ""; }),
        its.map((i) => (i.type === "scale" && typeof s.answers[i.id] === "number" ? s.answers[i.id] : answerText(i, s.answers))));
  });
  return [head, ...rows];
}

// ------------------------------------------------------------------ запуск
(async function init() {
  try {
    form = await (await fetch("form.json?v=__BUILD__", { cache: "no-store" })).json();
  } catch {
    $app.innerHTML = '<p class="error">Не удалось загрузить анкету. Проверьте интернет и обновите страницу.</p>';
    return;
  }
  document.getElementById("demo-banner").hidden = !DEMO;
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  window.addEventListener("hashchange", route);
  route();
})();
