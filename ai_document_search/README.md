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

## Run frontend
In a second terminal:
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173 and sign in with the demo admin credentials.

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
