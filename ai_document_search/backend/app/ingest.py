from pathlib import Path
from pypdf import PdfReader
from docx import Document as DocxDocument
from sentence_transformers import SentenceTransformer
import numpy as np
from sqlalchemy.orm import Session
from .models import Document, Chunk

DATA_DIR = Path(__file__).resolve().parent.parent / "uploads"
DATA_DIR.mkdir(parents=True, exist_ok=True)
_model = None

def get_model():
    global _model
    if _model is None:
        _model = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
    return _model

def extract_pages(path: Path):
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        reader = PdfReader(str(path))
        return [(i + 1, page.extract_text() or "") for i, page in enumerate(reader.pages)]
    if suffix == ".docx":
        doc = DocxDocument(str(path))
        return [(1, "\n".join(p.text for p in doc.paragraphs))]
    if suffix == ".txt":
        return [(1, path.read_text(encoding="utf-8", errors="ignore"))]
    raise ValueError("Only PDF, DOCX and TXT files are supported")

def split_text(text, size=900, overlap=150):
    text = " ".join(text.split())
    if not text:
        return []
    chunks, start = [], 0
    while start < len(text):
        end = min(len(text), start + size)
        chunks.append(text[start:end])
        if end == len(text):
            break
        start = end - overlap
    return chunks

def ingest_document(db: Session, doc: Document):
    pages = extract_pages(Path(doc.stored_path))
    rows = []
    for page_no, text in pages:
        for part in split_text(text):
            rows.append(Chunk(document_id=doc.id, content=part, page=page_no))
    if not rows:
        raise ValueError("No readable text found in document")
    db.add_all(rows)
    db.commit()
    doc.status = "ready"
    db.commit()
    return {"pages": len(pages), "chunks": len(rows)}

def retrieve(db: Session, question: str, top_k=5):
    chunks = db.query(Chunk).join(Document).filter(Document.status == "ready").all()
    if not chunks:
        return []
    model = get_model()
    q = model.encode([question], normalize_embeddings=True)[0]
    texts = [c.content for c in chunks]
    vectors = model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
    scores = np.dot(vectors, q)
    indices = np.argsort(scores)[::-1][:top_k]
    return [(chunks[int(i)], float(scores[int(i)])) for i in indices if scores[int(i)] >= 0.28]
