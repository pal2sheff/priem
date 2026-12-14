// Карта иконок из утверждённого дизайн-пакета health-diary-design (icon-map.json, без изменений)
// и помощник для вставки готовых SVG из icons.js. Цвет задаётся CSS-классом (CSP запрещает inline-стили).
import { ICONS } from "./icons.js";

export const ICON_MAP = {
  "navigation": {
    "fill": "clipboard-pen-line",
    "history": "chart-no-axes-combined",
    "results": "chart-pie"
  },
  "diaries": {
    "female": "venus",
    "male": "mars"
  },
  "sections": {
    "symptoms": "activity",
    "urinary": "droplets",
    "hemorrhoids": "circle-dot",
    "sexual": "heart"
  },
  "items": {
    "f_dryness": "droplet-off",
    "f_burning": "flame",
    "f_itching": "waves",
    "f_discomfort": "activity",
    "f_dyspareunia": "zap",
    "f_dysuria": "zap",
    "f_urgency": "timer",
    "f_libido": "heart",
    "f_arousal": "sparkles",
    "f_lubrication": "droplets",
    "f_sensitivity": "fingerprint",
    "f_orgasm": "audio-lines",
    "f_satisfaction": "smile",
    "m_frequency": "timer",
    "m_urgency": "timer",
    "m_hesitancy": "droplet",
    "m_weak_stream": "waves",
    "m_incomplete": "circle-dashed",
    "m_perineal": "activity",
    "m_ejac_pain": "zap",
    "m_nocturia": "moon",
    "m_anal_pain": "zap",
    "m_anal_itching": "waves",
    "m_anal_burning": "flame",
    "m_swelling": "circle-dot",
    "m_defecation": "activity",
    "m_bleeding": "droplet-blood",
    "m_libido": "heart",
    "m_morning": "sunrise",
    "m_rigidity": "gauge",
    "m_maintenance": "clock",
    "m_orgasm": "audio-lines",
    "m_satisfaction": "smile"
  },
  "formHeadings": {
    "Исходные данные": "user-round",
    "Период заполнения": "calendar-days",
    "Менструальный цикл": "calendar-heart",
    "Переносимость": "shield-check",
    "Общая оценка": "gauge",
    "Дополнительные замечания": "align-left",
    "Артериальное давление": "heart-pulse",
    "Нежелательные реакции": "circle-alert"
  },
  "reactions": {
    "irritation": "flame",
    "discharge": "droplets",
    "spotting": "droplet-blood",
    "abdominal_pain": "zap",
    "breast": "circle-dot",
    "headache": "brain",
    "dizziness": "rotate-cw",
    "flushing": "thermometer",
    "nasal": "wind",
    "myalgia": "biceps-flexed"
  },
  "catalog": {
    "clipboard-pen-line": {
      "file": "icons/clipboard-pen-line.svg",
      "label": "Дневник",
      "color": "#4C9DFF",
      "group": "Навигация"
    },
    "chart-no-axes-combined": {
      "file": "icons/chart-no-axes-combined.svg",
      "label": "Моя история",
      "color": "#64D2FF",
      "group": "Навигация"
    },
    "chart-pie": {
      "file": "icons/chart-pie.svg",
      "label": "Результаты",
      "color": "#64D2FF",
      "group": "Навигация"
    },
    "venus": {
      "file": "icons/venus.svg",
      "label": "Женское здоровье",
      "color": "#FF5277",
      "group": "Навигация"
    },
    "mars": {
      "file": "icons/mars.svg",
      "label": "Мужское здоровье",
      "color": "#4C9DFF",
      "group": "Навигация"
    },
    "user-round": {
      "file": "icons/user-round.svg",
      "label": "Исходные данные",
      "color": "#AEAEB2",
      "group": "Разделы"
    },
    "calendar-days": {
      "file": "icons/calendar-days.svg",
      "label": "Период наблюдения",
      "color": "#FF9F0A",
      "group": "Разделы"
    },
    "calendar-heart": {
      "file": "icons/calendar-heart.svg",
      "label": "Менструальный цикл",
      "color": "#FF5277",
      "group": "Разделы"
    },
    "activity": {
      "file": "icons/activity.svg",
      "label": "Симптомы",
      "color": "#FF9F0A",
      "group": "Разделы"
    },
    "droplet": {
      "file": "icons/droplet.svg",
      "label": "Капля",
      "color": "#64D2FF",
      "group": "Показатели"
    },
    "droplets": {
      "file": "icons/droplets.svg",
      "label": "Мочеиспускание / увлажнение",
      "color": "#64D2FF",
      "group": "Разделы"
    },
    "circle-dot": {
      "file": "icons/circle-dot.svg",
      "label": "Симптомы геморроя / отёчность",
      "color": "#BF5AF2",
      "group": "Разделы"
    },
    "heart": {
      "file": "icons/heart.svg",
      "label": "Сексуальная функция / либидо",
      "color": "#FF5277",
      "group": "Разделы"
    },
    "heart-pulse": {
      "file": "icons/heart-pulse.svg",
      "label": "Артериальное давление",
      "color": "#FF453A",
      "group": "Разделы"
    },
    "shield-check": {
      "file": "icons/shield-check.svg",
      "label": "Переносимость",
      "color": "#64D2FF",
      "group": "Разделы"
    },
    "circle-alert": {
      "file": "icons/circle-alert.svg",
      "label": "Нежелательные реакции",
      "color": "#FF9F0A",
      "group": "Разделы"
    },
    "gauge": {
      "file": "icons/gauge.svg",
      "label": "Общая оценка / эрекция",
      "color": "#64D2FF",
      "group": "Разделы"
    },
    "align-left": {
      "file": "icons/align-left.svg",
      "label": "Замечания",
      "color": "#AEAEB2",
      "group": "Разделы"
    },
    "droplet-off": {
      "file": "icons/droplet-off.svg",
      "label": "Сухость",
      "color": "#64D2FF",
      "group": "Показатели"
    },
    "flame": {
      "file": "icons/flame.svg",
      "label": "Жжение / раздражение",
      "color": "#FF9F0A",
      "group": "Показатели"
    },
    "waves": {
      "file": "icons/waves.svg",
      "label": "Зуд / слабая струя",
      "color": "#BF5AF2",
      "group": "Показатели"
    },
    "zap": {
      "file": "icons/zap.svg",
      "label": "Болезненность",
      "color": "#FFD60A",
      "group": "Показатели"
    },
    "sparkles": {
      "file": "icons/sparkles.svg",
      "label": "Возбуждение",
      "color": "#FF5277",
      "group": "Показатели"
    },
    "fingerprint": {
      "file": "icons/fingerprint.svg",
      "label": "Чувствительность",
      "color": "#BF5AF2",
      "group": "Показатели"
    },
    "audio-lines": {
      "file": "icons/audio-lines.svg",
      "label": "Оргазм",
      "color": "#FF5277",
      "group": "Показатели"
    },
    "smile": {
      "file": "icons/smile.svg",
      "label": "Удовлетворённость",
      "color": "#64D2FF",
      "group": "Показатели"
    },
    "timer": {
      "file": "icons/timer.svg",
      "label": "Частые позывы",
      "color": "#64D2FF",
      "group": "Показатели"
    },
    "circle-dashed": {
      "file": "icons/circle-dashed.svg",
      "label": "Неполное опорожнение",
      "color": "#64D2FF",
      "group": "Показатели"
    },
    "moon": {
      "file": "icons/moon.svg",
      "label": "Ночные мочеиспускания",
      "color": "#7D7AFF",
      "group": "Показатели"
    },
    "sunrise": {
      "file": "icons/sunrise.svg",
      "label": "Утренняя эрекция",
      "color": "#FF9F0A",
      "group": "Показатели"
    },
    "clock": {
      "file": "icons/clock.svg",
      "label": "Поддержание эрекции",
      "color": "#4C9DFF",
      "group": "Показатели"
    },
    "brain": {
      "file": "icons/brain.svg",
      "label": "Головная боль",
      "color": "#AEAEB2",
      "group": "Показатели"
    },
    "rotate-cw": {
      "file": "icons/rotate-cw.svg",
      "label": "Головокружение",
      "color": "#AEAEB2",
      "group": "Показатели"
    },
    "thermometer": {
      "file": "icons/thermometer.svg",
      "label": "Покраснение лица",
      "color": "#FF9F0A",
      "group": "Показатели"
    },
    "wind": {
      "file": "icons/wind.svg",
      "label": "Заложенность носа",
      "color": "#64D2FF",
      "group": "Показатели"
    },
    "biceps-flexed": {
      "file": "icons/biceps-flexed.svg",
      "label": "Мышечная боль",
      "color": "#AEAEB2",
      "group": "Показатели"
    },
    "bell": {
      "file": "icons/bell.svg",
      "label": "Напоминания",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "calendar-plus": {
      "file": "icons/calendar-plus.svg",
      "label": "Календарь",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "smartphone": {
      "file": "icons/smartphone.svg",
      "label": "Установка",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "key-round": {
      "file": "icons/key-round.svg",
      "label": "Восстановление",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "link": {
      "file": "icons/link.svg",
      "label": "Личная ссылка",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "qr-code": {
      "file": "icons/qr-code.svg",
      "label": "QR-код",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "circle-check": {
      "file": "icons/circle-check.svg",
      "label": "Сохранить",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "pencil": {
      "file": "icons/pencil.svg",
      "label": "Изменить",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "trash-2": {
      "file": "icons/trash-2.svg",
      "label": "Удалить",
      "color": "#FF453A",
      "group": "Действия"
    },
    "file-down": {
      "file": "icons/file-down.svg",
      "label": "Экспорт",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "sliders-horizontal": {
      "file": "icons/sliders-horizontal.svg",
      "label": "Фильтры",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "refresh-cw": {
      "file": "icons/refresh-cw.svg",
      "label": "Обновить",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "users": {
      "file": "icons/users.svg",
      "label": "Участники",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "file-text": {
      "file": "icons/file-text.svg",
      "label": "Памятка",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "copy": {
      "file": "icons/copy.svg",
      "label": "Копировать",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "settings": {
      "file": "icons/settings.svg",
      "label": "Настройки",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "chevron-left": {
      "file": "icons/chevron-left.svg",
      "label": "Назад",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "chevron-right": {
      "file": "icons/chevron-right.svg",
      "label": "Подробнее",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "x": {
      "file": "icons/x.svg",
      "label": "Закрыть",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "droplet-blood": {
      "file": "icons/droplet-blood.svg",
      "label": "Кровотечение",
      "color": "#FF453A",
      "group": "Показатели"
    },
    "check": {
      "file": "icons/check.svg",
      "label": "Выбрано",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "minus": {
      "file": "icons/minus.svg",
      "label": "Без изменений",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "trending-up": {
      "file": "icons/trending-up.svg",
      "label": "Рост значения",
      "color": "#AEAEB2",
      "group": "Действия"
    },
    "trending-down": {
      "file": "icons/trending-down.svg",
      "label": "Снижение значения",
      "color": "#AEAEB2",
      "group": "Действия"
    }
  }
};

// Рекомендованные цвета каталога → CSS-классы (см. style.css, раздел «Иконки»).
const COLOR_CLASS = {
  "#4C9DFF": "ic-blue",
  "#64D2FF": "ic-cyan",
  "#FF5277": "ic-pink",
  "#AEAEB2": "ic-gray",
  "#FF9F0A": "ic-orange",
  "#BF5AF2": "ic-purple",
  "#FF453A": "ic-red",
  "#FFD60A": "ic-yellow",
  "#7D7AFF": "ic-indigo"
};

/**
 * HTML готовой иконки по доверенному ключу. Неизвестный ключ → пустая строка.
 * opts.size: "" | "small" | "hero" | "tile"; opts.color: false — без цвета каталога (наследует currentColor).
 */
export function icon(name, opts = {}) {
  const svg = ICONS[name];
  if (!svg) return "";
  const entry = ICON_MAP.catalog[name];
  const color = opts.color === false || !entry ? "" : COLOR_CLASS[entry.color] || "";
  const cls = ["hd-icon", opts.size || "", color, opts.cls || ""].filter(Boolean).join(" ");
  return `<span class="${cls}" aria-hidden="true">${svg}</span>`;
}

export const itemIcon = (id, opts) => icon(ICON_MAP.items[id], opts);
export const sectionIcon = (id, opts) => icon(ICON_MAP.sections[id], opts);
export const headingIcon = (title, opts) => icon(ICON_MAP.formHeadings[title], opts);
export const reactionIcon = (id, opts) => icon(ICON_MAP.reactions[id], opts);
export const diaryIcon = (sex, opts) => icon(ICON_MAP.diaries[sex], opts);
