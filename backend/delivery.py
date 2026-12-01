from contextlib import closing
from functools import lru_cache
import json
import math
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/api/deliveries")
try:
    KST = ZoneInfo("Asia/Seoul")
except ZoneInfoNotFoundError:
    KST = timezone(timedelta(hours=9), "KST")
DATABASE = Path(__file__).parent / "deliveries.sqlite3"
REGIONS = {"서울": (37.5665, 126.978), "부산": (35.1796, 129.0756),
           "전주": (35.8242, 127.148), "제주": (33.4996, 126.5312)}
# 아래 속도와 활동 시간은 시연용 설정값이다.
ANIMALS = {"chipmunk": (8, "day"), "leopardcat": (14, "night"),
           "magpie": (38, "day"), "raccoon": (11, "night"),
           "waterdeer": (18, "twilight"), "otter": (9, "water")}
# 육상 경로는 내륙을 통과하는 중간점 목록으로 제한한다.
CORRIDORS = {
    "부산": [(37.32, 127.10), (36.98, 127.33), (36.36, 127.47), (35.86, 128.59), (35.36, 128.81)],
    "전주": [(37.31, 127.10), (36.86, 127.15), (36.43, 127.11), (36.08, 127.17)],
}


class Dispatch(BaseModel):
    animal: Literal["chipmunk", "leopardcat", "magpie", "raccoon", "waterdeer", "otter"]
    destination: Literal["부산", "전주", "제주"]
    mode: Literal["normal", "demo"] = "normal"
    event: Literal["none", "predation", "hunting"] = "none"


def distance(a, b):
    lat_a, lat_b = map(math.radians, (a[0], b[0]))
    q = math.sin((lat_b - lat_a) / 2) ** 2
    q += math.cos(lat_a) * math.cos(lat_b) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2
    return 12742 * math.asin(min(1, math.sqrt(q)))


def route(a, b, middle):
    points = [a, *middle, b]
    result = [a]
    for previous, corner, following in zip(points, points[1:], points[2:]):
        start = tuple(0.75 * x + 0.25 * y for x, y in zip(corner, previous))
        end = tuple(0.75 * x + 0.25 * y for x, y in zip(corner, following))
        for step in range(9):
            t = step / 8
            result.append(tuple((1 - t) ** 2 * x + 2 * t * (1 - t) * y + t ** 2 * z
                                for x, y, z in zip(start, corner, end)))
    result.append(b)
    km = [0.0]
    for start, end in zip(result, result[1:]):
        km.append(km[-1] + distance(start, end))
    return result, km


def sample(points, km, travelled):
    for i in range(1, len(km)):
        if travelled <= km[i]:
            fraction = (travelled - km[i-1]) / (km[i] - km[i-1])
            point = [a + (b - a) * fraction for a, b in zip(points[i-1], points[i])]
            return [*points[:i], point]
    return points


def speed(animal, moment):
    base, kind = ANIMALS[animal]
    hour = moment.astimezone(KST).hour
    if kind == "day":
        return base if 7 <= hour < 19 else 0
    if kind == "night":
        return base if hour >= 19 or hour < 6 else 0
    if kind == "twilight":
        return base if hour in (5, 6, 17, 18) else base * 0.2
    return 0


def advance(animal, start, kilometres, stop=None):
    now = start
    moved = 0.0
    while moved < kilometres and (stop is None or now < stop):
        boundary = now.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
        end = min(boundary, stop) if stop is not None else boundary
        rate = speed(animal, now)
        if rate:
            hours = min((end - now).total_seconds() / 3600, (kilometres - moved) / rate)
            moved += hours * rate
            if moved >= kilometres - 1e-9:
                return kilometres, now + timedelta(hours=hours)
        now = end
    return moved, now


def snapshot(row, now):
    start = datetime.fromisoformat(row["simulation_start"])
    sent = datetime.fromisoformat(row["sent_at"])
    factor = row["factor"]
    moment = start + max(now - sent, timedelta()) * factor
    rendered = []
    events = []
    position = row["segments"][0]["path"][0]
    animal = row["segments"][0]["animal"]
    for segment in row["segments"]:
        begins = datetime.fromisoformat(segment["start"])
        if moment < begins:
            break
        path, km = segment["path"], segment["km"]
        animal = segment["animal"]
        moved, _ = advance(animal, begins, km[-1], moment)
        past = sample(path, km, moved)
        position = past[-1]
        rendered.append({"past": past, "id": len(rendered)})
        if segment.get("event"):
            events.append(segment["event"])
    expected = datetime.fromisoformat(row["arrival"])
    done = moment >= expected
    return {"id": row["id"], "animal": animal, "position": position,
            "past": rendered, "planned": row["preview"], "events": events,
            "status": "도착 완료" if done else "이동 중" if speed(animal, moment) else "휴식 중",
            "arrival": (sent + (expected - start) / factor).isoformat()}


