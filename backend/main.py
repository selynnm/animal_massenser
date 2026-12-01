import asyncio
import json
import logging
import math
import os
import sqlite3
import time
from functools import lru_cache
from contextlib import asynccontextmanager, contextmanager, suppress
from pathlib import Path
from typing import Literal
from urllib.request import Request as UrlRequest, urlopen
from urllib.error import HTTPError
from urllib.parse import urlencode
from uuid import uuid4
from random import random

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from engine import ANIMALS, CITIES, DEMO, HOUR, ROUTE_IDS, TRANSFER, advance, create, distance, drop_letter, position, progress, recruit, routes, split_path, start

ROOT = Path(__file__).resolve().parent


def setting(name):
    """Read a server setting from the process or this project's local .env."""
    value = os.getenv(name)
    if value:
        return value
    env_file = ROOT.parent / ".env"
    if env_file.is_file():
        for line in env_file.read_text(encoding="utf-8-sig").splitlines():
            key, separator, raw = line.partition("=")
            if separator and key.strip() == name:
                return raw.strip().strip("'\"")
    return ""


REGIONS = json.loads((ROOT/"regions.json").read_text(encoding="utf-8"))
REGION_BY_CODE = {region["code"]: region for region in REGIONS}
COUNTRIES = json.loads((ROOT/"global_countries.json").read_text(encoding="utf-8-sig"))
GLOBAL_CITIES = {"g" + str(row[0]): {"id": "g" + str(row[0]), "name": row[1],
                 "ascii": row[2], "point": [row[3], row[4]],
                 "country": COUNTRIES.get(row[5], row[5]), "country_code": row[5],
                 "population": row[6]} for row in json.loads((ROOT/"global_cities.json").read_text(encoding="utf-8-sig"))}
MODE = setting("ANIMAL_STORAGE") or "sqlite"
API_KEY = setting("ANIMAL_FIREBASE_API_KEY")
PROJECT = setting("GOOGLE_CLOUD_PROJECT")
KAKAO_KEY = setting("KAKAO_REST_API_KEY")
if MODE not in {"sqlite", "firebase"}:
    raise RuntimeError("ANIMAL_STORAGE must be sqlite or firebase")


class SQLite:
    def __init__(self, path):
        self.path = path
        with self.connection() as db:
            db.execute("CREATE TABLE IF NOT EXISTS records (kind TEXT, id TEXT, sender TEXT, receiver TEXT, body TEXT, PRIMARY KEY(kind,id))")

    @contextmanager
    def connection(self):
        db = sqlite3.connect(self.path, timeout=10)
        try:
            with db:
                yield db
        finally:
            db.close()

    def get(self, kind, mid):
        with self.connection() as db:
            row = db.execute("SELECT body FROM records WHERE kind=? AND id=?", (kind, mid)).fetchone()
        return json.loads(row[0]) if row else None

    def put(self, kind, mid, value):
        with self.connection() as db:
            db.execute("INSERT OR REPLACE INTO records VALUES (?,?,?,?,?)",
                       (kind, mid, value.get("sender"), value.get("receiver"), json.dumps(value)))

    def inbox(self, uid):
        with self.connection() as db:
            rows = db.execute("SELECT id FROM records WHERE kind='mail' AND (sender=? OR receiver=?)", (uid, uid)).fetchall()
        return [row[0] for row in rows]

    def all_mails(self):
        with self.connection() as db:
            rows = db.execute("SELECT body FROM records WHERE kind='mail'").fetchall()
        return [json.loads(row[0]) for row in rows]

    def demo_profiles(self, cookie):
        prefix = cookie + ":custom_"
        with self.connection() as db:
            rows = db.execute("SELECT id, body FROM records WHERE kind='profile' AND substr(id,1,?)=?",
                              (len(prefix), prefix)).fetchall()
        return [{"id": mid.split(":", 1)[1], **json.loads(body)} for mid, body in rows]

    def mutate(self, mid, fn):
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT body FROM records WHERE kind='mail' AND id=?", (mid,)).fetchone()
            if not row:
                raise HTTPException(404, "편지를 찾을 수 없습니다.")
            record = json.loads(row[0])
            if fn(record):
                db.execute("UPDATE records SET body=? WHERE kind='mail' AND id=?", (json.dumps(record), mid))
            return record

    def mutate_with_mails(self, mid, fn):
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            rows = db.execute("SELECT id, body FROM records WHERE kind='mail'").fetchall()
            mails = {key: json.loads(body) for key, body in rows}
            if mid not in mails:
                raise HTTPException(404, "편지를 찾을 수 없습니다.")
            record = mails[mid]
            if fn(record, list(mails.values())):
                db.execute("UPDATE records SET body=? WHERE kind='mail' AND id=?", (json.dumps(record), mid))
            return record


