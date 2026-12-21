"""Собирает supabase/priem.sql — базу «Первичного приёма» для отдельного проекта Supabase.

    python -m backend.build_priem_sql

Список вопросов и допустимых ответов берётся из site/form.json, поэтому сервер
принимает только вопросы и варианты, которые есть в анкете.
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FORM = ROOT / "site" / "form.json"
OUT = ROOT / "supabase" / "priem.sql"


def q(s) -> str:
    return "null" if s is None else "'" + str(s).replace("'", "''") + "'"


def lists_sql(form: dict) -> str:
    items, opts = [], []
    for sec in form["sections"]:
        for it in sec["items"]:
            if it["type"] == "info":
                continue
            items.append(f"({q(it['id'])}, {q(it['type'])}, {q(it.get('role'))}, {'true' if it.get('other') else 'false'}, "
                         f"{it.get('min', 'null')}, {it.get('max', 'null')})")
            for o in it.get("options", []):
                opts.append(f"({q(it['id'])}, {q(o['label'])}, {q(o.get('value'))})")
    return ("insert into pr_items (id, type, role, other, minv, maxv) values\n  " + ",\n  ".join(items) + ";\n"
            "insert into pr_options (item, label, value) values\n  " + ",\n  ".join(opts) + ";\n")


TEMPLATE = r"""-- =====================================================================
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
__LISTS__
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
"""


def main() -> None:
    form = json.loads(FORM.read_text("utf-8"))
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(TEMPLATE.replace("__LISTS__", lists_sql(form)).lstrip(), "utf-8")
    print(f"Сохранено: {OUT}")


if __name__ == "__main__":
    main()
