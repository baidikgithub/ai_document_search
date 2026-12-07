"""Central configuration.

Values come from environment variables. For local development they can also be
placed in backend/.env (copy .env.example). Real environment variables always
win over .env, so CI pipelines and containers can inject their own secrets.
"""
import logging
import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env", override=False)

_DEV_JWT_SECRET = "CHANGE_THIS_DEVELOPMENT_SECRET_BEFORE_DEPLOYMENT"
_DEV_ADMIN_PASSWORD = "Admin123!"

APP_ENV = os.getenv("APP_ENV", "development").strip().lower()
JWT_SECRET = os.getenv("JWT_SECRET") or _DEV_JWT_SECRET
JWT_EXPIRE_HOURS = int(os.getenv("JWT_EXPIRE_HOURS", "8"))
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD") or _DEV_ADMIN_PASSWORD
DATABASE_URL = os.getenv("DATABASE_URL") or f"sqlite:///{(BASE_DIR / 'app.db').as_posix()}"
CORS_ORIGINS = [o.strip() for o in
                os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
                if o.strip()]

if APP_ENV == "production":
    problems = []
    if JWT_SECRET == _DEV_JWT_SECRET or len(JWT_SECRET) < 32:
        problems.append("JWT_SECRET must be a random value of at least 32 characters")
    if ADMIN_PASSWORD == _DEV_ADMIN_PASSWORD:
        problems.append("ADMIN_PASSWORD must not be the demo password")
    if problems:
        raise RuntimeError("Unsafe production configuration: " + "; ".join(problems))
elif JWT_SECRET == _DEV_JWT_SECRET:
    logging.getLogger("uvicorn.error").warning(
        "Using the built-in development JWT_SECRET. Set JWT_SECRET in backend/.env before deploying.")
