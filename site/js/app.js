// «Первичный приём»: анкета пациента перед консультацией и кабинет врача.
import { icon } from "./icon-map.js?v=__BUILD__";
import { downloadCsv, downloadXlsx } from "./export.js?v=__BUILD__";
import { api, DEMO, KEY_DRAFT, safeGet, safeSet, safeDel, shortenUrl } from "./storage.js?v=__BUILD__";
import { buildReport, answerText, reportMarkdown } from "./report.js?v=__BUILD__";
import { OTHER, items, sectionById, roleItem, answerOf, optionValue, nextSectionId, prune, validateSection, computeScores } from "./engine.js?v=__BUILD__";

const CFG = window.PRIEM_CONFIG || {};
const $app = document.getElementById("app");
const I = (name, o = {}) => icon(name, { color: false, ...o });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nl2br = (s) => esc(s).replace(/\n/g, "<br>");
const DRAFT_DAYS = 14;
const EXCLUSIVE = /^(Ничего из этого|Никаких|Не знаю|Результатов нет|Предпочитаю обсудить с врачом|Нет)$/;

let form;
const BUILD = "__BUILD__"; // номер версии, подставляется при публикации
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
let codesCache = null;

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
// Черновик по персональной ссылке дублируется на сервер: по той же ссылке ответы
// восстановятся в другом браузере, в установленном приложении или на другом телефоне.
let remoteTimer = null;
const remotePayload = () => ({ version: draft.version, answers: draft.answers, steps: draft.steps, savedAt: draft.savedAt, touched: !!draft.touched });
function flushRemote(keepalive = false) {
  clearTimeout(remoteTimer); remoteTimer = null;
  if (!draft || !draft.link || !draft.touched) return;
  api.draftSave(draft.link, remotePayload(), keepalive).catch(() => { /* нет связи — сохранится при следующем изменении */ });
}
function scheduleRemote() {
  if (!draft || !draft.link) return;
  clearTimeout(remoteTimer);
  remoteTimer = setTimeout(flushRemote, 1500);
}
const flushAll = () => {
  if (!draft) return;
  clearTimeout(mountInputs.t);
  safeSet(KEY_DRAFT, JSON.stringify(draft));
  if (remoteTimer) flushRemote(true);
};
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushAll(); });
window.addEventListener("pagehide", flushAll);

function saveDraft(touch = true) {
  draft.savedAt = Date.now();
  if (touch) draft.touched = true;
  if (touch) scheduleRemote();
  if (!safeSet(KEY_DRAFT, JSON.stringify(draft))) toast("Браузер не сохраняет черновик (приватный режим) — не закрывайте страницу до отправки", true);
}
// link/code — персональная ссылка: код уже известен, раздел ввода кода пропускается.
function newDraft(link, code) {
  const answers = {};
  const first = sectionById(form, "start").items.find((i) => i.type === "single");
  if (first && (!CFG.nameEntry || link)) answers[first.id] = first.options[0].label; // «По коду пациента»
  let steps = [startId()];
  if (link) {
    const codeItem = roleItem(form, "code");
    answers[codeItem.id] = code;
    steps = [nextSectionId(form, sectionById(form, codeItem.section), answers)];
  }
  draft = { version: form.version, answers, steps, savedAt: Date.now(), link: link || null, code: code || null };
  saveDraft(false);
}