class Firestore:
    def __init__(self):
        import firebase_admin
        from firebase_admin import auth, firestore
        self.app = firebase_admin.initialize_app(options={"projectId": PROJECT})
        self.db = firestore.client(self.app)
        self.sdk = firestore
        self.auth = auth

    def collection(self, kind):
        return self.db.collection("animal_messenger_"+kind)

    def get(self, kind, mid):
        data = self.collection(kind).document(mid).get().to_dict()
        return json.loads(data["payload"]) if data else None

    def put(self, kind, mid, value):
        self.collection(kind).document(mid).set(self.encode(value))

    @staticmethod
    def encode(value):
        # Firestore does not support coordinate arrays nested in path arrays.
        return {"payload": json.dumps(value, ensure_ascii=False),
                "sender": value.get("sender"), "receiver": value.get("receiver")}

    def inbox(self, uid):
        from google.cloud.firestore_v1.base_query import FieldFilter
        ids = set()
        for key in ("sender", "receiver"):
            ids.update(doc.id for doc in self.collection("mail").where(filter=FieldFilter(key, "==", uid)).stream())
        return ids

    def all_mails(self):
        return [json.loads(doc.to_dict()["payload"]) for doc in self.collection("mail").stream()]

    def mutate(self, mid, fn):
        ref = self.collection("mail").document(mid)

        @self.sdk.transactional
        def update(transaction):
            document = ref.get(transaction=transaction).to_dict()
            if document is None:
                raise HTTPException(404, "편지를 찾을 수 없습니다.")
            record = json.loads(document["payload"])
            if fn(record):
                transaction.set(ref, self.encode(record))
            return record

        return update(self.db.transaction())


if MODE == "firebase" and not (PROJECT and API_KEY):
    raise RuntimeError("Firebase mode requires GOOGLE_CLOUD_PROJECT and ANIMAL_FIREBASE_API_KEY")
store = Firestore() if MODE == "firebase" else SQLite(os.getenv("ANIMAL_SQLITE", str(ROOT/"demo.sqlite3")))


def expire_dropped():
    now = time.time()
    for mail in store.all_mails():
        if mail["state"] == "stranded" and now >= mail.get("discard_at", mail["at"] + 30*86400):
            store.mutate(mail["id"], lambda current: advance(current, now))


@asynccontextmanager
async def lifespan(_app):
    async def retention_worker():
        while True:
            try:
                await asyncio.to_thread(expire_dropped)
            except Exception:
                logging.exception("Dropped-letter retention sweep failed")
            await asyncio.sleep(60 if MODE == "sqlite" else 3600)

    task = asyncio.create_task(retention_worker())
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task


app = FastAPI(title="애니멀 메신저", lifespan=lifespan)


def identity(request: Request):
    if MODE == "firebase":
        token = request.headers.get("Authorization", "").removeprefix("Bearer ")
        try:
            return store.auth.verify_id_token(token, app=store.app)["uid"]
        except (ValueError, store.auth.InvalidIdTokenError):
            raise HTTPException(401, "Firebase 로그인이 필요합니다.") from None
    cookie = request.cookies.get("animal_demo", "")
    role = request.headers.get("X-Demo-Role", "seoul")
    valid_cookie = len(cookie) == 32 and all(c in "0123456789abcdef" for c in cookie)
    custom = (role.startswith("custom_") and len(role) == 39 and
              all(c in "0123456789abcdef" for c in role[7:]))
    if not valid_cookie or not (role in DEMO or custom and store.get("profile", f"{cookie}:{role}")):
        raise HTTPException(401, "시연 세션을 다시 시작해 주세요.")
    return f"{cookie}:{role}"


