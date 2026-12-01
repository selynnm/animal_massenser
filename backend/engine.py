import math

HOUR = 3600
TRANSFER = 900
DROP_RETENTION = 30 * 24 * HOUR
CITIES = {"seoul": ("서울", [126.978, 37.5665]), "daejeon": ("대전", [127.3845, 36.3504]),
          "busan": ("부산", [129.0756, 35.1796]), "jeju": ("제주", [126.5312, 33.4996]),
          "ansan": ("안산", [126.831, 37.3219]), "gimcheon": ("김천", [128.1136, 36.1398])}
ANIMALS = {"bird": {"name": "까치", "speed": 34, "active": 1.8, "rest": .36, "day": 8, "life": 8},
           "deer": {"name": "고라니", "speed": 7, "active": .8, "rest": .23, "day": 6, "life": 10},
           "chipmunk": {"name": "다람쥐", "speed": 8, "active": .7, "rest": .3, "day": 6, "life": 8},
           "leopardcat": {"name": "삵", "speed": 14, "active": 1.2, "rest": .4, "day": 8, "life": 10},
           "raccoon": {"name": "너구리", "speed": 11, "active": 1.0, "rest": .35, "day": 7, "life": 10},
           "otter": {"name": "수달", "speed": 9, "active": .8, "rest": .3, "day": 6, "life": 10},
           # 새 운반 동물의 수치는 시연용 게임 설정이다.
           "hare": {"name": "멧토끼", "speed": 12, "active": .8, "rest": .3, "day": 6, "life": 8},
           "blackbear": {"name": "반달가슴곰", "speed": 8, "active": 1.2, "rest": .4, "day": 7, "life": 20},
           "badger": {"name": "오소리", "speed": 6, "active": .8, "rest": .35, "day": 6, "life": 10},
           "redfox": {"name": "붉은여우", "speed": 13, "active": 1.1, "rest": .35, "day": 7, "life": 9}}
DIRECT_SPECIES = tuple(species for species in ANIMALS if species not in {"bird", "deer"})
ROUTE_IDS = ("direct", "relay", *("direct_" + species for species in DIRECT_SPECIES))
DEMO = {"seoul": {"name": "민지", "city": "seoul"}, "daejeon": {"name": "승용", "city": "daejeon"},
        "jeju": {"name": "세린", "city": "jeju"}, "ansan": {"name": "서영", "city": "ansan"},
        "gimcheon": {"name": "경목", "city": "gimcheon"}}