// Переход по персональной ссылке #/k/<ключ>
async function openLink(link) {
  $app.innerHTML = '<p class="muted center">Загрузка…</p>';
  let info;
  try { info = await api.linkInfo(link); } catch (e) { info = { error: e.message }; }
  const d = loadDraft();
  if (info && info.code && !info.used) {
    const local = d && d.link === link ? d : null;
    const remote = info.draft && info.draft.version === form.version && Array.isArray(info.draft.steps) && info.draft.steps.length ? info.draft : null;
    if (remote && (!local || (remote.savedAt || 0) > (local.savedAt || 0))) {
      // продолжить с ответами, сохранёнными на сервере (другой браузер или телефон)
      draft = { version: form.version, answers: remote.answers || {}, steps: remote.steps, savedAt: remote.savedAt || Date.now(),
        touched: true, link, code: info.code };
      safeSet(KEY_DRAFT, JSON.stringify(draft));
    } else if (local) draft = local;
    else newDraft(link, info.code);
    location.replace("#/");
    return;
  }
  const msg = info && info.used ? "Анкета по этой ссылке уже отправлена. Спасибо! Если нужно заполнить её заново, попросите у координатора новую ссылку."
    : (info && info.error) || "Ссылка недействительна. Попросите у координатора новую.";
  $app.innerHTML = `<div class="page"><section class="card pr-done">${I(info && info.used ? "circle-check" : "circle-alert", { size: "hero", cls: "ic-cyan" })}
    <h1>${info && info.used ? "Анкета уже отправлена" : "Ссылка не работает"}</h1><p>${esc(msg)}</p></section></div>`;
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
  if (h.startsWith("#/k/")) return openLink(decodeURIComponent(h.slice(4)));
  if (/^#[2-9A-HJ-NP-Z]{8}$/i.test(h)) return openLink(h.slice(1).toUpperCase());
  return renderStart();
}

function renderStart() {
  const d = loadDraft();
  $app.innerHTML = `<div class="page">
    <div class="pr-hero">${I("clipboard-pen-line", { size: "hero", cls: "ic-cyan" })}
      <h1 id="home-title">${esc(form.title)}</h1>${d && d.code ? `<p class="pr-code">Ваш код пациента: <b>${esc(d.code)}</b></p>` : ""}</div>
    <section class="card">
      <ul class="pr-points">
        <li>${I("clock")}<span>Анкета обезличенная. Ответы сохраняются на этом устройстве — можно прерваться и продолжить.</span></li>
        <li>${I("shield-check")}<span>Отправленную анкету видит только врач. Любой вопрос без звёздочки можно пропустить.</span></li>
      </ul>
      ${d && d.touched ? `<div class="actions"><a class="btn wide" href="#/f/${d.steps.length}" id="cont">Продолжить заполнение${I("chevron-right")}</a></div>
             <div class="actions"><button class="btn ghost" id="restart">Начать заново</button></div>`
          : `<div class="actions"><button class="btn wide" id="start">Начать${I("chevron-right")}</button></div>`}
    </section>
    ${isStandalone() ? "" : `<button type="button" class="choice-btn plain row-card" id="install">${icon("smartphone", { size: "tile", cls: "ic-cyan" })}
      <span class="rc-text"><span class="t">Установить приложение</span><span class="s">Анкета откроется как приложение</span></span>${icon("chevron-right", { color: false, cls: "rc-chev" })}</button>`}
  </div>`;
  const ib = document.getElementById("install");
  if (ib) ib.addEventListener("click", install);
  // Скрытый вход в кабинет врача (нужен в установленном приложении, где нет адресной строки):
  // удержание заголовка 1,5 с или 5 нажатий с паузами не больше 3 с. Доступ проверяет база по коду врача.
  // Касание отслеживается напрямую (touch), чтобы системные жесты телефона не сбрасывали удержание.
  const title = document.getElementById("home-title");
  let taps = 0, tapTimer, holdTimer = null, sx = 0, sy = 0, opened = false;
  const openDoctor = () => { opened = true; taps = 0; holdTimer = null; location.hash = "#/doctor"; };
  const startHold = (x, y) => { opened = false; sx = x; sy = y; clearTimeout(holdTimer); holdTimer = setTimeout(openDoctor, 1500); };
  const moveHold = (x, y) => { if (holdTimer && Math.hypot(x - sx, y - sy) > 25) { clearTimeout(holdTimer); holdTimer = null; } };
  const endHold = () => {
    if (opened) return;
    const wasTap = !!holdTimer;
    clearTimeout(holdTimer); holdTimer = null;
    if (!wasTap) return;
    taps++;
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => (taps = 0), 3000);
    if (taps >= 5) openDoctor();
  };
  let lastTouch = 0; // после касания браузер шлёт «мышиные» события — их не считаем
  const isMouse = () => Date.now() - lastTouch > 1000;
  title.addEventListener("touchstart", (e) => { lastTouch = Date.now(); const t = e.touches[0]; startHold(t.clientX, t.clientY); }, { passive: true });
  title.addEventListener("touchmove", (e) => { lastTouch = Date.now(); const t = e.touches[0]; moveHold(t.clientX, t.clientY); }, { passive: true });
  title.addEventListener("touchend", () => { lastTouch = Date.now(); endHold(); });
  title.addEventListener("touchcancel", () => { lastTouch = Date.now(); }); // системный жест не отменяет удержание
  title.addEventListener("mousedown", (e) => { if (isMouse()) startHold(e.clientX, e.clientY); });
  title.addEventListener("mousemove", (e) => { if (isMouse()) moveHold(e.clientX, e.clientY); });
  title.addEventListener("mouseup", () => { if (isMouse()) endHold(); });
  title.addEventListener("contextmenu", (e) => e.preventDefault()); // без системного меню при удержании
  title.addEventListener("selectstart", (e) => e.preventDefault());
  const st = document.getElementById("start");
  if (st) st.addEventListener("click", () => { if (d) draft = d; else newDraft(); location.hash = "#/f/1"; });
  const cont = document.getElementById("cont");
  if (cont) cont.addEventListener("click", () => { draft = d; });
  const rs = document.getElementById("restart");
  if (rs) rs.addEventListener("click", async () => {
    if (!(await askConfirm("Удалить сохранённые ответы и начать анкету сначала?", "Начать заново", "danger"))) return;
    newDraft(d && d.link, d && d.code); location.hash = "#/f/1";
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
      if (it.role === "bp") {
        const [sys = "", dia = ""] = String(v || "").split("/");
        return `<div class="field" data-field="${it.id}"><span class="pr-q" id="l-${it.id}">${esc(it.label)}${req}</span>${hint}
          <div class="bp" role="group" aria-labelledby="l-${it.id}">
            <input type="text" inputmode="numeric" maxlength="3" autocomplete="off" data-bp="${it.id}" data-part="0" placeholder="верхнее" aria-label="Верхнее (систолическое)" value="${esc(sys)}">
            <span>/</span>
            <input type="text" inputmode="numeric" maxlength="3" autocomplete="off" data-bp="${it.id}" data-part="1" placeholder="нижнее" aria-label="Нижнее (диастолическое)" value="${esc(dia)}">
          </div>${err}</div>`;
      }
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

// «Назад» — на предыдущий раздел анкеты (а не по истории браузера: после восстановления
// черновика на другом устройстве в истории браузера прошлых разделов нет).
const goBack = () => { if (draft && draft.steps.length > 1) location.hash = `#/f/${draft.steps.length - 1}`; else location.hash = "#/"; };

function renderSection() {
  const sec = sectionById(form, draft.steps[draft.steps.length - 1]);
  const a = draft.answers;
  const last = sec.end === "submit" || (!sec.end && !nextSectionId(form, sec, a));
  if (sec.end === "decline") {
    $app.innerHTML = `<div class="page pr-page">${topBar(100)}
      <section class="card"><h1>${esc(sec.title)}</h1><p>${nl2br(sec.description.replace(/\s*Если нажмёте «Отправить».*$/s, ""))}</p>
      <p class="muted">Ответы не отправлены. Если передумаете, вернитесь к согласию.</p></section>
      <div class="actions"><button class="btn wide" id="back2">${I("chevron-left")}Вернуться к согласию</button></div></div>`;
    document.getElementById("back2").addEventListener("click", goBack);
    document.getElementById("pr-back").addEventListener("click", goBack);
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
  if (prev) prev.addEventListener("click", goBack);
  document.getElementById("pr-back").addEventListener("click", goBack);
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
    const bp = ev.target.closest("[data-bp]");
    if (bp) {
      bp.value = bp.value.replace(/\D/g, "").slice(0, 3);
      const id = bp.dataset.bp;
      const [sys, dia] = [...root.querySelectorAll(`[data-bp="${id}"]`)].map((x) => x.value);
      if (sys || dia) a[id] = `${sys}/${dia}`; else delete a[id];
      if (bp.dataset.part === "0" && sys.length === 3) root.querySelector(`[data-bp="${id}"][data-part="1"]`).focus();
      clearErr(id);
      clearTimeout(mountInputs.t);
      mountInputs.t = setTimeout(saveDraft, 300);
      return;
    }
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
  const codeItem = sec.items.find((i) => i.role === "code");
  if (codeItem && !draft.link) {
    btn.disabled = true;
    try {
      const r = await api.codeCheck(String(draft.answers[codeItem.id]).trim());
      if (r && r.error) { document.getElementById(`e-${codeItem.id}`).textContent = r.error; btn.disabled = false; return; }
    } catch (e) { document.getElementById("err").textContent = e.message; btn.disabled = false; return; }
    btn.disabled = false;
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
    const res = await api.submit(answers, form.version, draft.link, roleItem(form, "code").id);
    clearTimeout(remoteTimer); remoteTimer = null;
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
    if (!doctorCache || h === "#/doctor" || h === "#/doctor/links") [doctorCache, codesCache] = await Promise.all([api.list(), api.codes()]);
  } catch (e) {
    if (e.status === 403) return renderActivate();
    $app.innerHTML = `<div class="page"><p class="error">${esc(e.message)}</p></div>`;
    return;
  }
  if (h === "#/doctor/links") return renderLinks();
  if (h === "#/doctor/ai") return renderAi();
  const id = Number(h.split("/")[2]);
  if (id) return renderSubmission(doctorCache.find((x) => x.id === id));
  return renderList();
}

const doctorTabs = (on) => `<div class="seg pr-tabs"><a href="#/doctor" class="${on === "list" ? "on" : ""}">Анкеты</a><a href="#/doctor/links" class="${on === "links" ? "on" : ""}">Ссылки</a><a href="#/doctor/ai" class="${on === "ai" ? "on" : ""}">ИИ-коннектор</a></div>`;
const noteOf = (code) => { const c = (codesCache || []).find((x) => x.code === String(code)); return c && c.note ? c.note : ""; };
const linkUrl = (tok) => (/^[2-9A-HJ-NP-Z]{8}$/.test(tok) ? `${location.origin}${location.pathname}#${tok}` : `${location.origin}${location.pathname}#/k/${encodeURIComponent(tok)}`);
const fmtD = (iso) => new Date(iso).toLocaleDateString("ru-RU");
// ссылка для отправки пациенту: короткая (clck.ru), если получена, иначе обычная
const shareUrl = (c) => c.short_url || linkUrl(c.token);
// получить короткую ссылку для кода и сохранить её в базе; false — не вышло
async function ensureShort(c) {
  if (c.short_url) return true;
  const short = await shortenUrl(linkUrl(c.token));
  if (!short) return false;
  try { await api.setShort(c.code, short); } catch { /* ссылка всё равно годится для отправки */ }
  c.short_url = short;
  const cached = (codesCache || []).find((x) => x.code === c.code);
  if (cached) cached.short_url = short;
  return true;
}
const sendText = (c) => `Здравствуйте! Перед приёмом в клинике LMB, пожалуйста, заполните анкету: ${shareUrl(c)}
Ваш код пациента: ${c.code}.

Заполнение займёт 10–15 минут. Заполнять можно в течение дня. Ответы сохраняются автоматически: если вас отвлекут, просто откройте эту же ссылку и продолжите с того места, где остановились.`;

function loadScript(src) {
  return new Promise((res, rej) => {
    if ([...document.scripts].some((x) => x.src.includes(src.split("?")[0]))) return res();
    const el = document.createElement("script"); el.src = src; el.onload = res; el.onerror = () => rej(new Error("Не удалось загрузить QR-код"));
    document.head.appendChild(el);
  });
}
async function qrImg(text) {
  await loadScript("js/vendor/qrcode.js?v=__BUILD__");
  const qr = window.qrcode(0, "M"); qr.addData(text); qr.make();
  return `<img class="pr-qr" alt="QR-код ссылки" src="${qr.createDataURL(6, 2)}">`;
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast("Скопировано"); }
  catch {
    const ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); toast("Скопировано"); } catch { toast("Не удалось скопировать — выделите ссылку вручную", true); }
    ta.remove();
  }
}
function linkActions(c) {
  return `<div class="actions pr-link-act">
    <button class="btn small" data-act="copy" data-code="${esc(c.code)}">${I("copy")}Скопировать</button>
    <a class="btn small ghost" data-wa="${esc(c.code)}" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(sendText(c))}">${I("link")}WhatsApp</a>
    ${navigator.share ? `<button class="btn small ghost" data-act="share" data-code="${esc(c.code)}">${I("smartphone")}Отправить</button>` : ""}
    <button class="btn small ghost" data-act="qr" data-code="${esc(c.code)}">${I("qr-code")}QR-код</button></div>`;
}
async function showQr(c) {
  const dlg = document.createElement("div");
  dlg.className = "modal";
  dlg.innerHTML = `<div class="modal-box pr-qr-box" role="dialog" aria-modal="true" aria-labelledby="q-t"><h2 id="q-t">Код пациента ${esc(c.code)}</h2>
    ${await qrImg(linkUrl(c.token))}<p class="hint">Пациент наводит камеру телефона на QR-код — анкета откроется с уже подставленным кодом.</p>
    <div class="actions"><button class="btn" data-a="ok">Закрыть</button></div></div>`;
  document.body.appendChild(dlg);
  dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-a]")) dlg.remove(); });
}
function askNote(c) {
  return new Promise((resolve) => {
    const dlg = document.createElement("div");
    dlg.className = "modal";
    dlg.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="n-t"><h2 id="n-t">Пометка к коду ${esc(c.code)}</h2>
      <input type="text" id="n-v" maxlength="100" value="${esc(c.note || "")}" aria-label="Пометка">
      <div class="actions"><button class="btn" data-a="ok">Сохранить</button><button class="btn ghost" data-a="no">Отмена</button></div></div>`;
    document.body.appendChild(dlg);
    const inp = dlg.querySelector("#n-v"); inp.focus();
    dlg.addEventListener("click", (e) => { const a = e.target.closest("[data-a]"); if (a) { dlg.remove(); resolve(a.dataset.a === "ok" ? inp.value : null); } });
  });
}

async function renderAi() {
  let keys = [];
  try { keys = await api.connectors(); } catch (e) { toast(e.message, true); }
  $app.innerHTML = `<div class="page">${doctorTabs("ai")}
    <section class="card"><h2>ИИ-коннектор для Claude и ChatGPT</h2>
      <p>Ассистент сможет читать анкеты и по вашей просьбе готовить черновик записи первичного приёма в медкарту: жалобы, анамнез, данные со слов пациента, баллы опросников. Доступ только на чтение.</p>
      <div class="note warn">Ответы анкет — данные о здоровье. При подключении они передаются компании-разработчику ассистента (Anthropic или OpenAI) за пределы Казахстана. Подключайте только с согласия пациентов и одобрения клиники; в анкетах нет ФИО — только коды.</div>
      <div class="field"><label for="ai-label">Название ключа</label><input type="text" id="ai-label" maxlength="60" placeholder="Например: Claude врача"></div>
      <div class="actions"><button class="btn" id="ai-new">${I("key-round")}Создать адрес коннектора</button></div>
      <div id="ai-out"></div><p class="error" id="err" role="alert"></p></section>
    <section class="card"><h2>Как подключить</h2>
      <p><b>Claude</b> (claude.ai или приложение): Настройки → Коннекторы → «Добавить свой коннектор» → вставьте адрес коннектора → Добавить. Затем в чате: «Подготовь запись в медкарту по анкете 7739».</p>
      <p><b>ChatGPT</b>: Настройки → Приложения и коннекторы → Дополнительно → включите «Режим разработчика» → «Создать» → вставьте адрес, тип аутентификации «Без аутентификации». В чате выберите коннектор в меню «+».</p>
      <p class="hint">Адрес коннектора — как пароль: в нём ключ доступа ко всем анкетам. Не пересылайте его; если он попал к посторонним, отзовите ключ ниже.</p></section>
    <div class="card-head"><h2>Ключи</h2></div>
    <section class="card">${keys.length ? `<ul class="list">${keys.map((k) => `<li><div><b>${esc(k.label || "Без названия")}</b>
      <div class="meta">создан ${fmtDT(k.created_at)} · ${k.last_used_at ? `последний запрос ${fmtDT(k.last_used_at)}` : "ещё не использовался"}</div></div>
      <button class="btn small danger" data-revoke="${k.id}">${I("x")}Отозвать</button></li>`).join("")}</ul>` : '<p class="muted">Ключей пока нет.</p>'}</section></div>`;
  document.getElementById("ai-new").addEventListener("click", async (ev) => {
    const btn = ev.currentTarget; btn.disabled = true;
    try {
      const r = await api.newConnector(document.getElementById("ai-label").value.trim());
      const url = api.connectorUrl(r.key);
      await renderAi();
      document.getElementById("ai-out").innerHTML = `<div class="pr-new"><p><b>Адрес коннектора</b> — скопируйте сейчас, повторно он не показывается:</p>
        <input type="text" readonly class="pr-linkval" value="${esc(url)}" aria-label="Адрес коннектора">
        <div class="actions pr-link-act"><button class="btn small" id="ai-copy">${I("copy")}Скопировать</button></div></div>`;
      document.getElementById("ai-copy").addEventListener("click", () => copyText(url));
      document.getElementById("ai-out").scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (e) { document.getElementById("err").textContent = e.message; btn.disabled = false; }
  });
  document.querySelectorAll("[data-revoke]").forEach((b) => b.addEventListener("click", async () => {
    if (!(await askConfirm("Отозвать ключ? Ассистенты с этим адресом сразу потеряют доступ к анкетам.", "Отозвать", "danger"))) return;
    try { await api.revokeConnector(Number(b.dataset.revoke)); toast("Ключ отозван"); renderAi(); } catch (e) { toast(e.message, true); }
  }));
}

function renderLinks() {
  const codes = codesCache || [];
  const waiting = codes.filter((c) => !c.used_at).length;
  const row = (c) => `<li data-q="${esc((c.code + " " + (c.note || "")).toLowerCase())}" data-st="${c.used_at ? "done" : "wait"}">
    <div class="pr-lrow"><div><b class="pr-lcode">${esc(c.code)}</b>${c.note ? ` <span>${esc(c.note)}</span>` : ""}
      <div class="meta">выдана ${fmtDT(c.created_at)}</div></div>
      ${c.used_at ? `<a class="badge better" href="#/doctor/${c.submission_id}">заполнена ${fmtD(c.used_at)}</a>`
        : c.draft_at ? `<span class="badge same">заполняет · ${fmtDT(c.draft_at)}</span>` : '<span class="badge none">ждёт заполнения</span>'}</div>
    ${c.used_at ? `<div class="actions pr-link-act"><a class="btn small ghost" href="#/doctor/${c.submission_id}">${I("file-text")}Открыть анкету</a>
        <button class="btn small ghost" data-act="note" data-code="${esc(c.code)}">${I("pencil")}Пометка</button></div>`
      : linkActions(c).replace("</div>", `<button class="btn small ghost" data-act="note" data-code="${esc(c.code)}">${I("pencil")}Пометка</button>
        <button class="btn small danger" data-act="del" data-code="${esc(c.code)}">${I("trash-2")}Отменить</button></div>`)}</li>`;
  $app.innerHTML = `<div class="page">${doctorTabs("links")}
    <section class="card"><h2>Новый пациент</h2>
      <div class="field"><label for="note">Пометка для себя (необязательно)</label>
        <input type="text" id="note" maxlength="100" placeholder="Например: приём 15.12 в 10:30, запись № 152">
        <p class="hint">Не пишите ФИО — по пометке врач узнаёт пациента в журнале записи.</p></div>
      <div class="actions"><button class="btn" id="new">${I("link")}Выдать ссылку</button></div>
      <div id="new-out"></div><p class="error" id="err" role="alert"></p></section>
    <div class="card-head"><h2>Журнал ссылок</h2><span class="muted" id="jcount">выдано ${codes.length}, ждут ${waiting}</span></div>
    <div class="seg" id="flt"><button class="on" data-f="all">Все</button><button data-f="wait">Ждут</button><button data-f="done">Заполнены</button></div>
    <div class="field"><input type="search" id="q" placeholder="Поиск по коду или пометке" aria-label="Поиск"></div>
    <section class="card">${codes.length ? `<ul class="list" id="codes">${codes.map(row).join("")}</ul>` : '<p class="muted">Ссылок пока нет.</p>'}</section>
    <div class="actions"><button class="btn small ghost" id="jcsv">${I("file-down")}Журнал в CSV</button>
      <button class="btn small ghost" id="jxlsx">${I("file-down")}Журнал в Excel</button></div></div>`;
  const byCode = (code) => (codesCache || []).find((x) => x.code === code);
  // коды без короткой ссылки (выданные раньше) сокращаем в фоне — к нажатию кнопок ссылка уже готова
  if (!DEMO) (async () => {
    for (const c of codes.filter((x) => !x.used_at && !x.short_url).slice(0, 8)) {
      if (location.hash !== "#/doctor/links" || !(await ensureShort(c))) continue;
      document.querySelectorAll(`[data-wa="${c.code}"]`).forEach((a) => { a.href = `https://wa.me/?text=${encodeURIComponent(sendText(c))}`; });
    }
  })();
  document.getElementById("new").addEventListener("click", async (ev) => {
    const btn = ev.currentTarget; btn.disabled = true;
    document.getElementById("err").textContent = "";
    try {
      const r = await api.newCode(document.getElementById("note").value.trim());
      codesCache = await api.codes();
      const c = byCode(r.code) || { ...r, note: document.getElementById("note").value.trim() };
      await ensureShort(c);
      if (!document.getElementById("codes")) renderLinks(); // первый код: появляется журнал
      else {
        document.getElementById("codes").insertAdjacentHTML("afterbegin", row(c));
        document.getElementById("jcount").textContent = `выдано ${codesCache.length}, ждут ${codesCache.filter((x) => !x.used_at).length}`;
      }
      const out = document.getElementById("new-out");
      out.innerHTML = `<div class="pr-new"><div class="pr-new-top"><div><span class="muted">Код пациента</span><div class="pr-bigcode">${esc(c.code)}</div></div>${await qrImg(linkUrl(c.token))}</div>
        <input type="text" readonly value="${esc(shareUrl(c))}" aria-label="Ссылка для пациента" class="pr-linkval">
        ${!c.short_url && !DEMO ? `<p class="hint">Короткую ссылку получить не удалось, используется обычная.</p>
        <div class="actions pr-link-act"><button class="btn small" id="reshort">${I("link")}Сократить ссылку</button></div>` : ""}${linkActions(c)}</div>`;
      const rs = document.getElementById("reshort");
      if (rs) rs.addEventListener("click", async () => {
        rs.disabled = true; rs.textContent = "Сокращаем…";
        if (await ensureShort(c)) {
          document.querySelector(".pr-linkval").value = shareUrl(c);
          document.querySelectorAll(`[data-wa="${c.code}"]`).forEach((a) => { a.href = `https://wa.me/?text=${encodeURIComponent(sendText(c))}`; });
          rs.closest(".pr-link-act").previousElementSibling.remove(); rs.closest(".pr-link-act").remove();
          toast("Короткая ссылка готова");
        } else { rs.disabled = false; rs.innerHTML = `${I("link")}Сократить ссылку`; toast("Сервис коротких ссылок не отвечает. Попробуйте ещё раз позже.", true); }
      });
      document.getElementById("note").value = "";
      out.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (e) { document.getElementById("err").textContent = e.message; }
    btn.disabled = false;
  });
  $app.querySelector(".page").addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-act]");
    if (!b) return;
    const c = byCode(b.dataset.code);
    if (!c) return;
    const act = b.dataset.act;
    if (act === "copy") { await ensureShort(c); copyText(shareUrl(c)); }
    else if (act === "share") { await ensureShort(c); navigator.share({ title: "Анкета клиники LMB", text: sendText(c) }).catch(() => {}); }
    else if (act === "qr") showQr(c);
    else if (act === "note") {
      const v = await askNote(c);
      if (v === null) return;
      try { await api.updateCode(c.code, v.trim()); codesCache = await api.codes(); renderLinks(); } catch (e) { toast(e.message, true); }
    } else if (act === "del") {
      if (!(await askConfirm(`Отменить ссылку с кодом ${c.code}? Пациент не сможет по ней отправить анкету.`, "Отменить ссылку", "danger"))) return;
      try { await api.deleteCode(c.code); codesCache = await api.codes(); renderLinks(); toast("Ссылка отменена"); } catch (e) { toast(e.message, true); }
    }
  });
  let filter = "all";
  const apply = () => {
    const q = document.getElementById("q").value.trim().toLowerCase();
    document.querySelectorAll("#codes li").forEach((li) => { li.hidden = (filter !== "all" && li.dataset.st !== filter) || (!!q && !li.dataset.q.includes(q)); });
  };
  document.getElementById("flt").addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]"); if (!b) return;
    filter = b.dataset.f;
    document.querySelectorAll("#flt button").forEach((x) => x.classList.toggle("on", x === b));
    apply();
  });
  document.getElementById("q").addEventListener("input", apply);
  const journal = () => [["Код пациента", "Пометка", "Выдана", "Статус", "Заполнена", "№ анкеты", "Ссылка"]]
    .concat((codesCache || []).slice().reverse().map((c) => [c.code, c.note || "", fmtDT(c.created_at), c.used_at ? "заполнена" : c.draft_at ? "заполняет" : "ждёт",
      c.used_at ? fmtDT(c.used_at) : "", c.submission_id || "", c.used_at ? "" : shareUrl(c)]));
  document.getElementById("jcsv").addEventListener("click", () => downloadCsv(journal(), "priem-zhurnal-ssylok.csv"));
  document.getElementById("jxlsx").addEventListener("click", () => downloadXlsx(journal(), "priem-zhurnal-ssylok.xlsx"));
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
  if (sc.alert) return "worse";
  if (sc.partial || !sc.label) return "none";
  if (/^(норма|в норме|минимальная|нет или минимальные|низкий|нет признаков дисфункции|скрининг отрицательный|нет клинической бессонницы)$/.test(sc.label)) return "better";
  if (/^(лёгкая|лёгкие|промежуточный|избыточная масса|от лёгкой до умеренной|дефицит массы|подпороговая|повышенный риск)$/.test(sc.label)) return "same";
  return "worse";
}
const scoreHtml = (sc) => `<li><div class="pr-sc-top"><b>${esc(sc.title)}</b><span class="pr-num">${esc(String(sc.value).replace(".", ","))}${sc.max ? `<small> / ${sc.max}</small>` : sc.unit ? `<small> ${esc(sc.unit)}</small>` : ""}</span></div>
  ${sc.label ? `<span class="badge ${level(sc)} wrap">${esc(sc.label)}</span>` : ""}${sc.extra ? `<div class="meta">${esc(sc.extra)}</div>` : ""}${sc.note ? `<div class="meta">${esc(sc.note)}</div>` : ""}</li>`;

