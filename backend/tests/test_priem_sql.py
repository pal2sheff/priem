"""Проверка supabase/priem.sql («Первичный приём») на локальном PostgreSQL от имени роли anon."""
import json
import os
from pathlib import Path

import pytest

psycopg = pytest.importorskip("psycopg")
from psycopg.types.json import Jsonb  # noqa: E402

DSN = os.environ.get("PR_PG_DSN")
pytestmark = pytest.mark.skipif(not DSN, reason="PR_PG_DSN не задан")
ROOT = Path(__file__).resolve().parents[2]
SQL = (ROOT / "supabase" / "priem.sql").read_text("utf-8")
FORM = json.loads((ROOT / "site" / "form.json").read_text("utf-8"))
ITEMS = {i["id"]: i for s in FORM["sections"] for i in s["items"]}
ROLE = {i["role"]: i for i in ITEMS.values() if i.get("role")}
CONSENT_YES = next(o["label"] for o in ROLE["consent"]["options"] if o.get("value") == "yes")
CONSENT_NO = next(o["label"] for o in ROLE["consent"]["options"] if o.get("value") == "no")


@pytest.fixture(scope="module")
def db():
    con = psycopg.connect(DSN, autocommit=True)
    con.execute("""do $$ begin
        if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
        if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
      end $$""")
    con.execute("grant usage on schema public to anon")
    con.execute("drop table if exists pr_options, pr_items, pr_submissions, pr_doctor_tokens, pr_doctor_attempts, pr_config cascade")
    con.execute(SQL)
    con.execute(SQL)  # повторный запуск безопасен
    con.execute("select pr_set_doctor_code('doctor-code-for-tests')")
    yield con
    con.close()


def anon(db, sql, *params):
    with db.transaction():
        db.execute("set local role anon")
        return db.execute(sql, [Jsonb(p) if isinstance(p, (dict, list)) else p for p in params]).fetchone()[0]


def answers(**extra):
    a = {ROLE["code"]["id"]: "4821", ROLE["consent"]["id"]: CONSENT_YES, ROLE["age"]["id"]: "45"}
    a.update(extra)
    return a


def submit(db, a):
    return anon(db, "select pr_submit(%s, 1)", a)


def token(db):
    r = anon(db, "select pr_doctor_activate(%s)", "doctor-code-for-tests")
    return r["token"]


def test_tables_closed(db):
    for t in ["pr_submissions", "pr_config", "pr_doctor_tokens", "pr_items"]:
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            anon(db, f"select count(*) from {t}")


def test_submit_and_doctor_reads(db):
    sex = ROLE["sex"]
    r = submit(db, answers(**{sex["id"]: sex["options"][1]["label"]}))
    assert r["id"] > 0
    t = token(db)
    lst = anon(db, "select pr_doctor_list(%s)", t)
    assert any(x["id"] == r["id"] and x["answers"][ROLE["code"]["id"]] == "4821" for x in lst)
    assert anon(db, "select pr_doctor_delete(%s, %s)", t, r["id"]) is True
    assert not any(x["id"] == r["id"] for x in anon(db, "select pr_doctor_list(%s)", t))


def test_patient_cannot_read(db):
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        anon(db, "select pr_doctor_list(%s)", "bad-token")
    r = anon(db, "select pr_doctor_activate(%s)", "wrong")
    assert "error" in r and "token" not in r


@pytest.mark.parametrize("bad, msg", [
    ({ROLE["consent"]["id"]: CONSENT_NO}, "согласия"),
    ({ROLE["code"]["id"]: "12"}, "код"),
    ({"q_unknown": "x"}, "Неизвестный вопрос"),
    ({ROLE["sex"]["id"]: "Инопланетянин"}, "Вариант ответа"),
    ({ROLE["code"]["id"] + "__other": "x"}, "Другое"),
    ({ROLE["age"]["id"]: "x" * 2001}, "длинный"),
])
def test_validation(db, bad, msg):
    with pytest.raises(psycopg.errors.RaiseException) as e:
        submit(db, answers(**bad))
    assert msg.lower() in str(e.value).lower()


def test_scale_and_multi_checked(db):
    scale = next(i for i in ITEMS.values() if i["type"] == "scale")
    multi = next(i for i in ITEMS.values() if i["type"] == "multi")
    assert submit(db, answers(**{scale["id"]: 7, multi["id"]: [multi["options"][0]["label"]]}))["id"] > 0
    with pytest.raises(psycopg.errors.RaiseException):
        submit(db, answers(**{scale["id"]: 11}))
    with pytest.raises(psycopg.errors.RaiseException):
        submit(db, answers(**{multi["id"]: ["нет такого"]}))