def profile(uid):
    if MODE == "firebase":
        return store.get("profile", uid)
    role = uid.split(":")[-1]
    saved = store.get("profile", uid)
    return {**saved, "name": DEMO[role]["name"]} if saved and role in DEMO else saved or DEMO.get(role)


def participant(m, uid, sender_only=False):
    if uid != m["sender"] and (sender_only or uid != m["receiver"]):
        raise HTTPException(404, "편지를 찾을 수 없습니다.")


def region_name(code):
    if code in GLOBAL_CITIES:
        city = GLOBAL_CITIES[code]
        return city["name"] + " · " + city["country"]
    return REGION_BY_CODE[code]["full"] if code in REGION_BY_CODE else CITIES.get(code, (code,))[0]


def named_profile(data):
    return {**data, "city_label": region_name(data["city"])} if data else data


def snapshot(m, now):
    current = m["legs"][m["index"]]
    state = m["state"]
    pos = current["path"][0]
    resting = False
    fraction = 0
    if state == "animal":
        fraction, resting = progress(current, (now-m["at"])*m["speed"])
        pos = position(current["path"], fraction)
    elif state in {"stranded", "discarded", "recruit", "failed"}:
        pos = m["incident"]
    elif state == "car":
        pos = position(m["car"]["path"], (now-m["at"])/(m["end"]-m["at"]))
    elif state == "delivered":
        pos = m["legs"][-1]["path"][-1]
    walked_km = sum(item["km"] for item in m.get("walked", []))
    remaining_km = sum(item["km"] for item in m["legs"][m["index"]:])
    current_km = current["km"] * fraction
    percent = 1 if state == "delivered" else ((walked_km + current_km) / max(.001, walked_km + remaining_km))
    eta = None
    if state in {"animal", "transfer", "prepare"}:
        legs = m["legs"][m["index"]+(state == "animal"):]
        eta = m["end"]+(sum(i["duration"] for i in legs)+TRANSFER*(len(m["legs"])-m["index"]-1))/m["speed"]
    public = {k: v for k, v in m.items() if k not in {"legs", "age_seconds", "recovery_path"}}
    public.update(position=pos, resting=resting, eta=eta, progress=min(1, percent),
                  legProgress=fraction,
                  origin_label=region_name(m["origin"]), target_label=region_name(m["target"]),
                  virtual=any(leg.get("virtual") for leg in m["legs"]),
                  originPosition=m["events"][0]["location"] if m.get("events") else m["legs"][0]["path"][0],
                  targetPosition=m["legs"][-1]["path"][-1],
                  animal=ANIMALS[current["species"]]["name"],
                  remaining=[leg["path"] for leg in m["legs"][m["index"]:] if state not in {"delivered", "discarded"}],
                  remainingSpecies=[ANIMALS[leg["species"]]["name"] for leg in m["legs"][m["index"]:] if state not in {"delivered", "discarded"}])
    return public


class Profile(BaseModel):
    name: str = Field(min_length=1, max_length=30, pattern=r".*\S.*")
    city: str = Field(pattern=r"^(?:[0-9]{10}|g[0-9]{1,12})$")


class Letter(BaseModel):
    recipient: str = Field(min_length=1, max_length=128, pattern=r"^[a-zA-Z0-9_-]+$")
    body: str = Field(min_length=1, max_length=1500, pattern=r"(?s).*\S.*")
    route: Literal[ROUTE_IDS]
    speed: Literal[1, 2500] = 1
    parent: str | None = Field(default=None, max_length=32, pattern=r"^[a-f0-9]{32}$")
    origin_point: tuple[float, float] | None = None
    target_point: tuple[float, float] | None = None


@app.get("/api/config")
def config(request: Request, response: Response):
    if MODE == "sqlite" and not request.cookies.get("animal_demo"):
        response.set_cookie("animal_demo", uuid4().hex, httponly=True, samesite="strict", max_age=2592000)
    return {"mode": MODE, "apiKey": API_KEY if MODE == "firebase" else "", "people": DEMO,
            "cities": CITIES, "animals": ANIMALS, "projectId": PROJECT}


