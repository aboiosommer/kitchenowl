"""Disposable runtime smoke test; never run against a real household."""
import json
from pathlib import Path
import secrets
import time
from urllib.request import Request, urlopen
from urllib.error import HTTPError

BASE = "http://127.0.0.1:18080/api"

def request(path, method="GET", body=None, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = Request(BASE + path, data=None if body is None else json.dumps(body).encode(),
                  headers=headers, method=method)
    try:
        with urlopen(req, timeout=10) as res:
            return res.status, json.loads(res.read())
    except HTTPError as e:
        return e.code, None

def ok(path, method="GET", body=None, token=None):
    status, result = request(path, method, body, token)
    assert status == 200, (method, path, status)
    return result

def signup(name):
    return ok("/auth/signup", "POST", {"username": name, "name": name,
              "password": secrets.token_urlsafe(32)})

def main():
    for _ in range(90):
        try:
            if ok("/health/8M4F88S8ooi4sMbLBfkkV7ctWwgibW6V")["msg"] == "OK":
                break
        except Exception:
            time.sleep(2)
    else:
        raise AssertionError("Runtime health check timed out")
    a, b, c = [signup(name) for name in ("testalpha", "testbravo", "testcharlie")]
    ta, tb, tc = [x["access_token"] for x in (a,b,c)]
    home = ok("/household", "POST", {"name": "Synthetic test home",
              "language": "ar", "currency": "KWD", "member": [b["user"]["id"]]}, ta)
    hid = home["id"]
    sid = home["default_shopping_list"]["id"]
    hp = f"/household/{hid}"
    sp = f"/shoppinglist/{sid}"
    template = json.loads((Path(__file__).resolve().parents[2] / 'backend/templates/l10n/ar.json').read_text(encoding='utf-8'))
    expected = {name.strip() for name in template['items'].values()}
    for _ in range(45):
        items = ok(hp + "/item", token=tb)
        if expected <= {item['name'] for item in items}:
            break
        time.sleep(2)
    else:
        raise AssertionError(f"Arabic catalog import incomplete: {sorted(expected - {item['name'] for item in items})}")
    assert request(hp + "/item", token=tc)[0] in (401,403,404)
    ok(sp + "/add-item-by-name", "POST", {"name": "حليب", "description": "2 لتر"}, ta)
    def active(token):
        lists = ok(hp + "/shoppinglist", token=token)
        return next(x for x in lists if x["id"] == sid)["items"]
    item = next(x for x in active(tb) if x["name"] == "حليب")
    assert item["description"] == "2 لتر"
    assert request(sp + "/item", "DELETE", {"item_id":item["id"]}, tc)[0] in (401,403,404)
    ok(sp + "/item", "DELETE", {"item_id": item["id"]}, tb)
    assert not any(x["id"] == item["id"] for x in active(ta))
    ok(sp + "/item", "DELETE", {"item_id": item["id"]}, ta)
    print("PASS: runtime, catalog, two accounts, shared list, outsider denial, repeated removal")

if __name__ == "__main__":
    main()
