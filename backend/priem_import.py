"""Импорт анкеты из Google Forms в файл вопросов приложения «Первичный приём».

Сохраните страницу формы (viewform) в файл и запустите:
    python -m backend.priem_import form.html
Получится site/form.json: разделы, вопросы, варианты ответов, переходы между разделами
и разметка опросников для подсчёта баллов. Идентификаторы вопросов берутся из Google Forms
(entry.NNN), поэтому после правки формы в Google и повторного импорта прежние ответы сохраняют смысл.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "site" / "form.json"

GOTO_NEXT, GOTO_SUBMIT = -2, -3

# Опросники: раздел формы → правила подсчёта (баллы = номер варианта + offset).
SCORED_SECTIONS = {
    "Тревога": "gad7",
    "Настроение": "phq2",
    "Трудности со сном": "sleep",
    "Храп и дыхание во сне": "stopbang",
    "Менопауза: что вы замечаете": "mrs",
    "Эрекция: последние 4 недели": "iief5",
    "Мочеиспускание: подробно": "lut",
}

SCORES = [
    {"id": "bmi", "title": "Индекс массы тела", "kind": "bmi",
     "bands": [[0, 18.49, "дефицит массы"], [18.5, 24.99, "норма"], [25, 29.99, "избыточная масса"],
               [30, 34.99, "ожирение 1 степени"], [35, 39.99, "ожирение 2 степени"], [40, 999, "ожирение 3 степени"]]},
    {"id": "gad7", "title": "Тревога (GAD-7)", "kind": "sum", "offset": 0, "max": 21,
     "bands": [[0, 4, "минимальная"], [5, 9, "лёгкая"], [10, 14, "умеренная"], [15, 21, "выраженная"]]},
    {"id": "phq2", "title": "Настроение (PHQ-2)", "kind": "sum", "offset": 0, "max": 6,
     "bands": [[0, 2, "скрининг отрицательный"], [3, 6, "скрининг положительный — уточнить PHQ-9"]]},
    {"id": "sleep", "title": "Бессонница (6 из 7 вопросов ISI)", "kind": "sum", "offset": 0, "max": 24,
     "note": "нет вопроса «заметны ли проблемы окружающим», поэтому сумма 0–24, а не балл ISI"},
    {"id": "stopbang", "title": "Риск апноэ сна (STOP-Bang)", "kind": "stopbang", "max": 8,
     "bands": [[0, 2, "низкий"], [3, 4, "промежуточный"], [5, 8, "высокий"]]},
    {"id": "mrs", "title": "Менопаузальные симптомы (MRS)", "kind": "sum", "offset": 0, "max": 44,
     "bands": [[0, 4, "нет или минимальные"], [5, 8, "лёгкие"], [9, 16, "умеренные"], [17, 44, "выраженные"]]},
    {"id": "iief5", "title": "Эректильная функция (МИЭФ-5)", "kind": "sum", "offset": 1, "max": 25,
     "bands": [[5, 7, "тяжёлая дисфункция"], [8, 11, "умеренная"], [12, 16, "от лёгкой до умеренной"],
               [17, 21, "лёгкая"], [22, 25, "нет признаков дисфункции"]]},
    {"id": "lut", "title": "Симптомы мочеиспускания", "kind": "sum", "offset": 0, "max": 28, "qol": True,
     "note": "7 вопросов, сумма 0–28; варианты ответа упрощены, поэтому это не балл IPSS"},
]

TITLE = "Анкета первичного приёма клиники LMB"

# Тексты, сокращённые для приложения (при повторном импорте сохраняются).
CONSENT_LABEL = ""  # заголовок раздела уже называет согласие
CONSENT_TEXT = ("Даю согласие клинике LMB Astana (г. Астана, пр. Туран, 60) на сбор, обработку, хранение, "
                "использование, передачу и обезличивание моих персональных данных, включая данные о здоровье. "
                "Цели: оказание медицинской помощи, запись на приём, анализы и обследования, ведение медицинских "
                "документов, информирование о визитах и результатах, выполнение требований законодательства "
                "Республики Казахстан в сфере здравоохранения.")

NUMERIC_HINTS = ("см", "кг", "лет", "Сколько", "Пульс", "Во сколько", "Код пациента", "килограмм")


def load(path: str):
    html = Path(path).read_text("utf-8")
    m = re.search(r"FB_PUBLIC_LOAD_DATA_\s*=\s*(\[.*?\]);\s*</script>", html, re.S)
    if not m:
        sys.exit("В файле нет данных формы (FB_PUBLIC_LOAD_DATA_). Сохраните страницу viewform целиком.")
    return json.loads(m.group(1))


def g(a, i, d=None):
    return a[i] if isinstance(a, list) and len(a) > i and a[i] is not None else d


def role_of(label: str) -> str | None:
    l = label.lower()
    rules = [("код пациента", "code"), ("фамилия, имя", "name"), ("полных лет", "age"), ("рост, см", "height"),
             ("вес, кг", "weight"), ("обхват шеи", "neck"), ("обхват талии", "waist"), ("давление, если", "bp"),
             ("пульс в покое", "pulse")]
    return next((r for k, r in rules if k in l), None)


def convert(d) -> dict:
    form = d[1]
    title = TITLE  # название для приложения; в Google: g(form, 8)
    sections = [{"id": "start", "title": "", "description": "", "items": [], "next": None}]
    sec = sections[0]
    for q in form[1]:
        typ, label, desc = q[3], (g(q, 1) or "").strip(), (g(q, 2) or "").strip()
        if typ == 8:
            nav = g(q, 5, GOTO_NEXT)
            sec["next"] = "submit" if nav == GOTO_SUBMIT else (None if nav == GOTO_NEXT else f"s{nav}")
            sec = {"id": f"s{q[0]}", "title": label, "description": desc, "items": [], "next": None}
            sections.append(sec)
            continue
        if typ == 6:
            if "обработке данных" in label or "обработку персональных данных" in desc:
                label, desc = CONSENT_LABEL, CONSENT_TEXT
            sec["items"].append({"id": f"i{q[0]}", "type": "info", "label": label, "text": desc})
            continue
        sub = q[4][0]
        item = {"id": f"q{sub[0]}", "label": label}
        if desc:
            item["hint"] = desc
        item["required"] = bool(g(sub, 2))
        opts = g(sub, 1) or []
        if typ in (0, 1):
            item["type"] = "paragraph" if typ == 1 else "text"
            if typ == 0 and any(h.lower() in label.lower() for h in NUMERIC_HINTS):
                item["inputmode"] = "numeric"
            r = role_of(label)
            if r:
                item["role"] = r
        elif typ in (2, 3, 4):
            item["type"] = "multi" if typ == 4 else "single"
            item["options"] = []
            for o in opts:
                if not o[0] and g(o, 4):
                    item["other"] = True
                    continue
                opt = {"label": o[0]}
                goto = g(o, 2)
                if goto:
                    opt["goto"] = "submit" if goto == GOTO_SUBMIT else (None if goto == GOTO_NEXT else f"s{goto}")
                item["options"].append(opt)
        elif typ == 5:
            item["type"] = "scale"
            vals = [int(o[0]) for o in opts]
            item["min"], item["max"] = min(vals), max(vals)
            labels = g(sub, 3) or ["", ""]
            item["minLabel"], item["maxLabel"] = labels[0] or "", labels[1] or ""
        elif typ == 10:
            item["type"] = "time"
        elif typ == 9:
            item["type"] = "date"
        else:
            raise SystemExit(f"Неизвестный тип вопроса {typ}: {label}")
        if label == "Ваш пол":
            item["role"] = "sex"
        if "Подтверждение" == label:
            item["role"] = "consent"
        sc = SCORED_SECTIONS.get(sec["title"])
        if sc and item["type"] == "single" and not any(o.get("goto") for o in item["options"]):
            first = next((i for i in sec["items"] if i.get("score") == sc), None)
            if first is None or len(first["options"]) == len(item["options"]):
                item["score"] = sc
        sec["items"].append(item)
    # имена разделов, у которых нет вопросов (кроме служебных), оставляем — они показывают текст
    for s in sections:
        t = s["title"]
        if t == "Отказ от согласия":
            s["end"] = "decline"
        if t == "Завершение":
            s["end"] = "submit"
    # роли последнего блока «Мочеиспускание: подробно»: последний вопрос с вариантами — качество жизни
    lut = [i for s in sections for i in s["items"] if i.get("score") == "lut"]
    if lut:
        lut[-1]["score"] = "lut_qol"
    # значения ответов «Ваш пол» для ветвления в подсчётах
    for s in sections:
        for i in s["items"]:
            if i.get("role") == "sex":
                for o, v in zip(i["options"], ["female", "male", "other"]):
                    o["value"] = v
            if i.get("role") == "consent":
                for o, v in zip(i["options"], ["yes", "no"]):
                    o["value"] = v
    return {"version": 1, "title": title, "description": (g(form, 0) or "").strip(), "sections": sections, "scores": SCORES}


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    data = convert(load(sys.argv[1]))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", "utf-8")
    n = sum(len([i for i in s["items"] if i["type"] != "info"]) for s in data["sections"])
    print(f"Сохранено: {OUT} — разделов {len(data['sections'])}, вопросов {n}")


if __name__ == "__main__":
    main()