@app.get("/api/regions")
def regions():
    return REGIONS


@app.get("/api/global/cities")
def search_global_cities(query: str, uid=Depends(identity)):
    term = query.strip().casefold()
    if len(term) < 2 or len(term) > 60:
        return []
    matches = [city for city in GLOBAL_CITIES.values()
               if term in city["name"].casefold() or term in city["ascii"].casefold()]
    matches.sort(key=lambda city: (-city["population"], city["name"]))
    return [{key: city[key] for key in ("id", "name", "country")} for city in matches[:30]]


@app.get("/api/integrations")
def integrations():
    return {"maps": bool(setting("MAPBOX_ACCESS_TOKEN")),
            "routes": bool(KAKAO_KEY), "route_provider": "kakao" if KAKAO_KEY else None,
            "region_count": len(REGIONS)}


@app.get("/api/me")
def me(uid=Depends(identity)):
    return {"id": uid, "profile": named_profile(profile(uid))}


@app.put("/api/me")
def update_profile(form: Profile, uid=Depends(identity)):
    if form.city not in REGION_BY_CODE and form.city not in GLOBAL_CITIES:
        raise HTTPException(422, "현재 사용 가능한 읍·면·동 또는 해외 도시를 선택해 주세요.")
    store.put("profile", uid, {"name": form.name.strip(), "city": form.city})
    return me(uid)


def receiver(uid, recipient):
    if MODE == "sqlite":
        cookie = uid.split(":")[0]
        if recipient not in DEMO and not (recipient.startswith("custom_") and
                                           store.get("profile", f"{cookie}:{recipient}")):
            raise HTTPException(404, "받는 사람을 찾을 수 없습니다.")
        recipient = cookie + ":" + recipient
    origin, target = profile(uid), profile(recipient)
    if not origin or not target or uid == recipient:
        raise HTTPException(404, "받는 사람 또는 보내는 사람의 프로필을 확인해 주세요.")
    return recipient, origin, target


@lru_cache(maxsize=256)
def driving_route(origin, target):
    """Kakao driving geometry for virtual animal movement and vehicle recovery."""
    a, b = origin, target
    if not KAKAO_KEY:
        if isinstance(a, str) or isinstance(b, str):
            raise HTTPException(503, "전국 동 단위 배송에는 KAKAO_REST_API_KEY가 필요합니다.")
        return {"path": [a, b], "duration": 0, "fixture": True}
    try:
        a, b = geocode(a), geocode(b)
        query = urlencode({"origin": f"{a[0]},{a[1]}", "destination": f"{b[0]},{b[1]}",
                           "summary": "false", "priority": "RECOMMEND"})
        request = UrlRequest("https://apis-navi.kakaomobility.com/v1/directions?" + query,
                          headers={"Authorization": "KakaoAK " + KAKAO_KEY})
        with urlopen(request, timeout=15) as response:
            result = json.load(response)["routes"][0]
        if result.get("result_code") != 0:
            code = result.get("result_code")
            messages = {1: "출발지와 도착지를 잇는 자동차 경로가 없습니다.",
                        102: "출발지 주변에서 진입 가능한 도로를 찾지 못했습니다.",
                        103: "도착지 주변에서 진입 가능한 도로를 찾지 못했습니다.",
                        104: "출발지와 도착지가 너무 가깝습니다. 다른 지점을 선택해 주세요."}
            raise HTTPException(422, messages.get(code, "이 경로를 자동차로 이동할 수 없습니다."))
        path = []
        for section in result["sections"]:
            for road in section["roads"]:
                vertices = road["vertexes"]
                path.extend([[vertices[i], vertices[i + 1]] for i in range(0, len(vertices), 2)])
        duration = float(result["summary"]["duration"])
        if len(path) < 2 or not all(len(p) == 2 for p in path):
            raise ValueError("Invalid route geometry")
        return {"path": path, "duration": duration, "fixture": False}
    except HTTPException:
        raise
    except HTTPError as exc:
        raise HTTPException(503, "경로 서비스가 응답하지 않습니다. 잠시 후 다시 시도해 주세요." if exc.code >= 500 else "경로 API 설정을 확인해 주세요.") from None
    except (OSError, KeyError, IndexError, TypeError, ValueError):
        raise HTTPException(503, "자동차 경로를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.") from None


