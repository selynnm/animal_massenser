from fastapi import FastAPI
from delivery import router

app = FastAPI(title="animal messenger")
app.include_router(router)


@app.get("/api/map")
def map_data():
    return {
        "bounds": {"south": 32.9, "west": 124.55, "north": 38.65, "east": 132.05},
        "regions": [
            {"name": "대전", "lat": 36.3504, "lng": 127.3845},
            {"name": "서울", "lat": 37.5665, "lng": 126.978},
            {"name": "부산", "lat": 35.1796, "lng": 129.0756},
            {"name": "제주", "lat": 33.4996, "lng": 126.5312},
        ],
    }
