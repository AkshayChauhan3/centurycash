# The web app
FROM node:22-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npx vite build

# FastAPI, which also serves the web app
FROM python:3.14-slim
COPY --from=ghcr.io/astral-sh/uv:0.10 /uv /bin/uv
WORKDIR /app
ENV PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 WEB_DIST=/app/web
COPY api/pyproject.toml api/uv.lock ./
RUN uv sync --locked --no-dev --no-cache
COPY api/app ./app
COPY --from=web /web/dist ./web
RUN useradd --system hisab
USER hisab
CMD ["sh", "-c", "exec .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
