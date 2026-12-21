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
    con.execute("drop table if exists pr_options, pr_items, pr_codes, pr_connector_keys, pr_submissions, pr_doctor_tokens, pr_doctor_attempts, pr_config cascade")
    con.execute(SQL)
    con.execute(SQL)  # повторный запуск безопасен
    con.execute("select pr_set_doctor_code('doctor-code-for-tests')")
    yield con
    con.close()


def anon(db, sql, *params):
    with db.transaction():
        db.execute("set local role anon")
        return db.execute(sql, [Jsonb(p) if isinstance(p, (dict, list)) else p for p in params]).fetchone()[0]


def token(db):
    r = anon(db, "select pr_doctor_activate(%s)", "doctor-code-for-tests")
    return r["token"]


def new_code(db, note=None):
    r = anon(db, "select pr_doctor_new_code(%s, %s)", token(db), note)
    return r["code"], r["token"]


def answers(code=None, **extra):
    a = {ROLE["code"]["id"]: code, ROLE["consent"]["id"]: CONSENT_YES, ROLE["age"]["id"]: "45"}
    if code is None:
        del a[ROLE["code"]["id"]]
    a.update(extra)
    return a


def submit(db, a, link=None):
    return anon(db, "select pr_submit(%s, 1, %s)", a, link)


def issued(db):
    return new_code(db)[0]


def test_tables_closed(db):
    for t in ["pr_submissions", "pr_config", "pr_doctor_tokens", "pr_items", "pr_codes", "pr_connector_keys"]:
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            anon(db, f"select count(*) from {t}")


def test_submit_and_doctor_reads(db):
    sex = ROLE["sex"]
    code = issued(db)
    r = submit(db, answers(code, **{sex["id"]: sex["options"][1]["label"]}))
    assert r["id"] > 0
    t = token(db)
    lst = anon(db, "select pr_doctor_list(%s)", t)
    assert any(x["id"] == r["id"] and x["answers"][ROLE["code"]["id"]] == code for x in lst)
    assert anon(db, "select pr_doctor_delete(%s, %s)", t, r["id"]) is True
    assert not any(x["id"] == r["id"] for x in anon(db, "select pr_doctor_list(%s)", t))


def test_patient_cannot_read(db):
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        anon(db, "select pr_doctor_list(%s)", "bad-token")
    r = anon(db, "select pr_doctor_activate(%s)", "wrong")
    assert "error" in r and "token" not in r


def test_personal_link(db):
    code, link = new_code(db, "приём 10:30")
    assert anon(db, "select pr_link_info(%s)", link) == {"code": code, "used": False, "draft": None}
    assert "error" in anon(db, "select pr_link_info(%s)", "wrong-token-123")
    # по ссылке код подставляет сервер, даже если в ответах его нет или он другой
    r = submit(db, answers(None), link)
    lst = anon(db, "select pr_doctor_list(%s)", token(db))
    assert next(x for x in lst if x["id"] == r["id"])["answers"][ROLE["code"]["id"]] == code
    codes = anon(db, "select pr_doctor_codes(%s)", token(db))
    row = next(c for c in codes if c["code"] == code)
    assert row["used_at"] and row["submission_id"] == r["id"] and row["note"] == "приём 10:30"
    assert anon(db, "select pr_link_info(%s)", link)["used"] is True
    with pytest.raises(psycopg.errors.RaiseException, match="уже отправлена"):
        submit(db, answers(None), link)
    # использованную ссылку удалить нельзя, неиспользованную — можно
    assert anon(db, "select pr_doctor_delete_code(%s, %s)", token(db), code) is False
    c2, l2 = new_code(db)
    assert anon(db, "select pr_doctor_delete_code(%s, %s)", token(db), c2) is True
    assert "error" in anon(db, "select pr_link_info(%s)", l2)


def test_server_draft(db):
    code, link = new_code(db)
    assert anon(db, "select pr_link_info(%s)", link)["draft"] is None
    d = {"answers": {ROLE["age"]["id"]: "52"}, "steps": ["s1"], "savedAt": 1}
    assert anon(db, "select pr_draft_save(%s, %s)", link, d) is True
    assert anon(db, "select pr_link_info(%s)", link)["draft"] == d
    assert anon(db, "select pr_draft_save(%s, %s)", "wrong-token-1", d) is False
    assert next(c for c in anon(db, "select pr_doctor_codes(%s)", token(db)) if c["code"] == code)["draft_at"]
    submit(db, answers(None), link)
    assert anon(db, "select pr_link_info(%s)", link)["draft"] is None  # после отправки черновик удалён
    assert anon(db, "select pr_draft_save(%s, %s)", link, d) is False
    with pytest.raises(psycopg.errors.RaiseException):
        anon(db, "select pr_draft_save(%s, %s)", new_code(db)[1], {"x": "y" * 210000})