@lru_cache(maxsize=512)
def geocode(point):
    if not isinstance(point, str):
        return point
    request = UrlRequest("https://dapi.kakao.com/v2/local/search/address.json?" +
                      urlencode({"query": point}),
                      headers={"Authorization": "KakaoAK " + KAKAO_KEY})
    try:
        with urlopen(request, timeout=10) as response:
            documents = json.load(response)["documents"]
    except (OSError, KeyError, ValueError):
        raise HTTPException(503, "주소 검색 서비스가 응답하지 않습니다.") from None
    if not documents:
        raise HTTPException(422, "선택한 동의 위치를 찾지 못했습니다.")
    return float(documents[0]["x"]), float(documents[0]["y"])


@lru_cache(maxsize=2048)
def region_at(x, y):
    request = UrlRequest("https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?" +
                         urlencode({"x": x, "y": y}),
                         headers={"Authorization": "KakaoAK " + KAKAO_KEY})
    try:
        with urlopen(request, timeout=10) as response:
            items = json.load(response)["documents"]
    except (OSError, KeyError, ValueError):
        raise HTTPException(503, "법정동 위치 확인 서비스가 응답하지 않습니다.") from None
    return next((item["code"] for item in items if item["region_type"] == "B"), None)


def check_point(point, code):
    if point is None:
        raise HTTPException(422, "같은 동 배송은 출발·도착 지점을 각각 선택해 주세요.")
    if not (124 <= point[0] <= 132 and 33 <= point[1] <= 39):
        raise HTTPException(422, "지점 좌표가 대한민국 범위를 벗어났습니다.")
    if code in REGION_BY_CODE and region_at(*point) != code:
        raise HTTPException(422, "선택한 지점이 해당 동 안에 있지 않습니다.")
    if code in CITIES and distance(point, CITIES[code][1]) > 20:
        raise HTTPException(422, "시연 지역에서 너무 먼 지점입니다.")
    return point


def global_path(origin, target):
    """Great-circle display points; international travel is explicitly simulated."""
    lon1, lat1 = map(math.radians, origin)
    lon2, lat2 = map(math.radians, target)
    a = [math.cos(lat1)*math.cos(lon1), math.cos(lat1)*math.sin(lon1), math.sin(lat1)]
    b = [math.cos(lat2)*math.cos(lon2), math.cos(lat2)*math.sin(lon2), math.sin(lat2)]
    angle = math.acos(max(-1, min(1, sum(x*y for x, y in zip(a, b)))))
    if angle < 1e-8:
        return [list(origin), [origin[0]+.01, origin[1]+.01]]
    count = max(2, min(100, math.ceil(distance(origin, target)/150)))
    result = []
    for index in range(count+1):
        t = index/count
        x, y, z = [math.sin((1-t)*angle)/math.sin(angle)*v +
                   math.sin(t*angle)/math.sin(angle)*w for v, w in zip(a, b)]
        result.append([math.degrees(math.atan2(y, x)),
                       math.degrees(math.atan2(z, math.hypot(x, y)))])
    result[0], result[-1] = list(origin), list(target)
    return result


def route_is_virtual(origin_code, target_code):
    return (origin_code in GLOBAL_CITIES or target_code in GLOBAL_CITIES or
            (origin_code == "jeju") != (target_code == "jeju"))


@app.get("/api/places")
def places(code: str, query: str, uid=Depends(identity)):
    if code not in REGION_BY_CODE and code not in CITIES:
        raise HTTPException(422, "지역을 확인해 주세요.")
    query = query.strip()
    if not 2 <= len(query) <= 50:
        raise HTTPException(422, "장소 이름을 2자 이상 입력해 주세요.")
    request = UrlRequest("https://dapi.kakao.com/v2/local/search/keyword.json?" +
                         urlencode({"query": region_name(code) + " " + query, "size": 10}),
                         headers={"Authorization": "KakaoAK " + KAKAO_KEY})
    try:
        with urlopen(request, timeout=10) as response:
            documents = json.load(response)["documents"]
    except (OSError, KeyError, ValueError):
        raise HTTPException(503, "장소 검색 서비스가 응답하지 않습니다.") from None
    return [{"name": item["place_name"], "address": item["address_name"],
             "point": [float(item["x"]), float(item["y"])]} for item in documents]


