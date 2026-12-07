# DocuMind AI — AI-assisted document search and reporting

A runnable full-stack assessment project: React UI + FastAPI + SQLite + semantic retrieval using Sentence Transformers.

## Features
- Upload PDF, DOCX and TXT files (15 MB limit), with processing status.
- Semantic search using `all-MiniLM-L6-v2` embeddings and cosine similarity.
- Evidence-grounded answers with document filename, page and relevance references.
- JWT login, user/admin roles, admin-only document listing and deletion.
- No-evidence response rather than inventing an answer.
- Basic unsafe-input checks, upload validation and automated tests.

## Requirements
- Python 3.10+
- Node.js 18+
- Internet access on first backend start to download the sentence-transformer model.

## Run backend
Open a terminal:
Windows (PowerShell):
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```
macOS/Linux:
```bash
cd backend
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```
Use `python -m uvicorn` and `python -m pytest` rather than the `uvicorn.exe` / `pytest.exe` launchers, which Windows Application Control can block.
Backend: http://localhost:8000  
Swagger API docs: http://localhost:8000/docs

The first startup creates the SQLite database and a demo admin account:
- Username: `admin`
- Password: `Admin123!`

For a different admin password, set `ADMIN_PASSWORD` before starting the backend. Set a strong `JWT_SECRET` before deployment.

## Configuration and secrets
All settings come from environment variables, defined in [backend/app/config.py](backend/app/config.py). For local development, put them in `backend/.env`:
```powershell
cd backend
copy .env.example .env      # macOS/Linux: cp .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(48))"   # paste the output as JWT_SECRET
```

| Variable | Default | Purpose |
|---|---|---|
| `APP_ENV` | `development` | Set to `production` to refuse startup with demo secrets |
| `JWT_SECRET` | demo value (warning logged) | Signs login tokens; changing it signs everyone out |
| `JWT_EXPIRE_HOURS` | `8` | Login token lifetime |
| `ADMIN_PASSWORD` | `Admin123!` | Admin password, applied only when the admin account is first created |
| `DATABASE_URL` | `backend/app.db` (SQLite) | Database connection string |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed browser origins |

Real environment variables take priority over `.env`, so CI pipelines and containers can inject their own values.

**Rules for secrets**
- `.env` is listed in `.gitignore`. Never commit it; commit only `.env.example` with placeholders.
- In GitHub Actions, store secrets under **Settings → Secrets and variables → Actions** and pass them as environment variables:
  ```yaml
  env:
    JWT_SECRET: ${{ secrets.JWT_SECRET }}
    ADMIN_PASSWORD: ${{ secrets.ADMIN_PASSWORD }}
  ```
- If a secret is ever committed, change it immediately. Deleting the commit does not remove it from git history.

## Run frontend
In a second terminal:
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173 and sign in with the demo admin credentials.

## Run with Docker
From the project root, build both service images:
```bash
docker build -t documind-backend ./backend
docker build -t documind-frontend ./frontend
docker network create documind
docker volume create documind-data
docker volume create documind-uploads
```

Set strong production credentials, then start the backend and frontend on the same network:
```bash
docker run -d --name backend --network documind -p 8000:8000 \
  -e JWT_SECRET="<random value of at least 32 characters>" \
  -e ADMIN_PASSWORD="<strong admin password>" \
  -v documind-data:/data -v documind-uploads:/app/uploads \
  documind-backend
docker run -d --name frontend --network documind -p 4173:4173 documind-frontend
```
Open http://localhost:4173. The frontend proxies `/api` requests to the `backend` container. The named volumes retain the database and uploaded files when containers are replaced. Set `CORS_ORIGINS` if browser clients will call the API directly rather than through the frontend proxy.

## Tests
From the `backend` directory with its virtual environment active:
```bash
python -m pytest -q
```
Tests use a separate `tests/test.db`, so they never touch your `app.db`.

## API overview
- `POST /api/register` — create a normal user account (password minimum 10 characters).
- `POST /api/login` — obtain JWT token.
- `GET /api/me` — current user profile.
- `POST /api/documents` — upload and ingest (authenticated).
- `POST /api/search` — semantic question search (authenticated).
- `GET /api/documents` — list documents (admin only).
- `DELETE /api/documents/{id}` — delete document and indexed chunks (admin only).

## Architecture
1. FastAPI validates and stores the uploaded file.
2. The ingestion module extracts page text from PDF/DOCX/TXT and splits it into overlapping chunks.
3. Sentence Transformers creates normalized embeddings.
4. At query time, the question is embedded and cosine similarity ranks document chunks.
5. The API returns the strongest excerpts and source references. If no chunk crosses the relevance threshold, it returns `no_evidence`.

## Important notes
This is an assessment-ready local prototype, not a production security certification. Before handling real confidential documents, add HTTPS, malware scanning, encryption at rest, audit logs, rate limiting, robust prompt-injection defenses, per-document authorization, background ingestion jobs, and a managed vector database. The current answerer deliberately returns retrieved evidence excerpts instead of calling an external LLM, keeping answers traceable and avoiding unsupported generated claims. The default admin password and JWT secret are for local demo only.
