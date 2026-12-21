-- =====================================================================
--  Первичный приём — база данных для отдельного проекта Supabase (PostgreSQL).
--  Файл собран автоматически: python -m backend.build_priem_sql
--  Выполните его целиком в Supabase → SQL Editor → New query → Run.
--  Повторный запуск безопасен: анкеты не удаляются.
--
--  Безопасность:
--   * прямой доступ к таблицам из браузера закрыт (RLS без политик + revoke);
--   * пациент может только отправить анкету (pr_submit) и не может прочитать ни одну анкету;
--   * анкеты доступны только с токеном врача, выданным после ввода кода доступа;
--   * сервер принимает только вопросы и варианты ответов из анкеты.
--
--  Код доступа врача (показывается один раз — сохраните):  select pr_new_doctor_code();
-- =====================================================================

create table if not exists pr_config (
  id int primary key default 1 check (id = 1),
  doctor_code_hash text
);
insert into pr_config (id) values (1) on conflict (id) do nothing;

create table if not exists pr_submissions (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  version int not null,
  answers jsonb not null
);
-- выданные коды пациентов и персональные ссылки
create table if not exists pr_codes (
  code text primary key,
  token text not null unique,
  note text,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  submission_id bigint
);
alter table pr_submissions add column if not exists code text;
-- черновик по персональной ссылке: ответы восстанавливаются в любом браузере (удаляется после отправки)
alter table pr_codes add column if not exists draft jsonb;
alter table pr_codes add column if not exists draft_at timestamptz;
-- короткая ссылка clck.ru, полученная кабинетом врача (для журнала и повторной отправки)
alter table pr_codes add column if not exists short_url text;

