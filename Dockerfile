FROM node:22-bookworm-slim AS frontend-build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN npm --prefix frontend ci
COPY mapbox-test ./mapbox-test
COPY low-poly/assets ./low-poly/assets
COPY images ./images
ARG MAPBOX_ACCESS_TOKEN
RUN case "$MAPBOX_ACCESS_TOKEN" in pk.*) ;; *) echo "MAPBOX_ACCESS_TOKEN must be a public Mapbox token" >&2; exit 1 ;; esac     && node frontend/node_modules/vite/bin/vite.js build --config mapbox-test/vite.config.mjs

FROM python:3.13-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/*.py backend/*.json ./backend/
COPY --from=frontend-build /app/dist ./dist
CMD ["sh", "-c", "exec uvicorn main:app --app-dir backend --host 0.0.0.0 --port ${PORT:-10000}"]
