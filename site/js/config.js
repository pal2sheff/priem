// Настройки «Первичного приёма».
// mode: "supabase" — отдельная база Supabase (адрес и публичный ключ подставляются при публикации);
//       "demo"     — анкеты хранятся только в этом браузере.
// nameEntry: false — пациент входит только по коду; true — можно выбрать вход по ФИО.
window.PRIEM_CONFIG = { mode: "demo", supabaseUrl: "", supabaseKey: "", nameEntry: false };
