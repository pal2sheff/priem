// PDF карточки пациента (jsPDF, шрифт DejaVu с кириллицей). Работает и в установленном приложении,
// где системная печать недоступна (iPhone): файл скачивается или открывается меню «Поделиться».
import { scoreLine } from "./report.js?v=__BUILD__";

const loaded = {};
function loadScript(src) {
  if (!loaded[src]) {
    loaded[src] = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = () => { delete loaded[src]; reject(new Error("Не удалось загрузить модуль PDF. Проверьте интернет.")); };
      document.head.appendChild(s);
    });
  }
  return loaded[src];
}
async function fontBase64(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Не удалось загрузить шрифт для PDF");
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Заранее загрузить библиотеку и шрифты, чтобы PDF собирался мгновенно (важно для меню «Поделиться»).
export function preloadPdf() {
  loadScript("js/vendor/jspdf.umd.min.js?v=__BUILD__").catch(() => {});
  fetch("js/vendor/fonts/DejaVuSans.ttf?v=__BUILD__").catch(() => {});
  fetch("js/vendor/fonts/DejaVuSans-Bold.ttf?v=__BUILD__").catch(() => {});
}

export async function reportPdf(r) {
  await loadScript("js/vendor/jspdf.umd.min.js?v=__BUILD__");
  const [reg, bold] = await Promise.all([fontBase64("js/vendor/fonts/DejaVuSans.ttf?v=__BUILD__"), fontBase64("js/vendor/fonts/DejaVuSans-Bold.ttf?v=__BUILD__")]);
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.addFileToVFS("DejaVuSans.ttf", reg); doc.addFont("DejaVuSans.ttf", "DejaVu", "normal");
  doc.addFileToVFS("DejaVuSans-Bold.ttf", bold); doc.addFont("DejaVuSans-Bold.ttf", "DejaVu", "bold");
  const W = 210, H = 297, M = 16, CW = W - 2 * M;
  const ink = [28, 34, 48], muted = [102, 112, 133], red = [190, 40, 40], line = [221, 228, 238];
  let y = M;
  const need = (h) => { if (y + h > H - M) { doc.addPage(); y = M; } };
  const text = (t, { size = 10, style = "normal", color = ink, indent = 0, gap = 1.2, width = CW } = {}) => {
    doc.setFont("DejaVu", style); doc.setFontSize(size); doc.setTextColor(...color);
    const lines = doc.splitTextToSize(String(t), width - indent);
    const lh = size * 0.42;
    for (const l of lines) { need(lh); doc.text(l, M + indent, y + lh * 0.8); y += lh; }
    y += gap;
  };
  const rule = () => { need(4); doc.setDrawColor(...line); doc.line(M, y + 1, W - M, y + 1); y += 4; };

  text(r.title, { size: 15, style: "bold", gap: 1 });
  text(`${r.who} · анкета № ${r.id} от ${r.created}${r.note ? ` · ${r.note}` : ""}`, { size: 10, color: muted, gap: 3 });
  if (r.key.length) {
    rule();
    text("Основные данные (со слов пациента)", { size: 11.5, style: "bold", gap: 1.5 });
    for (const [k, v] of r.key) text(`${k}: ${v}`, { indent: 2, gap: 0.6 });
    y += 2;
  }
  if (r.scores.length) {
    rule();
    text("Опросники и расчёты", { size: 11.5, style: "bold", gap: 1.5 });
    for (const sc of r.scores) text(scoreLine(sc), { indent: 2, gap: 0.8, color: sc.alert ? red : ink, style: sc.alert ? "bold" : "normal" });
    text("Подсказка для врача, не диагноз.", { size: 8.5, color: muted, indent: 2, gap: 2 });
  }
  for (const sec of r.sections) {
    rule();
    need(12);
    text(sec.title, { size: 11.5, style: "bold", gap: 1.5 });
    for (const [q, a] of sec.rows) {
      need(9);
      text(q, { size: 8.8, color: muted, indent: 2, gap: 0.3 });
      text(a, { size: 10, indent: 2, gap: 1.6 });
    }
  }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); doc.setFont("DejaVu", "normal"); doc.setFontSize(8); doc.setTextColor(...muted);
    doc.text(`${r.who} · анкета № ${r.id} · стр. ${p} из ${pages}`, M, H - 8);
  }
  return doc.output("blob");
}

// Сохранить файлы: на телефоне — меню «Поделиться» (сохранить в «Файлы», отправить, напечатать), иначе — скачать.
// files: [{ blob, name, type }]
export async function saveFiles(files) {
  const mobile = /iPhone|iPad|iPod|Android/.test(navigator.userAgent);
  if (mobile && navigator.canShare) {
    let list = files.map((f) => new File([f.blob], f.name, { type: f.type }));
    // некоторые телефоны не принимают тип text/markdown — тогда тот же файл как обычный текст
    if (!navigator.canShare({ files: list })) list = files.map((f) => new File([f.blob], f.name, { type: f.type.startsWith("text/") ? "text/plain" : f.type }));
    if (navigator.canShare({ files: list })) {
      try { await navigator.share({ files: list, title: files[0].name }); return "shared"; }
      catch (e) {
        if (e && e.name === "AbortError") return "cancelled";
        if (e && e.name === "NotAllowedError") return "needtap"; // телефон требует отдельного нажатия
      }
    }
  }
  for (const [i, f] of files.entries()) {
    if (i) await new Promise((r) => setTimeout(r, 400)); // браузеру нужна пауза между загрузками
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f.blob);
    a.download = f.name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }
  return "downloaded";
}
