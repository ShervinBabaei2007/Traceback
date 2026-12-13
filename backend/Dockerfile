# Traceback backend — FastAPI + SQLite.
# Deliberately tiny: no AI models are bundled or downloaded. AI analysis is
# optional and talks to an OpenAI-compatible server you run yourself (see
# docker-compose.yml for how to reach one from the container).
FROM python:3.12-slim

WORKDIR /app

# Install dependencies first so this layer is cached across code changes.
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

# SQLite database lives in /app/data (mount a volume there to persist).
VOLUME ["/app/data"]

EXPOSE 8000

# Liveness check using only the standard library (slim images have no curl).
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3).status == 200 else 1)"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