function renderList() {
  const list = doctorCache || [];
  $app.innerHTML = `<div class="page">${doctorTabs("list")}<div class="card-head"><h1>Анкеты пациентов</h1>
      <button class="btn small ghost" id="reload">${I("refresh-cw")}Обновить</button></div>
    ${DEMO ? '<div class="note warn">Демо-версия: анкеты хранятся только в этом браузере.</div>' : ""}
    <div class="field"><input type="search" id="q" placeholder="Поиск по коду или пометке" aria-label="Поиск"></div>
    <section class="card">${list.length ? `<ul class="list" id="subs">${list.map((s) => {
      const sc = computeScores(form, s.answers).filter((x) => level(x) === "worse").map((x) => x.title.replace(/\s*\(.*$/, ""));
      const note = noteOf(answerOf(form, s.answers, "code"));
      return `<li data-q="${esc((who(s) + " " + (answerOf(form, s.answers, "code") || "") + " " + note).toLowerCase())}"><a class="pr-row" href="#/doctor/${s.id}">
        <div><b>${esc(who(s))}</b> <span class="muted">№ ${s.id}</span>${note ? `<div class="meta">${esc(note)}</div>` : ""}
        <div class="meta">${fmtDT(s.created_at)}${sexOf(s) ? ` · ${sexOf(s)}` : ""}${answerOf(form, s.answers, "age") ? ` · ${esc(answerOf(form, s.answers, "age"))} лет` : ""}</div>
        ${sc.length ? `<div class="meta pr-flag">Обратить внимание: ${esc(sc.join(", "))}</div>` : ""}</div>${I("chevron-right")}</a></li>`;
    }).join("")}</ul>` : '<p class="muted">Анкет пока нет.</p>'}</section>
    <div class="actions"><button class="btn small ghost" id="csv">${I("file-down")}Экспорт CSV</button>
      <button class="btn small ghost" id="xlsx">${I("file-down")}Экспорт Excel</button></div>
    <p class="hint center">версия ${esc(BUILD)}</p>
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
    <div class="card-head"><h1>${esc(who(s))}</h1><span class="muted">№ ${s.id} · ${fmtDT(s.created_at)}</span></div>${noteOf(answerOf(form, ans, "code")) ? `<p class="muted">${esc(noteOf(answerOf(form, ans, "code")))}</p>` : ""}
    ${key ? `<section class="card pr-key">${key}</section>` : ""}
    ${scores.length ? `<section class="card"><h2>Опросники и расчёты</h2><ul class="list pr-scores">${scores.map(scoreHtml).join("")}</ul>
      <p class="hint">Подсказка для врача, не диагноз. GAD-7 и PHQ — официальная русская версия; ISI, IPSS, MRS, МИЭФ-5 и STOP-Bang — по стандартным ключам с ответами из анкеты.</p></section>` : ""}
    ${sections}
    <div class="actions noprint"><button class="btn" id="print">${I("file-down")}Скачать PDF и MD</button>
      <button class="btn danger" id="del">${I("trash-2")}Удалить анкету</button></div></div>`;
  import("./pdf.js?v=__BUILD__").then((m) => m.preloadPdf()).catch(() => {});
  document.getElementById("print").addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    const label = btn.innerHTML;
    btn.textContent = "Готовим файлы…";
    try {
      const { reportPdf, saveFiles } = await import("./pdf.js?v=__BUILD__");
      const r = buildReport(form, s, noteOf(answerOf(form, ans, "code")));
      const base = `anketa-${r.code || s.id}-${s.created_at.slice(0, 10)}`;
      const files = [
        { blob: await reportPdf(r), name: `${base}.pdf`, type: "application/pdf" },
        { blob: new Blob([reportMarkdown(r)], { type: "text/markdown;charset=utf-8" }), name: `${base}.md`, type: "text/markdown" },
      ];
      const res = await saveFiles(files);
      if (res === "needtap") {
        const ok = await askConfirm("PDF и MD готовы. Нажмите «Сохранить», чтобы открыть меню телефона.", "Сохранить");
        if (ok) await saveFiles(files);
      } else if (res === "downloaded") toast("PDF и MD сохранены в загрузки");
    } catch (e) { toast(e.message || "Не удалось создать PDF", true); }
    btn.disabled = false;
    btn.innerHTML = label;
  });
  document.getElementById("del").addEventListener("click", async () => {
    if (!(await askConfirm("Удалить эту анкету безвозвратно?", "Удалить", "danger"))) return;
    try { await api.remove(s.id); doctorCache = null; toast("Анкета удалена"); location.hash = "#/doctor"; }
    catch (e) { toast(e.message, true); }
  });
}

function exportRows(list) {
  const its = items(form).filter((i) => i.type !== "info");
  const head = ["№", "Дата", "Код пациента", "Пометка", "ФИО", "Пол"].concat(form.scores.map((s) => s.title), its.map((i) => i.label));
  const rows = list.slice().sort((a, b) => a.id - b.id).map((s) => {
    const sc = computeScores(form, s.answers);
    return [s.id, fmtDT(s.created_at), String(answerOf(form, s.answers, "code") || ""), noteOf(answerOf(form, s.answers, "code")), String(answerOf(form, s.answers, "name") || ""), sexOf(s)]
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