-- ключи ИИ-коннектора (ChatGPT, Claude): только чтение анкет; хранится хеш ключа
create table if not exists pr_connector_keys (
  id bigint generated always as identity primary key,
  key_hash text not null unique,
  label text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create table if not exists pr_doctor_tokens (
  token_hash text primary key,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create table if not exists pr_doctor_attempts (ts timestamptz not null default now());

-- справочник вопросов анкеты (пересоздаётся при каждом запуске)
drop table if exists pr_options;
drop table if exists pr_items;
create table pr_items (id text primary key, type text not null, role text, other boolean not null, minv int, maxv int);
create table pr_options (item text not null references pr_items(id), label text not null, value text);
insert into pr_items (id, type, role, other, minv, maxv) values
  ('q1682253773', 'single', null, false, null, null),
  ('q1037752026', 'text', 'code', false, null, null),
  ('q1412966388', 'text', 'name', false, null, null),
  ('q2079238056', 'single', 'consent', false, null, null),
  ('q1414160840', 'text', 'age', false, null, null),
  ('q771697981', 'text', 'height', false, null, null),
  ('q1984415008', 'text', 'weight', false, null, null),
  ('q311556097', 'single', null, false, null, null),
  ('q1113177892', 'text', null, false, null, null),
  ('q1799400172', 'text', 'waist', false, null, null),
  ('q1417289455', 'text', 'bp', false, null, null),
  ('q44662076', 'text', 'pulse', false, null, null),
  ('q1688885719', 'text', null, false, null, null),
  ('q1356291510', 'multi', null, true, null, null),
  ('q1491520558', 'text', null, false, null, null),
  ('q853209303', 'text', null, false, null, null),
  ('q1450698163', 'text', null, false, null, null),
  ('q170276674', 'single', null, true, null, null),
  ('q1998051944', 'scale', null, false, 0, 10),
  ('q1347089351', 'multi', null, true, null, null),
  ('q407094147', 'paragraph', null, false, null, null),
  ('q2112069987', 'paragraph', null, false, null, null),
  ('q2105686467', 'multi', null, true, null, null),
  ('q910946427', 'paragraph', null, false, null, null),
  ('q1028542672', 'paragraph', null, false, null, null),
  ('q172191356', 'multi', null, true, null, null),
  ('q1552490527', 'single', null, false, null, null),
  ('q628582103', 'paragraph', null, false, null, null),
  ('q1497365279', 'multi', null, false, null, null),
  ('q854169760', 'single', null, false, null, null),
  ('q1937354305', 'single', null, false, null, null),
  ('q1468620723', 'single', null, false, null, null),
  ('q1757498467', 'single', null, false, null, null),
  ('q1460860089', 'text', null, false, null, null),
  ('q1529716107', 'single', null, true, null, null),
  ('q758661782', 'single', null, false, null, null),
  ('q266641494', 'single', null, false, null, null),
  ('q904310339', 'single', null, false, null, null),
  ('q1601319962', 'text', null, false, null, null),
  ('q892854134', 'time', null, false, null, null),
  ('q656476826', 'single', null, false, null, null),
  ('q1933792893', 'single', null, false, null, null),
  ('q1369571682', 'single', null, false, null, null),
  ('q214102992', 'single', null, false, null, null),
  ('q824668875', 'multi', null, true, null, null),
  ('q82835346', 'text', null, false, null, null),
  ('q2139501810', 'text', null, false, null, null),
  ('q939397658', 'time', null, false, null, null),
  ('q73744204', 'time', null, false, null, null),
  ('q1041210207', 'single', null, false, null, null),
  ('q773558977', 'single', null, false, null, null),
  ('q1997332032', 'multi', null, false, null, null),
  ('q1989317596', 'single', null, true, null, null),
  ('q130563589', 'multi', null, true, null, null),
  ('q1982602480', 'text', null, false, null, null),
  ('q1030057498', 'text', null, false, null, null),
  ('q424863624', 'single', null, false, null, null),
  ('q1443806921', 'single', null, false, null, null),
  ('q61970490', 'text', null, false, null, null),
  ('q1667584655', 'single', null, false, null, null),
  ('q427949497', 'scale', null, false, 0, 10),
  ('q1040978814', 'scale', null, false, 0, 10),
  ('q21464161', 'scale', null, false, 0, 10),
  ('q1665537094', 'scale', null, false, 0, 10),
  ('q1268325202', 'scale', null, false, 0, 10),
  ('q851691833', 'scale', null, false, 0, 10),
  ('q2008221750', 'single', null, false, null, null),
  ('q2145100749', 'single', null, false, null, null),
  ('q1304870516', 'single', null, false, null, null),
  ('q610936233', 'single', null, false, null, null),
  ('q1406416358', 'single', null, false, null, null),
  ('q285397681', 'single', null, false, null, null),
  ('q1532302449', 'single', null, false, null, null),
  ('q2014853391', 'single', null, false, null, null),
  ('q377631098', 'single', null, false, null, null),
  ('q618381827', 'single', null, false, null, null),
  ('q1471504070', 'single', null, false, null, null),
  ('q_phq9_3', 'single', null, false, null, null),
  ('q_phq9_4', 'single', null, false, null, null),
  ('q_phq9_5', 'single', null, false, null, null),
  ('q_phq9_6', 'single', null, false, null, null),
  ('q_phq9_7', 'single', null, false, null, null),
  ('q_phq9_8', 'single', null, false, null, null),
  ('q_phq9_9', 'single', 'risk', false, null, null),
  ('q1187056094', 'single', null, false, null, null),
  ('q540296695', 'single', null, false, null, null),
  ('q384201174', 'single', null, false, null, null),
  ('q46208769', 'single', null, false, null, null),
  ('q282901750', 'single', null, false, null, null),
  ('q899224092', 'single', null, false, null, null),
  ('q1559426755', 'text', 'neck', false, null, null),
  ('q622884456', 'paragraph', null, false, null, null),
  ('q1193168497', 'single', null, false, null, null),
  ('q2057921549', 'single', null, false, null, null),
  ('q983425237', 'single', null, false, null, null),
  ('q1926040552', 'single', null, false, null, null),
  ('q649391715', 'single', null, false, null, null),
  ('q_isi_notice', 'single', null, false, null, null),
  ('q617718843', 'single', null, false, null, null),
  ('q525169317', 'single', null, false, null, null),
  ('q116816316', 'single', null, false, null, null),
  ('q2043116100', 'text', null, false, null, null),
  ('q1957362930', 'text', null, false, null, null),
  ('q771949613', 'paragraph', null, false, null, null),
  ('q1489911921', 'single', 'sex', false, null, null),
  ('q708609329', 'single', null, false, null, null),
  ('q1825137441', 'single', null, false, null, null),
  ('q291767341', 'single', null, false, null, null),
  ('q1574424073', 'multi', null, true, null, null),
  ('q1224157406', 'text', null, false, null, null),
  ('q1728719390', 'text', null, false, null, null),
  ('q1996441559', 'single', null, false, null, null),
  ('q997053392', 'single', null, false, null, null),
  ('q1169107533', 'text', null, false, null, null),
  ('q537777069', 'text', null, false, null, null),
  ('q1313908217', 'single', null, true, null, null),
  ('q293199595', 'text', null, false, null, null),
  ('q277949847', 'single', null, false, null, null),
  ('q1588699240', 'text', null, false, null, null),
  ('q1565862242', 'single', null, false, null, null),
  ('q2015680427', 'single', null, false, null, null),
  ('q153661370', 'single', null, false, null, null),
  ('q1863275547', 'single', null, false, null, null),
  ('q2055341925', 'single', null, false, null, null),
  ('q1471539049', 'single', null, false, null, null),
  ('q162344538', 'single', null, false, null, null),
  ('q1479063218', 'single', null, false, null, null),
  ('q616956856', 'single', null, false, null, null),
  ('q311621110', 'single', null, false, null, null),
  ('q115657779', 'single', null, false, null, null),
  ('q742454439', 'paragraph', null, false, null, null),
  ('q61776123', 'multi', null, true, null, null),
  ('q257842614', 'single', null, false, null, null),
  ('q784539059', 'single', null, false, null, null),
  ('q1178466201', 'single', null, false, null, null),
  ('q1241965991', 'single', null, false, null, null),
  ('q1470734438', 'single', null, false, null, null),
  ('q1546947253', 'single', null, false, null, null),
  ('q309362997', 'single', null, false, null, null),
  ('q1981080103', 'single', null, false, null, null),
  ('q39669823', 'single', null, false, null, null),
  ('q1891526366', 'paragraph', null, false, null, null),
  ('q1456076880', 'single', null, false, null, null),
  ('q1751867682', 'single', null, false, null, null),
  ('q1737699503', 'single', null, false, null, null),
  ('q362913263', 'single', null, false, null, null),
  ('q1411862946', 'single', null, false, null, null),
  ('q169397381', 'single', null, false, null, null),
  ('q625316947', 'single', null, false, null, null),
  ('q358367058', 'single', null, false, null, null),
  ('q1223627814', 'single', null, false, null, null),
  ('q647005825', 'paragraph', null, false, null, null),
  ('q1315569567', 'multi', null, true, null, null),
  ('q321898088', 'multi', null, false, null, null),
  ('q1207288008', 'paragraph', null, false, null, null);
insert into pr_options (item, label, value) values
  ('q1682253773', 'По коду пациента (рекомендуется)', null),
  ('q1682253773', 'По имени', null),
  ('q2079238056', 'Подтверждаю: ознакомлен(а) и даю согласие', 'yes'),
  ('q2079238056', 'Не подтверждаю', 'no'),
  ('q311556097', 'Нет', null),
  ('q311556097', 'Снизился', null),
  ('q311556097', 'Вырос', null),
  ('q311556097', 'Не знаю', null),
  ('q1356291510', 'Нехватка энергии', null),
  ('q1356291510', 'Плохой сон', null),
  ('q1356291510', 'Лишний вес', null),
  ('q1356291510', 'Боль', null),
  ('q1356291510', 'Проблемы с желудком и кишечником', null),
  ('q1356291510', 'Стресс или плохое настроение', null),
  ('q1356291510', 'Снижение сексуального влечения', null),
  ('q170276674', 'Несколько дней назад', null),
  ('q170276674', 'Несколько недель назад', null),
  ('q170276674', 'Несколько месяцев назад', null),
  ('q170276674', 'Несколько лет назад', null),
  ('q1347089351', 'Гипертония (повышенное давление)', null),
  ('q1347089351', 'Болезни сердца: стенокардия, инфаркт, перебои в работе сердца', null),
  ('q1347089351', 'Астма или хроническая болезнь лёгких', null),
  ('q1347089351', 'Диабет или преддиабет', null),
  ('q1347089351', 'Ожирение', null),
  ('q1347089351', 'Болезни щитовидной железы', null),
  ('q1347089351', 'Болезни желудка и кишечника', null),
  ('q1347089351', 'Болезни печени или желчного пузыря', null),
  ('q1347089351', 'Болезни почек', null),
  ('q1347089351', 'Болезни суставов и позвоночника', null),
  ('q1347089351', 'Тревога или депрессия', null),
  ('q1347089351', 'Онкологическое заболевание', null),
  ('q1347089351', 'Нет хронических болезней', null),
  ('q1347089351', 'Не знаю', null),
  ('q2105686467', 'Инфаркт или инсульт в молодом возрасте (мужчины до 55 лет, женщины до 65 лет)', null),
  ('q2105686467', 'Гипертония', null),
  ('q2105686467', 'Диабет', null),
  ('q2105686467', 'Ожирение', null),
  ('q2105686467', 'Онкологические болезни', null),
  ('q2105686467', 'Болезни щитовидной железы', null),
  ('q2105686467', 'Деменция (тяжёлые нарушения памяти)', null),
  ('q2105686467', 'Ничего из перечисленного', null),
  ('q2105686467', 'Не знаю', null),
  ('q172191356', 'Гормоны, в том числе тестостерон', null),
  ('q172191356', 'Препараты для снижения веса', null),
  ('q172191356', 'Гормоны щитовидной железы', null),
  ('q172191356', 'Ничего из этого', null),
  ('q1552490527', 'Есть', null),
  ('q1552490527', 'Нет, не знаю о такой', null),
  ('q1552490527', 'Не знаю', null),
  ('q1497365279', 'Запоры', null),
  ('q1497365279', 'Жидкий стул', null),
  ('q1497365279', 'Вздутие', null),
  ('q1497365279', 'Изжога', null),
  ('q1497365279', 'Тяжесть после еды', null),
  ('q1497365279', 'Боль в животе', null),
  ('q1497365279', 'Ничего не беспокоит', null),
  ('q854169760', '1', null),
  ('q854169760', '2', null),
  ('q854169760', '3', null),
  ('q854169760', '4 и более', null),
  ('q1937354305', 'Да', null),
  ('q1937354305', 'Нет', null),
  ('q1468620723', 'Да', null),
  ('q1468620723', 'Нет', null),
  ('q1757498467', 'Да', null),
  ('q1757498467', 'Нет', null),
  ('q1529716107', 'Считаю калории', null),
  ('q1529716107', 'Слежу за размером порций', null),
  ('q1529716107', 'Половина тарелки — овощи, остальное — белок и гарнир', null),
  ('q1529716107', 'Не слежу', null),
  ('q758661782', 'Да', null),
  ('q758661782', 'Нет', null),
  ('q758661782', 'Не знаю', null),
  ('q266641494', 'Да', null),
  ('q266641494', 'Нет', null),
  ('q266641494', 'Не знаю', null),
  ('q904310339', 'Менее 1', null),
  ('q904310339', '1–1,5', null),
  ('q904310339', '1,5–2', null),
  ('q904310339', '2–2,5', null),
  ('q904310339', 'Более 2,5', null),
  ('q904310339', 'Не знаю', null),
  ('q656476826', 'Нет', null),
  ('q656476826', 'Редко', null),
  ('q656476826', 'Регулярно', null),
  ('q1933792893', 'Да', null),
  ('q1933792893', 'Пока нет', null),
  ('q1933792893', 'Затрудняюсь ответить', null),
  ('q1369571682', 'Не пью', null),
  ('q1369571682', 'Раз в месяц или реже', null),
  ('q1369571682', '2–4 раза в месяц', null),
  ('q1369571682', '2–3 раза в неделю', null),
  ('q1369571682', '4 раза в неделю и чаще', null),
  ('q214102992', '1–2', null),
  ('q214102992', '3–4', null),
  ('q214102992', '5–6', null),
  ('q214102992', '7–9', null),
  ('q214102992', '10 и более', null),
  ('q214102992', 'Не пью', null),
  ('q824668875', 'Нет и не курил(а)', null),
  ('q824668875', 'Курил(а), но бросил(а)', null),
  ('q824668875', 'Сигареты', null),
  ('q824668875', 'Электронные сигареты или вейп', null),
  ('q1041210207', 'Менее 5', null),
  ('q1041210207', '5–6', null),
  ('q1041210207', '6–7', null),
  ('q1041210207', '7–8', null),
  ('q1041210207', '8–9', null),
  ('q1041210207', 'Более 9', null),
  ('q773558977', 'Да', null),
  ('q773558977', 'Нет', null),
  ('q1997332032', 'Трудно заснуть', null),
  ('q1997332032', 'Просыпаюсь ночью', null),
  ('q1997332032', 'Просыпаюсь слишком рано', null),
  ('q1997332032', 'Храплю', null),
  ('q1997332032', 'Близкие замечали, что я перестаю дышать во сне', null),
  ('q1997332032', 'Хочется спать днём', null),
  ('q1997332032', 'Ничего из этого', null),
  ('q1989317596', 'В основном сидячая', null),
  ('q1989317596', 'Активная, много двигаюсь', null),
  ('q1989317596', 'Сменная или ночная', null),
  ('q130563589', 'Почти ничем', null),
  ('q130563589', 'Хожу пешком', null),
  ('q130563589', 'Силовые тренировки', null),
  ('q130563589', 'Кардио: бег, велосипед, эллипс', null),
  ('q130563589', 'Плавание', null),
  ('q130563589', 'Йога', null),
  ('q424863624', 'Да', null),
  ('q424863624', 'Нет', null),
  ('q424863624', 'Не знаю', null),
  ('q1443806921', 'Да', null),
  ('q1443806921', 'Частично', null),
  ('q1443806921', 'Нет', null),
  ('q1667584655', 'Да', null),
  ('q1667584655', 'Пока нет', null),
  ('q1667584655', 'Затрудняюсь ответить', null),
  ('q2008221750', 'Да', null),
  ('q2008221750', 'Нет', null),
  ('q2008221750', 'Предпочитаю обсудить с врачом', null),
  ('q2145100749', 'Ни разу', null),
  ('q2145100749', 'Несколько дней', null),
  ('q2145100749', 'Более недели', null),
  ('q2145100749', 'Почти каждый день', null),
  ('q1304870516', 'Ни разу', null),
  ('q1304870516', 'Несколько дней', null),
  ('q1304870516', 'Более недели', null),
  ('q1304870516', 'Почти каждый день', null),
  ('q610936233', 'Ни разу', null),
  ('q610936233', 'Несколько дней', null),
  ('q610936233', 'Более недели', null),
  ('q610936233', 'Почти каждый день', null),
  ('q1406416358', 'Ни разу', null),
  ('q1406416358', 'Несколько дней', null),
  ('q1406416358', 'Более недели', null),
  ('q1406416358', 'Почти каждый день', null),
  ('q285397681', 'Ни разу', null),
  ('q285397681', 'Несколько дней', null),
  ('q285397681', 'Более недели', null),
  ('q285397681', 'Почти каждый день', null),
  ('q1532302449', 'Ни разу', null),
  ('q1532302449', 'Несколько дней', null),
  ('q1532302449', 'Более недели', null),
  ('q1532302449', 'Почти каждый день', null),
  ('q2014853391', 'Ни разу', null),
  ('q2014853391', 'Несколько дней', null),
  ('q2014853391', 'Более недели', null),
  ('q2014853391', 'Почти каждый день', null),
  ('q377631098', 'Да', null),
  ('q377631098', 'Нет', null),
  ('q377631098', 'Предпочитаю обсудить с врачом', null),
  ('q618381827', 'Ни разу', null),
  ('q618381827', 'Несколько дней', null),
  ('q618381827', 'Более недели', null),
  ('q618381827', 'Почти каждый день', null),
  ('q1471504070', 'Ни разу', null),
  ('q1471504070', 'Несколько дней', null),
  ('q1471504070', 'Более недели', null),
  ('q1471504070', 'Почти каждый день', null),
  ('q_phq9_3', 'Ни разу', null),
  ('q_phq9_3', 'Несколько дней', null),
  ('q_phq9_3', 'Более недели', null),
  ('q_phq9_3', 'Почти каждый день', null),
  ('q_phq9_4', 'Ни разу', null),
  ('q_phq9_4', 'Несколько дней', null),
  ('q_phq9_4', 'Более недели', null),
  ('q_phq9_4', 'Почти каждый день', null),
  ('q_phq9_5', 'Ни разу', null),
  ('q_phq9_5', 'Несколько дней', null),
  ('q_phq9_5', 'Более недели', null),
  ('q_phq9_5', 'Почти каждый день', null),
  ('q_phq9_6', 'Ни разу', null),
  ('q_phq9_6', 'Несколько дней', null),
  ('q_phq9_6', 'Более недели', null),
  ('q_phq9_6', 'Почти каждый день', null),
  ('q_phq9_7', 'Ни разу', null),
  ('q_phq9_7', 'Несколько дней', null),
  ('q_phq9_7', 'Более недели', null),
  ('q_phq9_7', 'Почти каждый день', null),
  ('q_phq9_8', 'Ни разу', null),
  ('q_phq9_8', 'Несколько дней', null),
  ('q_phq9_8', 'Более недели', null),
  ('q_phq9_8', 'Почти каждый день', null),
  ('q_phq9_9', 'Ни разу', null),
  ('q_phq9_9', 'Несколько дней', null),
  ('q_phq9_9', 'Более недели', null),
  ('q_phq9_9', 'Почти каждый день', null),
  ('q1187056094', 'Да', null),
  ('q1187056094', 'Нет', null),
  ('q1187056094', 'Предпочитаю обсудить с врачом', null),
  ('q540296695', 'Храп, остановки дыхания во сне или сонливость днём', null),
  ('q540296695', 'Трудно заснуть или спать не просыпаясь', null),
  ('q384201174', 'Да', null),
  ('q384201174', 'Нет', null),
  ('q384201174', 'Не знаю', null),
  ('q46208769', 'Да', null),
  ('q46208769', 'Нет', null),
  ('q46208769', 'Не знаю', null),
  ('q282901750', 'Да', null),
  ('q282901750', 'Нет', null),
  ('q282901750', 'Не знаю', null),
  ('q899224092', 'Да', null),
  ('q899224092', 'Нет', null),
  ('q899224092', 'Не знаю', null),
  ('q1193168497', 'Да', null),
  ('q1193168497', 'Нет', null),
  ('q2057921549', 'Нет', null),
  ('q2057921549', 'Слабо', null),
  ('q2057921549', 'Умеренно', null),
  ('q2057921549', 'Сильно', null),
  ('q2057921549', 'Очень сильно', null),
  ('q983425237', 'Нет', null),
  ('q983425237', 'Слабо', null),
  ('q983425237', 'Умеренно', null),
  ('q983425237', 'Сильно', null),
  ('q983425237', 'Очень сильно', null),
  ('q1926040552', 'Нет', null),
  ('q1926040552', 'Слабо', null),
  ('q1926040552', 'Умеренно', null),
  ('q1926040552', 'Сильно', null),
  ('q1926040552', 'Очень сильно', null),
  ('q649391715', 'Нет', null),
  ('q649391715', 'Слабо', null),
  ('q649391715', 'Умеренно', null),
  ('q649391715', 'Сильно', null),
  ('q649391715', 'Очень сильно', null),
  ('q_isi_notice', 'Совсем не заметно', null),
  ('q_isi_notice', 'Немного', null),
  ('q_isi_notice', 'Отчасти', null),
  ('q_isi_notice', 'Сильно', null),
  ('q_isi_notice', 'Очень сильно', null),
  ('q617718843', 'Нет', null),
  ('q617718843', 'Слабо', null),
  ('q617718843', 'Умеренно', null),
  ('q617718843', 'Сильно', null),
  ('q617718843', 'Очень сильно', null),
  ('q525169317', 'Нет', null),
  ('q525169317', 'Слабо', null),
  ('q525169317', 'Умеренно', null),
  ('q525169317', 'Сильно', null),
  ('q525169317', 'Очень сильно', null),
  ('q116816316', 'Менее 1 месяца', null),
  ('q116816316', '1–3 месяца', null),
  ('q116816316', 'Более 3 месяцев', null),
  ('q1489911921', 'Женщина', 'female'),
  ('q1489911921', 'Мужчина', 'male'),
  ('q1489911921', 'Предпочитаю обсудить с врачом', 'other'),
  ('q708609329', 'Нет', null),
  ('q708609329', 'Да', null),
  ('q708609329', 'Не знаю', null),
  ('q708609329', 'Предпочитаю обсудить с врачом', null),
  ('q1825137441', 'Нет', null),
  ('q1825137441', 'Да', null),
  ('q1825137441', 'Предпочитаю обсудить с врачом', null),
  ('q291767341', 'Нет', null),
  ('q291767341', 'Да', null),
  ('q291767341', 'Пока не решила', null),
  ('q291767341', 'Предпочитаю обсудить с врачом', null),
  ('q1574424073', 'Миома', null),
  ('q1574424073', 'Эндометриоз', null),
  ('q1574424073', 'Поликистоз яичников', null),
  ('q1574424073', 'Кисты яичников', null),
  ('q1574424073', 'Болезни молочных желёз', null),
  ('q1574424073', 'Рак молочной железы или женских органов', null),
  ('q1574424073', 'Удаление матки или яичников', null),
  ('q1574424073', 'Ничего из этого', null),
  ('q1574424073', 'Предпочитаю обсудить с врачом', null),
  ('q1996441559', 'Нет', null),
  ('q1996441559', 'Умеренно', null),
  ('q1996441559', 'Сильно', null),
  ('q1996441559', 'Предпочитаю обсудить с врачом', null),
  ('q997053392', 'Нет', null),
  ('q997053392', 'Слегка', null),
  ('q997053392', 'Сильно', null),
  ('q997053392', 'Предпочитаю обсудить с врачом', null),
  ('q1313908217', 'Нет', null),
  ('q1313908217', 'При менопаузе', null),
  ('q1313908217', 'Для защиты от беременности', null),
  ('q1313908217', 'Предпочитаю обсудить с врачом', null),
  ('q277949847', 'Идут регулярно', null),
  ('q277949847', 'Стали нерегулярными или реже', null),
  ('q277949847', 'Прекратились', null),
  ('q277949847', 'Нет из-за беременности, кормления, препаратов или операции', null),
  ('q277949847', 'Предпочитаю обсудить с врачом', null),
  ('q1565862242', 'Нет', null),
  ('q1565862242', 'Слабо', null),
  ('q1565862242', 'Умеренно', null),
  ('q1565862242', 'Сильно', null),
  ('q1565862242', 'Очень сильно', null),
  ('q2015680427', 'Нет', null),
  ('q2015680427', 'Слабо', null),
  ('q2015680427', 'Умеренно', null),
  ('q2015680427', 'Сильно', null),
  ('q2015680427', 'Очень сильно', null),
  ('q153661370', 'Нет', null),
  ('q153661370', 'Слабо', null),
  ('q153661370', 'Умеренно', null),
  ('q153661370', 'Сильно', null),
  ('q153661370', 'Очень сильно', null),
  ('q1863275547', 'Нет', null),
  ('q1863275547', 'Слабо', null),
  ('q1863275547', 'Умеренно', null),
  ('q1863275547', 'Сильно', null),
  ('q1863275547', 'Очень сильно', null),
  ('q2055341925', 'Нет', null),
  ('q2055341925', 'Слабо', null),
  ('q2055341925', 'Умеренно', null),
  ('q2055341925', 'Сильно', null),
  ('q2055341925', 'Очень сильно', null),
  ('q1471539049', 'Нет', null),
  ('q1471539049', 'Слабо', null),
  ('q1471539049', 'Умеренно', null),
  ('q1471539049', 'Сильно', null),
  ('q1471539049', 'Очень сильно', null),
  ('q162344538', 'Нет', null),
  ('q162344538', 'Слабо', null),
  ('q162344538', 'Умеренно', null),
  ('q162344538', 'Сильно', null),
  ('q162344538', 'Очень сильно', null),
  ('q1479063218', 'Нет', null),
  ('q1479063218', 'Слабо', null),
  ('q1479063218', 'Умеренно', null),
  ('q1479063218', 'Сильно', null),
  ('q1479063218', 'Очень сильно', null),
  ('q616956856', 'Нет', null),
  ('q616956856', 'Слабо', null),
  ('q616956856', 'Умеренно', null),
  ('q616956856', 'Сильно', null),
  ('q616956856', 'Очень сильно', null),
  ('q311621110', 'Нет', null),
  ('q311621110', 'Слабо', null),
  ('q311621110', 'Умеренно', null),
  ('q311621110', 'Сильно', null),
  ('q311621110', 'Очень сильно', null),
  ('q115657779', 'Нет', null),
  ('q115657779', 'Слабо', null),
  ('q115657779', 'Умеренно', null),
  ('q115657779', 'Сильно', null),
  ('q115657779', 'Очень сильно', null),
  ('q61776123', 'Простатит', null),
  ('q61776123', 'Доброкачественное увеличение простаты (аденома)', null),
  ('q61776123', 'Рак простаты', null),
  ('q61776123', 'Операция на простате', null),
  ('q61776123', 'Ничего из этого', null),
  ('q61776123', 'Не знаю', null),
  ('q61776123', 'Предпочитаю обсудить с врачом', null),
  ('q257842614', 'Регулярно', null),
  ('q257842614', 'Редко', null),
  ('q257842614', 'Нет', null),
  ('q257842614', 'Предпочитаю обсудить с врачом', null),
  ('q784539059', 'Сейчас', null),
  ('q784539059', 'Раньше', null),
  ('q784539059', 'Никогда', null),
  ('q784539059', 'Предпочитаю обсудить с врачом', null),
  ('q1178466201', 'Нет', null),
  ('q1178466201', 'Есть', null),
  ('q1178466201', 'Предпочитаю обсудить с врачом', null),
  ('q1241965991', 'Да', null),
  ('q1241965991', 'Нет', null),
  ('q1470734438', 'Совсем не уверен', null),
  ('q1470734438', 'Слабо уверен', null),
  ('q1470734438', 'Умеренно уверен', null),
  ('q1470734438', 'Скорее уверен', null),
  ('q1470734438', 'Полностью уверен', null),
  ('q1546947253', 'Никогда или почти никогда', null),
  ('q1546947253', 'Редко', null),
  ('q1546947253', 'Примерно в половине случаев', null),
  ('q1546947253', 'В большинстве случаев', null),
  ('q1546947253', 'Всегда или почти всегда', null),
  ('q309362997', 'Никогда или почти никогда', null),
  ('q309362997', 'Редко', null),
  ('q309362997', 'Примерно в половине случаев', null),
  ('q309362997', 'В большинстве случаев', null),
  ('q309362997', 'Всегда или почти всегда', null),
  ('q1981080103', 'Крайне трудно', null),
  ('q1981080103', 'Очень трудно', null),
  ('q1981080103', 'Трудно', null),
  ('q1981080103', 'Немного трудно', null),
  ('q1981080103', 'Не трудно', null),
  ('q39669823', 'Совсем не удовлетворён', null),
  ('q39669823', 'Мало удовлетворён', null),
  ('q39669823', 'Отчасти удовлетворён', null),
  ('q39669823', 'В основном удовлетворён', null),
  ('q39669823', 'Полностью удовлетворён', null),
  ('q1456076880', 'Да', null),
  ('q1456076880', 'Нет', null),
  ('q1456076880', 'Предпочитаю обсудить с врачом', null),
  ('q1751867682', 'Ни разу', null),
  ('q1751867682', 'Реже чем в 1 случае из 5', null),
  ('q1751867682', 'Реже чем в половине случаев', null),
  ('q1751867682', 'Примерно в половине случаев', null),
  ('q1751867682', 'Чаще чем в половине случаев', null),
  ('q1751867682', 'Почти всегда', null),
  ('q1737699503', 'Ни разу', null),
  ('q1737699503', 'Реже чем в 1 случае из 5', null),
  ('q1737699503', 'Реже чем в половине случаев', null),
  ('q1737699503', 'Примерно в половине случаев', null),
  ('q1737699503', 'Чаще чем в половине случаев', null),
  ('q1737699503', 'Почти всегда', null),
  ('q362913263', 'Ни разу', null),
  ('q362913263', 'Реже чем в 1 случае из 5', null),
  ('q362913263', 'Реже чем в половине случаев', null),
  ('q362913263', 'Примерно в половине случаев', null),
  ('q362913263', 'Чаще чем в половине случаев', null),
  ('q362913263', 'Почти всегда', null),
  ('q1411862946', 'Ни разу', null),
  ('q1411862946', 'Реже чем в 1 случае из 5', null),
  ('q1411862946', 'Реже чем в половине случаев', null),
  ('q1411862946', 'Примерно в половине случаев', null),
  ('q1411862946', 'Чаще чем в половине случаев', null),
  ('q1411862946', 'Почти всегда', null),
  ('q169397381', 'Ни разу', null),
  ('q169397381', 'Реже чем в 1 случае из 5', null),
  ('q169397381', 'Реже чем в половине случаев', null),
  ('q169397381', 'Примерно в половине случаев', null),
  ('q169397381', 'Чаще чем в половине случаев', null),
  ('q169397381', 'Почти всегда', null),
  ('q625316947', 'Ни разу', null),
  ('q625316947', 'Реже чем в 1 случае из 5', null),
  ('q625316947', 'Реже чем в половине случаев', null),
  ('q625316947', 'Примерно в половине случаев', null),
  ('q625316947', 'Чаще чем в половине случаев', null),
  ('q625316947', 'Почти всегда', null),
  ('q358367058', 'Ни разу', null),
  ('q358367058', '1 раз', null),
  ('q358367058', '2 раза', null),
  ('q358367058', '3 раза', null),
  ('q358367058', '4 раза', null),
  ('q358367058', '5 раз и более', null),
  ('q1223627814', 'Прекрасно', null),
  ('q1223627814', 'Хорошо', null),
  ('q1223627814', 'В целом удовлетворительно', null),
  ('q1223627814', 'Пополам: и доволен(льна), и недоволен(льна)', null),
  ('q1223627814', 'В целом неудовлетворительно', null),
  ('q1223627814', 'Плохо', null),
  ('q1223627814', 'Очень плохо', null),
  ('q1315569567', 'Анализы крови', null),
  ('q1315569567', 'УЗИ', null),
  ('q1315569567', 'ЭКГ или суточный монитор сердца и давления', null),
  ('q1315569567', 'КТ или МРТ', null),
  ('q1315569567', 'Анализ состава тела', null),
  ('q1315569567', 'Никаких', null),
  ('q321898088', 'Уже у врача', null),
  ('q321898088', 'На телефоне', null),
  ('q321898088', 'На бумаге', null),
  ('q321898088', 'Результатов нет', null);

do $$
declare t text;
begin
  foreach t in array array['pr_config','pr_submissions','pr_codes','pr_connector_keys','pr_doctor_tokens','pr_doctor_attempts','pr_items','pr_options'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from public', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on table %I from anon', t); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on table %I from authenticated', t); end if;
  end loop;
end $$;

create or replace function pr__err(msg text) returns void language plpgsql as $$
begin raise exception using message = msg, errcode = 'P0001'; end $$;

create or replace function pr__sha(t text) returns text language sql immutable as $$
  select encode(sha256(convert_to(t, 'UTF8')), 'hex') $$;

-- ------------------------------------------------------------ отправка анкеты
drop function if exists pr_submit(jsonb, int);
create or replace function pr_submit(p_answers jsonb, p_version int, p_token text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare k text; v jsonb; base text; it pr_items; e jsonb; n int; new_id bigint;
  v_code text; nm text; consent text; c pr_codes; code_id text;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then perform pr__err('Пустая анкета'); end if;
  if octet_length(p_answers::text) > 200000 then perform pr__err('Анкета слишком большая'); end if;
  if (select count(*) from pr_submissions where created_at > now() - interval '10 minutes') >= 60 then
    perform pr__err('Слишком много анкет за короткое время. Повторите через несколько минут.');
  end if;
  for k, v in select * from jsonb_each(p_answers) loop
    base := regexp_replace(k, '__other$', '');
    select * into it from pr_items where id = base;
    if not found then perform pr__err('Неизвестный вопрос в анкете. Обновите страницу.'); end if;
    if k <> base then
      if not it.other or jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 300 then perform pr__err('Некорректный ответ «Другое»'); end if;
      continue;
    end if;
    if it.type = 'scale' then
      if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not between it.minv and it.maxv or (v #>> '{}')::numeric % 1 <> 0 then
        perform pr__err('Некорректная оценка по шкале');
      end if;
    elsif it.type = 'multi' then
      if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 30 then perform pr__err('Некорректный ответ'); end if;
      for e in select * from jsonb_array_elements(v) loop
        if jsonb_typeof(e) <> 'string' or not ((it.other and e #>> '{}' = 'Другое')
            or exists (select 1 from pr_options o where o.item = it.id and o.label = e #>> '{}')) then
          perform pr__err('Вариант ответа не найден. Обновите страницу.');
        end if;
      end loop;
    elsif it.type = 'single' then
      if jsonb_typeof(v) <> 'string' or not ((it.other and v #>> '{}' = 'Другое')
          or exists (select 1 from pr_options o where o.item = it.id and o.label = v #>> '{}')) then
        perform pr__err('Вариант ответа не найден. Обновите страницу.');
      end if;
    else
      if jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 2000 then perform pr__err('Слишком длинный ответ'); end if;
    end if;
  end loop;
  select p_answers ->> i.id into v_code from pr_items i where i.role = 'code';
  select p_answers ->> i.id into nm from pr_items i where i.role = 'name';
  select o.value into consent from pr_items i join pr_options o on o.item = i.id and o.label = p_answers ->> i.id where i.role = 'consent';
  if coalesce(consent, '') <> 'yes' then perform pr__err('Без согласия на обработку данных анкету отправить нельзя'); end if;
  select id into code_id from pr_items where role = 'code';
  if p_token is not null then
    select * into c from pr_codes where token = p_token for update;
    if not found then perform pr__err('Ссылка недействительна. Попросите у координатора новую.'); end if;
  elsif coalesce(v_code, '') ~ '^\d{4,8}$' then
    select * into c from pr_codes where pr_codes.code = v_code for update;
    if not found then perform pr__err('Код не найден. Проверьте код или попросите у координатора ссылку.'); end if;
  elsif length(btrim(coalesce(nm, ''))) < 3 then
    perform pr__err('Укажите код пациента');
  end if;
  if c.code is not null then
    if c.used_at is not null then perform pr__err('Анкета по этому коду уже отправлена. Если нужно заполнить заново, попросите новую ссылку.'); end if;
    p_answers := p_answers || jsonb_build_object(code_id, c.code);
  end if;
  insert into pr_submissions (version, answers, code) values (coalesce(p_version, 1), p_answers, c.code) returning id into new_id;
  if c.code is not null then update pr_codes set used_at = now(), submission_id = new_id, draft = null where pr_codes.code = c.code; end if;
  return jsonb_build_object('id', new_id);
end $$;

-- Проверка персональной ссылки и кода (пациенту видно только сам код и использован ли он).
create or replace function pr_link_info(p_token text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select jsonb_build_object('code', code, 'used', used_at is not null, 'draft', case when used_at is null then draft end) from pr_codes
                   where token = coalesce(p_token, '') and length(coalesce(p_token, '')) between 8 and 64),
                  jsonb_build_object('error', 'Ссылка недействительна. Попросите у координатора новую.')) $$;

create or replace function pr_draft_save(p_token text, p_draft jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_draft is null or jsonb_typeof(p_draft) <> 'object' or octet_length(p_draft::text) > 200000 then
    perform pr__err('Некорректный черновик');
  end if;
  update pr_codes set draft = p_draft, draft_at = now()
    where token = coalesce(p_token, '') and used_at is null and length(coalesce(p_token, '')) between 8 and 64;
  return found;
end $$;

create or replace function pr_code_check(p_code text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select case when used_at is null then jsonb_build_object('ok', true)
                     else jsonb_build_object('error', 'Анкета по этому коду уже отправлена. Если нужно заполнить заново, попросите новую ссылку.') end
                   from pr_codes where code = btrim(coalesce(p_code, ''))),
                  jsonb_build_object('error', 'Код не найден. Проверьте код или попросите у координатора ссылку.')) $$;

-- ------------------------------------------------------------ врач
create or replace function pr_set_doctor_code(p_code text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_code is null or length(p_code) < 12 then perform pr__err('Код должен быть не короче 12 символов'); end if;
  update pr_config set doctor_code_hash = pr__sha(p_code) where id = 1;
  delete from pr_doctor_tokens;
  return 'Код врача сохранён. Все ранее открытые устройства отключены.';
end $$;

create or replace function pr_new_doctor_code() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare c text := substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 24);
begin perform pr_set_doctor_code(c); return c; end $$;

create or replace function pr__doctor_ok(p_token text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_token is null or length(p_token) > 200 then return false; end if;
  update pr_doctor_tokens set last_used_at = now() where token_hash = pr__sha(p_token);
  return found;
end $$;

create or replace function pr_doctor_activate(p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare ch text := (select doctor_code_hash from pr_config where id = 1); tok text;
begin
  if ch is null then return jsonb_build_object('error', 'Кабинет врача не настроен: задайте код в Supabase (select pr_new_doctor_code();).'); end if;
  delete from pr_doctor_attempts where ts < now() - interval '1 day';
  if (select count(*) from pr_doctor_attempts where ts > now() - interval '15 minutes') >= 10 then
    return jsonb_build_object('error', 'Слишком много попыток. Повторите через 15 минут.');
  end if;
  if p_code is null or pr__sha(btrim(p_code)) <> ch then
    insert into pr_doctor_attempts default values;
    return jsonb_build_object('error', 'Неверный код доступа');
  end if;
  tok := encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text || clock_timestamp()::text, 'UTF8')), 'hex');
  insert into pr_doctor_tokens (token_hash) values (pr__sha(tok));
  return jsonb_build_object('token', tok);
end $$;

create or replace function pr_doctor_check(p_token text) returns boolean
language sql security definer set search_path = public, pg_temp as $$ select pr__doctor_ok(p_token) $$;

create or replace function pr_doctor_logout(p_token text) returns boolean
language sql security definer set search_path = public, pg_temp as $$
  delete from pr_doctor_tokens where token_hash = pr__sha(coalesce(p_token, '')) returning true $$;

create or replace function pr_doctor_list(p_token text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not pr__doctor_ok(p_token) then raise exception using message = 'Доступ запрещён', errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'created_at', created_at, 'version', version, 'answers', answers)
                                    order by id desc) from pr_submissions), '[]'::jsonb);
end $$;

create or replace function pr_doctor_delete(p_token text, p_id bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not pr__doctor_ok(p_token) then raise exception using message = 'Доступ запрещён', errcode = '42501'; end if;
  delete from pr_submissions where id = p_id;
  return found;
end $$;

create or replace function pr_doctor_codes(p_token text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not pr__doctor_ok(p_token) then raise exception using message = 'Доступ запрещён', errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('code', code, 'token', token, 'note', note, 'created_at', created_at,
                                    'used_at', used_at, 'submission_id', submission_id, 'draft_at', draft_at, 'short_url', short_url) order by created_at desc) from pr_codes), '[]'::jsonb);
end $$;

create or replace function pr_doctor_new_code(p_token text, p_note text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c text; t text; n int := 0; digits int := 4; h text; i int;
  abc text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
begin
  if not pr__doctor_ok(p_token) then raise exception using message = 'Доступ запрещён', errcode = '42501'; end if;
  if length(coalesce(p_note, '')) > 100 then perform pr__err('Пометка — не длиннее 100 символов'); end if;
  if (select count(*) from pr_codes where length(code) = 4) > 7000 then digits := 6; end if;
  loop
    c := lpad((floor(random() * (10 ^ digits - 10 ^ (digits - 1))) + 10 ^ (digits - 1))::bigint::text, digits, '0');
    exit when not exists (select 1 from pr_codes where code = c)
          and not exists (select 1 from pr_submissions where answers ->> (select id from pr_items where role = 'code') = c);
    n := n + 1;
    if n > 200 then perform pr__err('Не удалось подобрать свободный код'); end if;
  end loop;
  -- короткий ключ ссылки: 8 символов без похожих букв и цифр (40 бит случайности)
  loop
    h := replace(gen_random_uuid()::text, '-', '');
    h := substr(h, 1, 12) || substr(h, 19, 4);  -- только случайные биты uuid
    t := '';
    for i in 0..7 loop
      t := t || substr(abc, 1 + (('x' || substr(h, i * 2 + 1, 2))::bit(8)::int % 32), 1);
    end loop;
    exit when not exists (select 1 from pr_codes where token = t);
  end loop;
  insert into pr_codes (code, token, note) values (c, t, nullif(btrim(coalesce(p_note, '')), ''));
  return jsonb_build_object('code', c, 'token', t);
end $$;

create or replace function pr_doctor_set_short(p_token text, p_code text, p_short text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not pr__doctor_ok(p_token) then raise exception using message = 'Доступ запрещён', errcode = '42501'; end if;
  if p_short is not null and p_short !~ '^https://clck\.ru/[A-Za-z0-9_-]{3,20}$' then perform pr__err('Некорректная короткая ссылка'); end if;
  update pr_codes set short_url = p_short where code = p_code;
  return found;
end $$;

create or replace function pr_doctor_update_code(p_token text, p_code text, p_note text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not pr__doctor_ok(p_token) then raise exception using message = 'Доступ запрещён', errcode = '42501'; end if;
  if length(coalesce(p_note, '')) > 100 then perform pr__err('Пометка — не длиннее 100 символов'); end if;
  update pr_codes set note = nullif(btrim(coalesce(p_note, '')), '') where code = p_code;
  return found;
end $$;

-- Удаляет только неиспользованную ссылку (отменить выдачу); отправленные анкеты не затрагиваются.
create or replace function pr_doctor_delete_code(p_token text, p_code text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not pr__doctor_ok(p_token) then raise exception using message = 'Доступ запрещён', errcode = '42501'; end if;
  delete from pr_codes where code = p_code and used_at is null;
  return found;
end $$;

-- ------------------------------------------------------------ ИИ-коннектор (MCP)
create or replace function pr_doctor_connectors(p_token text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not pr__doctor_ok(p_token) then raise exception using message = 'Доступ запрещён', errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'created_at', created_at, 'last_used_at', last_used_at)
                                    order by id desc) from pr_connector_keys), '[]'::jsonb);
end $$;

create or replace function pr_doctor_new_connector(p_token text, p_label text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); new_id bigint;
begin
  if not pr__doctor_ok(p_token) then raise exception using message = 'Доступ запрещён', errcode = '42501'; end if;
  if (select count(*) from pr_connector_keys) >= 20 then perform pr__err('Слишком много ключей коннектора — отзовите ненужные'); end if;
  insert into pr_connector_keys (key_hash, label) values (pr__sha(k), nullif(btrim(left(coalesce(p_label, ''), 60)), '')) returning id into new_id;
  return jsonb_build_object('id', new_id, 'key', k);
end $$;

create or replace function pr_doctor_revoke_connector(p_token text, p_id bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not pr__doctor_ok(p_token) then raise exception using message = 'Доступ запрещён', errcode = '42501'; end if;
  delete from pr_connector_keys where id = p_id;
  return found;
end $$;

create or replace function pr__connector_ok(p_key text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_key is null or length(p_key) <> 64 then return false; end if;
  update pr_connector_keys set last_used_at = now() where key_hash = pr__sha(p_key);
  return found;
end $$;

-- Анкеты для коннектора (только чтение): ответы, пометка врача к коду, номер.
create or replace function pr_connector_list(p_key text, p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not pr__connector_ok(p_key) then raise exception using message = 'Доступ запрещён', errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by (x->>'id')::bigint desc) from (
    select jsonb_build_object('id', s.id, 'created_at', s.created_at, 'version', s.version, 'answers', s.answers, 'note', c.note) x
    from pr_submissions s left join pr_codes c on c.code = s.code
    order by s.id desc limit greatest(1, least(coalesce(p_limit, 50), 500))) t), '[]'::jsonb);
end $$;

create or replace function pr_connector_get(p_key text, p_id bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not pr__connector_ok(p_key) then raise exception using message = 'Доступ запрещён', errcode = '42501'; end if;
  return (select jsonb_build_object('id', s.id, 'created_at', s.created_at, 'version', s.version, 'answers', s.answers, 'note', c.note)
          from pr_submissions s left join pr_codes c on c.code = s.code where s.id = p_id);
end $$;

-- права: браузер (роль anon) может вызывать только эти функции
do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'pr\_%' loop
    execute 'revoke all on function ' || f || ' from public';
    if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on function ' || f || ' from anon'; end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on function ' || f || ' from authenticated'; end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function pr_submit(jsonb, int, text), pr_link_info(text), pr_code_check(text), pr_draft_save(text, jsonb),
      pr_doctor_codes(text), pr_doctor_set_short(text, text, text), pr_doctor_new_code(text, text), pr_doctor_update_code(text, text, text), pr_doctor_delete_code(text, text),
      pr_doctor_connectors(text), pr_doctor_new_connector(text, text), pr_doctor_revoke_connector(text, bigint),
      pr_connector_list(text, int), pr_connector_get(text, bigint),
      pr_doctor_activate(text), pr_doctor_check(text), pr_doctor_logout(text),
      pr_doctor_list(text), pr_doctor_delete(text, bigint) to anon;
  end if;
end $$;

notify pgrst, 'reload schema';