@lru_cache
def firestore_collection():
    env_file = Path(__file__).resolve().parents[1] / ".env"
    if not env_file.exists():
        return None
    enabled = {"FIREBASE_PROJECT_ID", "GOOGLE_APPLICATION_CREDENTIALS"}
    settings = {}
    for line in env_file.read_text(encoding="utf-8-sig").splitlines():
        key, separator, value = line.partition("=")
        if separator and key.strip() in enabled:
            settings[key.strip()] = value.strip().strip('"').strip("'")
    project = settings.get("FIREBASE_PROJECT_ID")
    credentials_file = settings.get("GOOGLE_APPLICATION_CREDENTIALS")
    if not project or not credentials_file:
        return None
    import firebase_admin
    from firebase_admin import credentials, firestore

    credential_path = env_file.parent / credentials_file
    app = firebase_admin.initialize_app(credentials.Certificate(str(credential_path)), {"projectId": project})
    return firestore.client(app).collection("demo_deliveries")


def persist(row):
    collection = firestore_collection()
    if collection is not None:
        # Firestore는 중첩 배열을 지원하지 않아 좌표 목록은 JSON으로 보관한다.
        collection.document(row["id"]).create({
            "sent_at": datetime.fromisoformat(row["sent_at"]),
            "arrival_simulation": datetime.fromisoformat(row["arrival"]),
            "payload": json.dumps(row),
        })
        return
    with closing(sqlite3.connect(DATABASE)) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS deliveries (id TEXT PRIMARY KEY, payload TEXT NOT NULL)")
        db.execute("INSERT INTO deliveries VALUES (?, ?)", (row["id"], json.dumps(row)))


@router.post("", status_code=201)
def dispatch(body: Dispatch):
    if body.animal == "otter":
        raise HTTPException(422, "수달이 이용할 수 있는 연속 수변 경로가 준비되지 않았습니다.")
    if body.destination == "제주" and body.animal != "magpie":
        raise HTTPException(422, "제주 배달에는 바다를 건널 수 있는 까치를 선택해 주세요.")
    if body.event != "none" and (body.mode != "demo" or body.animal == "magpie"):
        raise HTTPException(422, "강제 인계는 육상 동물의 가속 시연에서만 사용할 수 있습니다.")
    sent = datetime.now(timezone.utc)
    preview, km = route(REGIONS["서울"], REGIONS[body.destination],
                        [(36.6, 128.12)] if body.animal == "magpie" and body.destination == "부산" else [(35.7, 126.95)] if body.animal == "magpie" else CORRIDORS[body.destination])
    demo_hour = {"day": 9, "night": 20, "twilight": 5}[ANIMALS[body.animal][1]]
    start = sent if body.mode == "normal" else sent.astimezone(KST).replace(hour=demo_hour, minute=0, second=0, microsecond=0).astimezone(timezone.utc)
    factor = 1 if body.mode == "normal" else 1800
    first = {"animal": body.animal, "path": preview, "km": km, "start": start.isoformat()}
    segments = [first]
    if body.event != "none":
        split = km[-1] * 0.3
        past = sample(preview, km, split)
        first["path"] = past
        first["km"] = [*km[:len(past)-1], split]
        _, switch = advance(body.animal, start, split)
        next_animal = "leopardcat" if body.event == "predation" and body.animal == "chipmunk" else "magpie"
        if next_animal == "leopardcat":
            tail = [past[-1], *preview[len(past)-1:]]
            tail_km = [0, *(value - split for value in km[len(past)-1:])]
        else:
            tail, tail_km = route(past[-1], preview[-1], [])
        preview = [*past, *tail[1:]]
        segments.append({"animal": next_animal, "path": tail, "km": tail_km, "start": switch.isoformat(),
                         "event": {"type": body.event, "position": past[-1], "animal": next_animal, "at": switch.isoformat()}})
    last = segments[-1]
    _, arrival = advance(last["animal"], datetime.fromisoformat(last["start"]), last["km"][-1])
    row = {"id": secrets.token_urlsafe(24), "sent_at": sent.isoformat(), "simulation_start": start.isoformat(),
           "factor": factor, "segments": segments, "preview": preview, "arrival": arrival.isoformat()}
    persist(row)
    return snapshot(row, sent)


@router.get("/{delivery_id}")
def get_delivery(delivery_id: str):
    collection = firestore_collection()
    if collection is not None:
        saved = collection.document(delivery_id).get()
        if not saved.exists:
            raise HTTPException(404, "배달을 찾을 수 없습니다.")
        return snapshot(json.loads(saved.get("payload")), datetime.now(timezone.utc))
    with closing(sqlite3.connect(DATABASE)) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS deliveries (id TEXT PRIMARY KEY, payload TEXT NOT NULL)")
        saved = db.execute("SELECT payload FROM deliveries WHERE id = ?", (delivery_id,)).fetchone()
    if saved is None:
        raise HTTPException(404, "배달을 찾을 수 없습니다.")
    return snapshot(json.loads(saved[0]), datetime.now(timezone.utc))