def test_connector(db):
    code, link = new_code(db, "для коннектора")
    sid = submit(db, answers(None), link)["id"]
    k = anon(db, "select pr_doctor_new_connector(%s, %s)", token(db), "Claude")
    assert len(k["key"]) == 64
    lst = anon(db, "select pr_connector_list(%s, %s)", k["key"], 10)
    assert lst[0]["id"] == sid and lst[0]["note"] == "для коннектора"
    one = anon(db, "select pr_connector_get(%s, %s)", k["key"], sid)
    assert one["answers"][ROLE["code"]["id"]] == code
    conns = anon(db, "select pr_doctor_connectors(%s)", token(db))
    assert conns[0]["label"] == "Claude" and conns[0]["last_used_at"] and "key" not in conns[0]
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        anon(db, "select pr_connector_list(%s, 10)", "0" * 64)
    assert anon(db, "select pr_doctor_revoke_connector(%s, %s)", token(db), k["id"]) is True
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        anon(db, "select pr_connector_get(%s, %s)", k["key"], sid)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        anon(db, "select pr_doctor_new_connector(%s, null)", "bad")


def test_short_url(db):
    code, _ = new_code(db)
    t = token(db)
    assert anon(db, "select pr_doctor_set_short(%s, %s, %s)", t, code, "https://clck.ru/3XdjAb") is True
    assert next(c for c in anon(db, "select pr_doctor_codes(%s)", t) if c["code"] == code)["short_url"] == "https://clck.ru/3XdjAb"
    for bad in ["http://clck.ru/abc", "https://evil.example/abc", "https://clck.ru/", "https://clck.ru/a/b"]:
        with pytest.raises(psycopg.errors.RaiseException):
            anon(db, "select pr_doctor_set_short(%s, %s, %s)", t, code, bad)
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        anon(db, "select pr_doctor_set_short(%s, %s, %s)", "bad", code, "https://clck.ru/abc")


def test_manual_code_must_be_issued(db):
    assert "error" in anon(db, "select pr_code_check(%s)", "0001")
    with pytest.raises(psycopg.errors.RaiseException, match="не найден"):
        submit(db, answers("0001"))
    code = issued(db)
    assert anon(db, "select pr_code_check(%s)", code) == {"ok": True}
    submit(db, answers(code))
    assert "уже отправлена" in anon(db, "select pr_code_check(%s)", code)["error"]


def test_codes_doctor_only(db):
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        anon(db, "select pr_doctor_codes(%s)", "bad")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        anon(db, "select pr_doctor_new_code(%s, null)", "bad")


@pytest.mark.parametrize("bad, msg", [
    ({ROLE["consent"]["id"]: CONSENT_NO}, "согласия"),
    ({ROLE["code"]["id"]: "12"}, "код"),
    ({ROLE["code"]["id"]: "9999"}, "не найден"),
    ({"q_unknown": "x"}, "Неизвестный вопрос"),
    ({ROLE["sex"]["id"]: "Инопланетянин"}, "Вариант ответа"),
    ({ROLE["code"]["id"] + "__other": "x"}, "Другое"),
    ({ROLE["age"]["id"]: "x" * 2001}, "длинный"),
])
def test_validation(db, bad, msg):
    a = answers(issued(db))
    a.update(bad)
    with pytest.raises(psycopg.errors.RaiseException) as e:
        submit(db, a)
    assert msg.lower() in str(e.value).lower()


def test_scale_and_multi_checked(db):
    scale = next(i for i in ITEMS.values() if i["type"] == "scale")
    multi = next(i for i in ITEMS.values() if i["type"] == "multi")
    assert submit(db, answers(issued(db), **{scale["id"]: 7, multi["id"]: [multi["options"][0]["label"]]}))["id"] > 0
    with pytest.raises(psycopg.errors.RaiseException):
        submit(db, answers(issued(db), **{scale["id"]: 11}))
    with pytest.raises(psycopg.errors.RaiseException):
        submit(db, answers(issued(db), **{multi["id"]: ["нет такого"]}))