@lru_cache(maxsize=256)
def delivery_path(origin_code, target_code, origin_point=None, target_point=None):
    if route_is_virtual(origin_code, target_code):
        def point(code):
            if code in GLOBAL_CITIES:
                return GLOBAL_CITIES[code]["point"]
            return CITIES[code][1] if code in CITIES else geocode(region_name(code))
        return global_path(point(origin_code), point(target_code))
    same = origin_code == target_code
    if same:
        origin = check_point(origin_point, origin_code)
        target = check_point(target_point, target_code)
        if distance(origin, target) < .05:
            raise HTTPException(422, "출발지와 도착지가 너무 가깝습니다. 다른 지점을 선택해 주세요.")
    else:
        origin = tuple(CITIES[origin_code][1]) if origin_code in CITIES else region_name(origin_code)
        target = tuple(CITIES[target_code][1]) if target_code in CITIES else region_name(target_code)
    path = driving_route(origin, target)["path"]
    if not same and target_code in REGION_BY_CODE:
        if region_at(*path[-1]) != target_code:
            raise HTTPException(422, "경로의 도착점이 수신 동 안에 있지 않습니다.")
        low, high = 0.0, 1.0
        for _ in range(14):
            middle = (low + high) / 2
            point = position(path, middle)
            if region_at(round(point[0], 6), round(point[1], 6)) == target_code:
                high = middle
            else:
                low = middle
        path = split_path(path, high)[0]
    return path


def parse_point(value):
    if value is None:
        return None
    try:
        x, y = (float(part) for part in value.split(","))
        return x, y
    except (ValueError, TypeError):
        raise HTTPException(422, "지점 좌표를 확인해 주세요.") from None


def delivery_options(origin_code, target_code, path):
    virtual = route_is_virtual(origin_code, target_code)
    overseas = origin_code in GLOBAL_CITIES or target_code in GLOBAL_CITIES
    # 서울에서 안산으로 보내는 기본 시연은 짧은 거리에도 이동을 충분히 보여준다.
    minimum_duration = 8 * HOUR if MODE == "sqlite" and (origin_code, target_code) == ("seoul", "ansan") else 0
    return routes(path[0], path[-1], path, virtual, long_haul=overseas, minimum_duration=minimum_duration)


@app.get("/api/routes/{recipient}")
def route_options(recipient: str, origin_point: str | None = None,
                  target_point: str | None = None, uid=Depends(identity)):
    if not recipient or len(recipient) > 128 or not all(c.isascii() and (c.isalnum() or c in "_-") for c in recipient):
        raise HTTPException(404, "받는 사람을 찾을 수 없습니다.")
    _, origin, target = receiver(uid, recipient)
    path = delivery_path(origin["city"], target["city"],
                         parse_point(origin_point), parse_point(target_point))
    options = delivery_options(origin["city"], target["city"], path)
    return {"recipient": named_profile(target), "routes": [dict({k: v for k, v in option.items() if k != "legs"},
                          animal=ANIMALS[option["legs"][0]["species"]]["name"]) for option in options]}