def distance(a, b):
    lon1, lat1 = map(math.radians, a)
    lon2, lat2 = map(math.radians, b)
    n = math.sin((lat2-lat1)/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin((lon2-lon1)/2)**2
    return 12742 * math.asin(min(1, math.sqrt(n)))


def position(points, fraction):
    lengths = [distance(a, b) for a, b in zip(points, points[1:])]
    left = sum(lengths) * max(0, min(1, fraction))
    for a, b, km in zip(points, points[1:], lengths):
        if km and left <= km:
            lon_delta = (b[0]-a[0]+180) % 360 - 180
            lon = (a[0]+lon_delta*left/km+180) % 360 - 180
            return [lon, a[1]+(b[1]-a[1])*left/km]
        left -= km
    return points[-1]


def split_path(path, fraction):
    """Split a route by travelled distance, preserving the handoff coordinate."""
    lengths = [distance(a, b) for a, b in zip(path, path[1:])]
    left = sum(lengths) * fraction
    for i, km in enumerate(lengths):
        if left <= km and km:
            handoff = position(path[i:i+2], left / km)
            return path[:i+1] + [handoff], [handoff] + path[i+1:]
        left -= km
    return path[:-1], path[-2:]


def leg(a, b, species, path=None, virtual=False, *, long_haul=None):
    animal = ANIMALS[species]
    path = path or [a, b]
    km = sum(distance(x, y) for x, y in zip(path, path[1:]))
    # Same-city correspondence still uses a short local simulation leg.
    long_haul = virtual if long_haul is None else long_haul
    left = max(.3, km) / ((650 if species == "bird" else 480) if long_haul else animal["speed"])
    today = 0
    schedule = []
    while left > 1e-8:
        flight = min(left, animal["active"], animal["day"] - today)
        schedule.append({"duration": flight*HOUR, "moving": True})
        left -= flight
        today += flight
        if left > 1e-8:
            nightly = today >= animal["day"] - 1e-8
            schedule.append({"duration": (24-animal["day"] if nightly else animal["rest"])*HOUR,
                             "moving": False})
            if nightly:
                today = 0
    return {"path": path, "species": species, "km": km, "virtual": virtual, "long_haul": long_haul, "schedule": schedule,
            "duration": sum(item["duration"] for item in schedule)}


def routes(a, b, path=None, virtual=False, *, long_haul=None, minimum_duration=0):
    path = path or [a, b]
    direct = {"id": "direct", "label": "가상 장거리 이동" if virtual else "인계가 적은 경로",
              "legs": [leg(a, b, "bird", path, virtual, long_haul=long_haul)],
              "delay": 0 if virtual else 4*HOUR if distance(a, b) > 2 else 0}
    if virtual or distance(a, b) <= 2:
        if not virtual:
            direct["label"] = "지역 내 경로"
        options = [direct]
    else:
        first, second = split_path(path, min(.10, 2/distance(a, b)))
        handoff = first[-1]
        relay = {"id": "relay", "label": "가장 빠른 경로", "delay": 0,
                 "legs": [leg(a, handoff, "deer", first), leg(handoff, b, "bird", second)]}
        options = [relay, direct]
    for species in DIRECT_SPECIES:
        options.append({"id": "direct_" + species, "label": ANIMALS[species]["name"] + " 직접 배달",
                        "legs": [leg(a, b, species, path, virtual, long_haul=long_haul)], "delay": 0})
    for option in options:
        option["transfers"] = len(option["legs"])-1
        overhead = option["delay"] + option["transfers"]*TRANSFER
        travel = sum(item["duration"] for item in option["legs"])
        if travel + overhead < minimum_duration:
            factor = (minimum_duration - overhead) / travel
            for item in option["legs"]:
                for part in item["schedule"]:
                    part["duration"] *= factor
                item["duration"] = sum(part["duration"] for part in item["schedule"])
            travel = sum(item["duration"] for item in option["legs"])
        option["duration"] = travel + overhead
    return options


def event(m, ts, label):
    current = m["legs"][m["index"]]
    location = current["path"][0]
    if m["state"] == "delivered":
        location = current["path"][-1]
    elif m["state"] == "transfer":
        location = current["path"][0]
    elif m["state"] == "car":
        location = m["car"]["path"][0]
    elif m["state"] in {"stranded", "discarded", "recruit", "failed"} and m["incident"]:
        location = m["incident"]
    m["events"].append({"time": ts, "label": label, "location": location,
                        "animal": ANIMALS[current["species"]]["name"]})


def during_activity(schedule, ts, species):
    if species in {"bird", "chipmunk"}:
        windows = [(6, 18)]
    elif species in {"leopardcat", "raccoon", "badger", "redfox"}:
        windows = [(0, 5), (19, 24)]
    else:
        windows = [(5, 9), (17, 22)]
    result = []
    clock = ts + 9*HOUR
    for part in schedule:
        remaining = part["duration"]
        while remaining > 1e-6:
            if not part["moving"]:
                result.append(dict(part))
                clock += remaining
                break
            day = math.floor(clock/(24*HOUR))*(24*HOUR)
            current_hour = (clock-day)/HOUR
            slot = next(((low, high) for low, high in windows if high > current_hour), None)
            if slot is None:
                until = day + (24+windows[0][0])*HOUR
            else:
                until = day + slot[0]*HOUR
            if clock < until:
                result.append({"duration": until-clock, "moving": False})
                clock = until
                if slot is None:
                    continue
            active = min(remaining, day+slot[1]*HOUR-clock)
            if active <= 1e-7:
                clock += .001
                continue
            result.append({"duration": active, "moving": True})
            clock += active
            remaining -= active
    return result


def start(m, ts):
    current = m["legs"][m["index"]]
    if m["speed"] == 1 and not current.get("long_haul", current.get("virtual")):
        schedule = during_activity(current["schedule"], ts, current["species"])
        current = {**current, "schedule": schedule, "duration": sum(p["duration"] for p in schedule)}
        m["legs"][m["index"]] = current
    species = ANIMALS[current["species"]]
    life_seconds = species["life"]*365*24*HOUR
    age_seconds = life_seconds - current["duration"]*.55 if m["scenario"] == "death" and not m["incident"] else 2*365*24*HOUR
    m.update(state="animal", at=ts, end=ts+current["duration"]/m["speed"], age_seconds=age_seconds)
    event(m, ts, species["name"]+" 출발")


def create(mid, sender, receiver, origin, target, body, option, scenario, speed, parent, now):
    m = dict(id=mid, sender=sender, receiver=receiver, origin=origin, target=target, state="prepare",
             body=body, legs=option["legs"], route=option["label"], scenario=scenario,
             speed=speed, parent=parent, created=now, index=0, events=[], walked=[], incident=None)
    event(m, now, "편지 발송")
    if option["delay"]:
        m.update(state="prepare", at=now, end=now+option["delay"]/speed)
        event(m, now, "조류 배정 대기")
    else:
        start(m, now)
    return m


def progress(current, elapsed):
    moved = 0
    moving_time = sum(p["duration"] for p in current["schedule"] if p["moving"])
    for part in current["schedule"]:
        used = min(max(0, elapsed), part["duration"])
        if part["moving"]:
            moved += used
        if elapsed < part["duration"]:
            return moved/moving_time, not part["moving"]
        elapsed -= part["duration"]
    return 1, False


def accident_elapsed(schedule, fraction):
    """Place the accident during movement, never during a rest period."""
    left = sum(part["duration"] for part in schedule if part["moving"]) * fraction
    elapsed = 0
    for part in schedule:
        if part["moving"]:
            if left <= part["duration"]:
                return elapsed + left
            left -= part["duration"]
        elapsed += part["duration"]
    return elapsed


def drop_letter(m, at, ratio):
    """Keep the letter at the accident point until the sender reassigns it."""
    current = m["legs"][m["index"]]
    animal = ANIMALS[current["species"]]
    accident = position(current["path"], ratio)
    travelled, remaining = split_path(current["path"], ratio)
    recovery_path = remaining + [point for next_leg in m["legs"][m["index"]+1:]
                                 for point in next_leg["path"][1:]]
    m["walked"].append({"name": animal["name"], "km": current["km"]*ratio,
                        "path": travelled})
    m.update(state="stranded", incident=accident, recovery_path=recovery_path,
             at=at, discard_at=at + DROP_RETENTION)
    event(m, at, animal["name"] + " 사고 · 편지 낙하")


def advance(m, now):
    if m["state"] == "stranded" and now >= m.get("discard_at", m["at"] + DROP_RETENTION):
        m.update(state="discarded", body="", discarded_at=m.get("discard_at", m["at"] + DROP_RETENTION))
        m.pop("recovery_path", None)
        event(m, m["discarded_at"], "보관 기한 30일 경과 · 편지 폐기")
        return True
    changed = False
    while m["state"] in {"animal", "transfer", "prepare", "car", "recruit"}:
        if m["state"] == "recruit":
            # Migrate letters created before automatic reassignment was added.
            recruit(m, m["at"])
            changed = True
            continue
        ts = m["end"]
        if m["state"] == "animal":
            current = m["legs"][m["index"]]
            animal = ANIMALS[current["species"]]
            if m["scenario"] and m["incident"] is None and m["index"] == m.get("incident_leg", 0):
                delay = (animal["life"]*365*24*HOUR-m["age_seconds"] if m["scenario"] == "death"
                         else accident_elapsed(current["schedule"], m.get("incident_fraction", .46)))
                at = m["at"]+delay/m["speed"]
                if at <= now and at < ts:
                    ratio, _ = progress(current, delay)
                    drop_letter(m, at, ratio)
                    return True
            if now < ts:
                break
            m["walked"].append({"name": animal["name"], "km": current["km"], "path": current["path"]})
            if m["index"]+1 == len(m["legs"]):
                m.update(state="delivered", arrived=ts)
                event(m, ts, "수신 지역 도착")
            else:
                m.update(state="transfer", index=m["index"]+1, at=ts, end=ts+TRANSFER/m["speed"])
                event(m, ts, "계획 인계 · "+animal["name"]+" → "+ANIMALS[m["legs"][m["index"]]["species"]]["name"])
        elif now < ts:
            break
        elif m["state"] == "car":
            event(m, ts, "차량 도착 · 편지 회수")
            recruit(m, ts)
        else:
            start(m, ts)
        changed = True
    return changed


def recruit(m, now, species=None):
    old = m["legs"][m["index"]]["species"]
    species = species or ("deer" if old == "bird" else "bird")
    if species not in ANIMALS or species == old:
        raise ValueError("기존 운반 동물과 다른 동물을 선택해야 합니다.")
    a, b = m["incident"], m["legs"][-1]["path"][-1]
    path = m.pop("recovery_path", None) or [a, b]
    current = m["legs"][m["index"]]
    legs = [leg(a, b, species, path, current.get("virtual", False), long_haul=current.get("long_haul"))]
    m.update(legs=legs, index=0)
    event(m, now, "다른 동물에게 편지 인계 · "+ANIMALS[old]["name"]+" → "+ANIMALS[legs[0]["species"]]["name"])
    start(m, now)
