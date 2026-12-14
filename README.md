# Анкета первичного приёма клиники LMB

Анкета пациента перед первой консультацией и кабинет врача. Работает как приложение (можно установить
на телефон или компьютер), отдельно от «Дневника исследования».

- Анкета: https://pal2sheff.github.io/priem/
- Кабинет врача: https://pal2sheff.github.io/priem/#/doctor

## Устройство
- `site/` — приложение (HTML, CSS, JS без сборки), публикуется на GitHub Pages (`.github/workflows/pages.yml`).
- `site/form.json` — вопросы. Импорт из Google Forms: сохраните страницу формы и выполните
  `python -m backend.priem_import form.html`, затем `python -m backend.build_priem_sql`.
- `supabase/priem.sql` — база (отдельный проект Supabase). Выполните в SQL Editor; код врача:
  `select pr_new_doctor_code();` (показывается один раз; новый код отключает прежние устройства).
- `deploy/priem-supabase.json` — адрес и публичный ключ проекта Supabase (не секрет). Без него — демо-версия
  (анкеты только в браузере, код врача `demo`). `name_entry: true` включает вход по ФИО.

## Безопасность
- Пациент может только отправить анкету; прочитать анкеты может только врач с кодом доступа.
- Сервер принимает только вопросы и варианты ответов из анкеты; прямой доступ к таблицам закрыт.
- Ответы до отправки хранятся черновиком на устройстве пациента и удаляются после отправки.

## Проверка
    pip install pytest "psycopg[binary]"
    PR_PG_DSN="postgresql://postgres@localhost:5432/test" python -m pytest -q backend/tests
    PR_PG_DSN="…" python -m backend.dev_server --port 8200