@app.post("/api/letters", status_code=201)
def send(form: Letter, uid=Depends(identity)):
    recipient, origin, target = receiver(uid, form.recipient)
    path = delivery_path(origin["city"], target["city"], form.origin_point, form.target_point)
    options = delivery_options(origin["city"], target["city"], path)
    option = next((o for o in options if o["id"] == form.route), None)
    if option is None:
        raise HTTPException(422, "선택한 배송 경로를 사용할 수 없습니다.")
    if form.parent:
        parent = store.get("mail", form.parent)
        if not parent or parent["sender"] != recipient or parent["receiver"] != uid or parent["state"] != "delivered":
            raise HTTPException(404, "답장할 편지를 찾을 수 없습니다.")
    now = time.time()
    speed = form.speed if MODE == "sqlite" else 1
    scenario = "drop" if speed == 1 and random() < .15 else ""
    mail = create(uuid4().hex, uid, recipient, origin["city"], target["city"], form.body.strip(),
                  option, scenario, speed, form.parent, now)
    if scenario:
        moving = [sum(part["duration"] for part in leg["schedule"] if part["moving"])
                  for leg in mail["legs"]]
        point = random() * sum(moving)
        for index, duration in enumerate(moving):
            if point <= duration or index == len(moving) - 1:
                mail.update(incident_leg=index,
                            incident_fraction=min(.99, max(.01, point / duration)))
                break
            point -= duration
    mail.update(sender_name=origin["name"], receiver_name=target["name"])
    store.put("mail", mail["id"], mail)
    return snapshot(mail, now)


@app.get("/api/letters")
def letters(uid=Depends(identity)):
    now = time.time()
    visible = []
    for mid in store.inbox(uid):
        mail = store.get("mail", mid)
        if mail["state"] in {"animal", "transfer", "prepare", "car", "recruit", "stranded"}:
            # Read-only polls avoid writes when no transition is due.
            if advance(mail, now):
                mail = store.mutate(mid, lambda current: advance(current, now))
        if mail["sender"] == uid or mail["receiver"] == uid and mail["state"] == "delivered":
            visible.append(snapshot(mail, now))
    return sorted(visible, key=lambda m: m["created"], reverse=True)


class Reassignment(BaseModel):
    species: str


def animal_availability(now, mails=None):
    """One virtual courier per listed species in the current prototype."""
    busy_until = {species: None for species in ANIMALS}
    for mail in mails if mails is not None else store.all_mails():
        advance(mail, now)
        if mail["state"] not in {"animal", "prepare", "transfer"}:
            continue
        current = mail["legs"][mail["index"]]
        species = current["species"]
        free_at = mail["end"]
        if mail["state"] != "animal":
            free_at += current["duration"] / mail["speed"]
        busy_until[species] = max(busy_until[species] or 0, free_at)
    return [{"id": species, "name": data["name"], "available_at": busy_until[species]}
            for species, data in ANIMALS.items()]


@app.get("/api/animals/availability")
def available_animals(uid=Depends(identity)):
    return animal_availability(time.time())


@app.post("/api/letters/{mid}/reassign")
def reassign(mid: str, form: Reassignment, uid=Depends(identity)):
    if len(mid) != 32 or not all(c in "0123456789abcdef" for c in mid):
        raise HTTPException(404, "편지를 찾을 수 없습니다.")
    mail = store.get("mail", mid)
    if not mail:
        raise HTTPException(404, "편지를 찾을 수 없습니다.")
    participant(mail, uid, sender_only=True)
    advance(mail, time.time())
    if mail["state"] != "stranded":
        raise HTTPException(409, "다시 맡길 편지가 아닙니다.")
    old_species = mail["legs"][mail["index"]]["species"]
    if form.species not in ANIMALS or form.species == old_species:
        raise HTTPException(422, "기존 운반 동물과 다른 동물을 선택해 주세요.")
    now = time.time()

    def update(current, all_mails=None):
        advance(current, now)
        if current["state"] != "stranded":
            raise HTTPException(409, "이미 배송 상태가 변경됐습니다.")
        if form.species == current["legs"][current["index"]]["species"]:
            raise HTTPException(422, "기존 운반 동물과 다른 동물을 선택해 주세요.")
        selected = next(a for a in animal_availability(now, all_mails) if a["id"] == form.species)
        if selected["available_at"] and selected["available_at"] > now:
            raise HTTPException(409, "선택한 동물은 다른 편지를 나르고 있습니다. 이용 가능 시각을 확인해 주세요.")
        recruit(current, now, form.species)
        return True

    updated = (store.mutate_with_mails(mid, update) if MODE == "sqlite"
               else store.mutate(mid, update))
    return snapshot(updated, now)


