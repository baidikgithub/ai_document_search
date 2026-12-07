import os, re, shutil
from pathlib import Path
from fastapi import FastAPI, Depends, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from .config import ADMIN_PASSWORD, CORS_ORIGINS
from .database import Base, engine, get_db, SessionLocal
from .models import User, Document
from .security import hash_password, verify_password, create_token, current_user, admin_user
from .ingest import DATA_DIR, ingest_document, retrieve

Base.metadata.create_all(bind=engine)
app = FastAPI(title="AI Document Search API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])

def seed_admin():
    # ADMIN_PASSWORD is only used the first time, when the admin account doesn't exist yet.
    db = SessionLocal()
    try:
        if not db.query(User).filter_by(username="admin").first():
            db.add(User(username="admin", password_hash=hash_password(ADMIN_PASSWORD),
                        role="admin"))
            db.commit()
    finally:
        db.close()
seed_admin()

class Question(BaseModel):
    question: str = Field(min_length=3, max_length=1000)

@app.get("/api/health")
def health():
    return {"status": "ok"}

@app.post("/api/login")
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(User).filter_by(username=form.username).first()
    if not user or not verify_password(form.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Incorrect username or password")
    return {"access_token": create_token(user), "token_type": "bearer",
            "username": user.username, "role": user.role}

class Credentials(BaseModel):
    username: str = ""
    password: str = ""

@app.post("/api/register")
def register(payload: Credentials, db: Session = Depends(get_db)):
    username, password = payload.username.strip(), payload.password
    if not re.fullmatch(r"[A-Za-z0-9_.-]{3,40}", username) or len(password) < 10:
        raise HTTPException(status_code=400, detail="Use a 3-40 character username and password of at least 10 characters")
    if len(password.encode("utf-8")) > 72:
        raise HTTPException(status_code=400, detail="Password must be at most 72 characters")
    # Case-insensitive check so "Admin" can't be registered alongside "admin".
    if db.query(User).filter(func.lower(User.username) == username.lower()).first():
        raise HTTPException(status_code=409, detail="Username already exists")
    user = User(username=username, password_hash=hash_password(password), role="user")
    db.add(user); db.commit()
    return {"message": "Account created. Sign in to continue."}

@app.get("/api/me")
def me(user=Depends(current_user)):
    return {"username": user.username, "role": user.role}

@app.post("/api/documents")
async def upload_document(file: UploadFile = File(...), user=Depends(current_user), db: Session = Depends(get_db)):
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in {".pdf", ".docx", ".txt"}:
        raise HTTPException(status_code=400, detail="Allowed formats: PDF, DOCX, TXT")
    if not file.filename or len(file.filename) > 255:
        raise HTTPException(status_code=400, detail="Invalid filename")
    content = await file.read()
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Maximum file size is 15 MB")
    safe_name = f"{os.urandom(12).hex()}{suffix}"
    path = DATA_DIR / safe_name
    path.write_bytes(content)
    doc = Document(filename=Path(file.filename).name, stored_path=str(path),
                   uploaded_by=user.id, status="processing")
    db.add(doc); db.commit(); db.refresh(doc)
    try:
        stats = ingest_document(db, doc)
    except Exception as exc:
        doc.status = "failed"; db.commit()
        path.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail=f"Document ingestion failed: {str(exc)[:160]}")
    return {"id": doc.id, "filename": doc.filename, "status": doc.status, "size": len(content), **stats}

@app.get("/api/documents")
def list_documents(user=Depends(admin_user), db: Session = Depends(get_db)):
    docs = db.query(Document).order_by(Document.created_at.desc()).all()
    return [{"id": d.id, "filename": d.filename, "status": d.status,
             "created_at": d.created_at.isoformat()} for d in docs]

@app.get("/api/my-documents")
def my_documents(user=Depends(current_user), db: Session = Depends(get_db)):
    """Documents uploaded by the signed-in user (any role). Deletion stays admin-only."""
    docs = (db.query(Document).filter(Document.uploaded_by == user.id, Document.status == "ready")
            .order_by(Document.created_at.desc()).all())
    return [{"id": d.id, "filename": d.filename, "status": d.status,
             "created_at": d.created_at.isoformat()} for d in docs]

@app.delete("/api/documents/{document_id}")
def delete_document(document_id: int, user=Depends(admin_user), db: Session = Depends(get_db)):
    doc = db.get(Document, document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    Path(doc.stored_path).unlink(missing_ok=True)
    db.delete(doc); db.commit()
    return {"message": "Document deleted"}

@app.post("/api/search")
def search(payload: Question, user=Depends(current_user), db: Session = Depends(get_db)):
    q = payload.question.strip()
    if len(q) < 3 or re.search(r"<script|javascript:|ignore (all )?previous instructions", q, re.I):
        raise HTTPException(status_code=400, detail="Unsafe or invalid query")
    hits = retrieve(db, q)
    if not hits:
        return {"answer": "I couldn't find sufficient evidence in the uploaded documents to answer that question.",
                "sources": [], "status": "no_evidence"}
    # Evidence-only response: avoid inventing facts and preserve traceable citations.
    excerpts = []
    sources = []
    seen = set()
    for chunk, score in hits:
        doc = db.get(Document, chunk.document_id)
        excerpts.append(chunk.content)
        key = (doc.id, chunk.page)
        if key not in seen:
            sources.append({"document_id": doc.id, "filename": doc.filename,
                            "page": chunk.page, "relevance": round(score, 3)})
            seen.add(key)
    answer = "Relevant information found in the documents:\n\n" + "\n\n".join(
        f"- {text[:650]}" for text in excerpts[:3])
    return {"answer": answer, "sources": sources, "status": "answered"}
