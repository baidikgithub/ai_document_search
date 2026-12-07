import os
from pathlib import Path
os.environ["ADMIN_PASSWORD"] = "TestAdmin123!"
os.environ["DATABASE_URL"] = f"sqlite:///{(Path(__file__).resolve().parent / 'test.db').as_posix()}"
from fastapi.testclient import TestClient
from app.main import app
from app.database import Base, engine, SessionLocal
from app.models import User
from app.security import hash_password

Base.metadata.drop_all(bind=engine)
Base.metadata.create_all(bind=engine)
db = SessionLocal()
db.add(User(username="admin", password_hash=hash_password("TestAdmin123!"), role="admin"))
db.commit()
db.close()
client = TestClient(app)

def token_for_admin():
    r = client.post("/api/login", data={"username": "admin", "password": "TestAdmin123!"})
    return r.json()["access_token"]

def test_health():
    assert client.get("/api/health").json()["status"] == "ok"

def test_missing_evidence_returns_no_evidence():
    token = token_for_admin()
    r = client.post("/api/search", json={"question": "What is the company travel policy?"},
                    headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200
    assert r.json()["status"] == "no_evidence"
    assert r.json()["sources"] == []

def test_unsafe_input_rejected():
    token = token_for_admin()
    r = client.post("/api/search", json={"question": "<script>alert(1)</script>"},
                    headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 400

def test_admin_only_document_management():
    client.post("/api/register", json={"username": "regular", "password": "LongPassword123"})
    login = client.post("/api/login", data={"username": "regular", "password": "LongPassword123"})
    token = login.json()["access_token"]
    r = client.get("/api/documents", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 403

def test_register_validation_and_duplicates():
    r = client.post("/api/register", json={"username": "ab", "password": "LongPassword123"})
    assert r.status_code == 400
    r = client.post("/api/register", json={"username": "shortpw", "password": "short"})
    assert r.status_code == 400
    r = client.post("/api/register", json={"username": "newuser", "password": "LongPassword123"})
    assert r.status_code == 200
    r = client.post("/api/register", json={"username": "NewUser", "password": "LongPassword123"})
    assert r.status_code == 409
    r = client.post("/api/register", json={"username": "ADMIN", "password": "LongPassword123"})
    assert r.status_code == 409
    login = client.post("/api/login", data={"username": "newuser", "password": "LongPassword123"})
    assert login.status_code == 200
    assert login.json()["role"] == "user"

def test_my_documents_lists_only_own_uploads():
    client.post("/api/register", json={"username": "owner1", "password": "LongPassword123"})
    t = client.post("/api/login", data={"username": "owner1", "password": "LongPassword123"}).json()["access_token"]
    h = {"Authorization": f"Bearer {t}"}
    assert client.get("/api/my-documents", headers=h).json() == []
    up = client.post("/api/documents", files={"file": ("notes.txt", b"Quarterly budget review notes for the finance team.", "text/plain")}, headers=h)
    assert up.status_code == 200
    mine = client.get("/api/my-documents", headers=h).json()
    assert [d["filename"] for d in mine] == ["notes.txt"]
    admin_h = {"Authorization": f"Bearer {token_for_admin()}"}
    assert client.get("/api/my-documents", headers=admin_h).json() == []
    assert client.delete(f"/api/documents/{up.json()['id']}", headers=h).status_code == 403
