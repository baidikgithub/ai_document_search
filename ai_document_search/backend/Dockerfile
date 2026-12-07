# syntax=docker/dockerfile:1

# ---------- Stage 1: install Python dependencies ----------
FROM python:3.13-slim AS builder

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

# CPU-only PyTorch first: the default PyPI build bundles CUDA and makes the image ~5 GB larger.
RUN pip install torch==2.15.0 --index-url https://download.pytorch.org/whl/cpu

COPY requirements.txt .
RUN pip install -r requirements.txt


# ---------- Stage 2: runtime image ----------
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:$PATH" \
    HF_HOME=/home/app/.cache/huggingface \
    # Secure by default: the app refuses to start with demo secrets.
    # Pass JWT_SECRET and ADMIN_PASSWORD at runtime (never bake them into the image).
    APP_ENV=production \
    DATABASE_URL=sqlite:////app/data/app.db

# Run as an unprivileged user.
RUN useradd --create-home --uid 1000 app
WORKDIR /app

COPY --from=builder /opt/venv /opt/venv

# Download the embedding model at build time so containers start without internet access.
USER app
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')"

USER root
COPY --chown=app:app app ./app
# data/ holds the SQLite database, uploads/ holds uploaded files; mount volumes on both.
RUN mkdir -p /app/data /app/uploads && chown -R app:app /app/data /app/uploads
USER app

VOLUME ["/app/data", "/app/uploads"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4).status == 200 else 1)"

# One worker: SQLite and the in-memory model don't benefit from multiple processes.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips=*"]