@app.post("/api/letters/{mid}/demo-accident")
def demo_accident(mid: str, uid=Depends(identity)):
    if MODE != "sqlite":
        raise HTTPException(403, "사고 시연은 로컬 시연에서만 사용할 수 있습니다.")
    if len(mid) != 32 or not all(c in "0123456789abcdef" for c in mid):
        raise HTTPException(404, "편지를 찾을 수 없습니다.")
    mail = store.get("mail", mid)
    if not mail:
        raise HTTPException(404, "편지를 찾을 수 없습니다.")
    participant(mail, uid, sender_only=True)
    now = time.time()

    def update(current):
        advance(current, now)
        if current["state"] not in {"animal", "prepare", "transfer"} or current["incident"] is not None:
            raise HTTPException(409, "배송 중인 편지에만 사고를 시연할 수 있습니다.")
        if current["state"] != "animal":
            start(current, now)
        leg = current["legs"][current["index"]]
        ratio, _ = progress(leg, (now-current["at"])*current["speed"])
        drop_letter(current, now, min(.999, max(.001, ratio)))
        return True

    return snapshot(store.mutate(mid, update), now)


@app.get("/api/demo/people")
def demo_people(uid=Depends(identity)):
    if MODE != "sqlite":
        raise HTTPException(404, "로컬 시연에서만 사용할 수 있습니다.")
    cookie = uid.split(":")[0]
    fixed = [{"id": role, **named_profile(profile(cookie + ":" + role))} for role in DEMO]
    return fixed + [{**item, "city_label": region_name(item["city"])} for item in store.demo_profiles(cookie)]


@app.post("/api/demo/recipients", status_code=201)
def create_demo_recipient(form: Profile, uid=Depends(identity)):
    if MODE != "sqlite":
        raise HTTPException(404, "로컬 시연에서만 사용할 수 있습니다.")
    if form.city not in REGION_BY_CODE and form.city not in GLOBAL_CITIES:
        raise HTTPException(422, "받는 사람의 읍·면·동 또는 해외 도시를 선택해 주세요.")
    cookie = uid.split(":")[0]
    if len(store.demo_profiles(cookie)) >= 100:
        raise HTTPException(409, "시연 수신자는 100명까지 추가할 수 있습니다.")
    role = "custom_" + uuid4().hex
    data = {"name": form.name.strip(), "city": form.city}
    store.put("profile", cookie + ":" + role, data)
    return {"id": role, **named_profile(data)}


@app.get("/api/friends")
def friends(uid=Depends(identity)):
    if MODE == "sqlite":
        cookie = uid.split(":")[0]
        current = uid.split(":")[-1]
        fixed = [{"id": role, **named_profile(profile(cookie + ":" + role))}
                 for role in DEMO if role != current]
        return fixed + [{**item, "city_label": region_name(item["city"])} for item in store.demo_profiles(cookie)
                        if item["id"] != current]
    ids = (store.get("friends", uid) or {}).get("ids", [])
    return [{"id": fid, **named_profile(data)} for fid in ids if (data := profile(fid))]


class Friend(BaseModel):
    code: str = Field(min_length=1, max_length=128, pattern=r"^[a-zA-Z0-9_-]+$")


@app.post("/api/friends")
def add_friend(form: Friend, uid=Depends(identity)):
    fid, _, target = receiver(uid, form.code)
    if MODE == "firebase":
        doc = store.collection("friends").document(uid)

        @store.sdk.transactional
        def update(transaction):
            data = doc.get(transaction=transaction).to_dict()
            ids = json.loads(data["payload"])["ids"] if data else []
            if fid not in ids:
                if len(ids) >= 200:
                    raise HTTPException(409, "친구 목록은 200명까지 저장할 수 있습니다.")
                transaction.set(doc, store.encode({"ids": [*ids, fid]}))

        update(store.db.transaction())
    return {"id": fid if MODE == "firebase" else form.code, **target}


DEMO_BUILD = ROOT.parent / "dist"
if (DEMO_BUILD / "mapbox-test" / "index.html").is_file():
    @app.get("/", include_in_schema=False)
    def demo_home():
        return RedirectResponse("/mapbox-test/")

    app.mount("/", StaticFiles(directory=DEMO_BUILD, html=True), name="demo")
