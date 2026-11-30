FROM node:22-slim AS web-build

WORKDIR /web
COPY frontend-react/package*.json ./
RUN npm ci
COPY frontend-react/ ./
RUN npm run build

FROM python:3.12-slim

# git is required to clone repositories and build diffs.
RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend ./backend
COPY --from=web-build /web/dist ./frontend
COPY run.py .
COPY alembic.ini .

# Run as an unprivileged user; /data holds the database and cloned workspaces.
RUN useradd --create-home --uid 10001 app \
 && mkdir -p /data && chown -R app:app /data /app
USER app

# The Gemini key is NOT baked into the image. Supply GEMINI_API_KEY at run time.
ENV HOST=0.0.0.0 PORT=8000 DATA_DIR=/data PYTHONUNBUFFERED=1
VOLUME ["/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request,os; urllib.request.urlopen('http://127.0.0.1:%s/api/health' % os.environ.get('PORT','8000'), timeout=3)"

CMD ["sh", "-c", "alembic upgrade head && python run.py"]
