"""
main_api.py
-----------
FastAPI backend for Lead Lens.
Endpoints:
  GET  /api/health
  POST /api/auth/login
  GET  /api/dashboard/metrics
  POST /api/pipeline/run
  GET  /api/pipeline/progress/{run_id}
  GET  /api/pipeline/results/{run_id}
  POST /api/feedback/submit                 (upsert one feedback item)
  GET  /api/feedback/run/{run_id}           (list feedback for a run)
  PUT  /api/feedback/{feedback_id}          (edit one feedback item)
  DELETE /api/feedback/{feedback_id}        (undo one feedback item)
  POST /api/results/{result_id}/exempt      (toggle trial-reachout flag)
  POST /api/feedback/submit-and-send/{run_id}
  GET  /api/history/runs
  GET  /api/files/info/{file_type}
  POST /api/files/upload
  GET  /api/export/{run_id}
"""

import json as _json
import os as _os
import os
import re as _re
import sqlite3
import bcrypt as _bcrypt
import logging
import io
from datetime import datetime, timedelta, timezone

from fastapi import FastAPI, Depends, HTTPException, status, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from jose import JWTError, jwt

logger = logging.getLogger(__name__)

# ── Config ────────────────────────────────────────────────────────────────
# Folder locations are worked out from where this file lives, so the app runs on any
# computer that uses the standard layout:  Documents\LAND AGENT  and  Documents\GitHub\lead-lens
# To use a different place for the agent, set the LAND_AGENT_PATH environment variable.
BACKEND_DIR        = os.path.dirname(os.path.abspath(__file__))
LAND_AGENT_PATH    = os.getenv("LAND_AGENT_PATH") or os.path.abspath(os.path.join(BACKEND_DIR, "..", "..", "..", "LAND AGENT"))
DATABASE_PATH      = os.path.join(BACKEND_DIR, "lead_lens.db")
DATABASE_BACKUP    = os.path.join(LAND_AGENT_PATH, "lead_lens_backup.db")

# Optional settings, read from the agent's .env file (LAND AGENT\.env) if present.
# Everything has a working default, so nothing here has to be set on a laptop.
try:
    from dotenv import load_dotenv
    load_dotenv(os.path.join(LAND_AGENT_PATH, ".env"))
except Exception:
    pass

ADMIN_EMAIL        = os.getenv("ADMIN_EMAIL")    or "admin@example.com"
ADMIN_PASSWORD     = os.getenv("ADMIN_PASSWORD") or "changeme123"
SECRET_KEY         = os.getenv("SECRET_KEY")     or "lead-lens-local-secret-key-change-before-use"
ALGORITHM          = "HS256"
TOKEN_EXPIRE_HOURS = 8
# Web addresses allowed to call this backend. On a server, set CORS_ORIGINS to the
# site's address (several can be given, separated by commas).
CORS_ORIGINS       = [o.strip() for o in (os.getenv("CORS_ORIGINS") or "http://localhost:3000").split(",") if o.strip()]

REFERENCE_FILE_MAP = {
    "excluded_companies":    "excluded_companies.xlsx",
    "service_line_keywords": "service_line_keywords.xlsx",
    "service_offerings":     "service_offerings.xlsx",
}

UPLOADS_DIR = os.path.join(BACKEND_DIR, "uploads")
os.makedirs(UPLOADS_DIR, exist_ok=True)

# ── App setup ─────────────────────────────────────────────────────────────
app = FastAPI(title="Lead Lens API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


def _hash_password(password: str) -> str:
    return _bcrypt.hashpw(password.encode(), _bcrypt.gensalt()).decode()


def _verify_password(plain: str, hashed: str) -> bool:
    return _bcrypt.checkpw(plain.encode(), hashed.encode())


def _create_token(email: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(hours=TOKEN_EXPIRE_HOURS)
    return jwt.encode({"sub": email, "exp": expire}, SECRET_KEY, algorithm=ALGORITHM)


def get_current_user(token: str = Depends(oauth2_scheme)) -> str:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            raise credentials_exception
        return email
    except JWTError:
        raise credentials_exception


def get_db_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DATABASE_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _ensure_column(conn, table: str, column: str, decl: str):
    """Add a column if it doesn't already exist (safe migration)."""
    cols = [r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()]
    if column not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {decl}")
        logger.info(f"Migration: added {table}.{column}")


def init_db():
    conn = get_db_connection()
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            user_id       INTEGER PRIMARY KEY AUTOINCREMENT,
            email         TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at    TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS runs (
            run_id          INTEGER PRIMARY KEY AUTOINCREMENT,
            run_date        TEXT DEFAULT (datetime('now')),
            total_jds       INTEGER DEFAULT 0,
            viable_count    INTEGER DEFAULT 0,
            review_count    INTEGER DEFAULT 0,
            nv_count        INTEGER DEFAULT 0,
            exclusion_count INTEGER DEFAULT 0,
            short_jd_count  INTEGER DEFAULT 0,
            emails_sent     INTEGER DEFAULT 0,
            processing_secs REAL    DEFAULT 0,
            status          TEXT    DEFAULT 'complete'
        );

        CREATE TABLE IF NOT EXISTS results (
            result_id            INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id               INTEGER REFERENCES runs(run_id),
            company_name         TEXT,
            job_title            TEXT,
            company_description  TEXT,
            job_description      TEXT,
            verdict              TEXT,
            ai_decision          TEXT,
            ai_confidence        TEXT,
            ai_reasoning         TEXT,
            ai_viability_score   TEXT,
            ai_best_service_line TEXT,
            seniority_tier       TEXT,
            top_keywords         TEXT,
            keyword_count        TEXT,
            email_draft          TEXT,
            final_verdict        TEXT,
            company_type_signal  TEXT,
            exclusion_reason     TEXT,
            fuzzy_match_score    TEXT,
            final_score          TEXT,
            exempt               INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS feedback (
            feedback_id       INTEGER PRIMARY KEY AUTOINCREMENT,
            result_id         INTEGER REFERENCES results(result_id),
            run_id            INTEGER REFERENCES runs(run_id),
            company_name      TEXT,
            original_verdict  TEXT,
            corrected_verdict TEXT,
            comment           TEXT,
            feedback_type     TEXT,
            submitted_at      TEXT DEFAULT (datetime('now')),
            processed         INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS reference_files (
            file_id     INTEGER PRIMARY KEY AUTOINCREMENT,
            file_type   TEXT,
            file_name   TEXT,
            file_path   TEXT,
            uploaded_at TEXT DEFAULT (datetime('now')),
            is_active   INTEGER DEFAULT 1
        );
    """)
    conn.commit()

    # Safe migration for existing databases (adds exempt if missing)
    _ensure_column(conn, "results", "exempt", "INTEGER DEFAULT 0")
    _ensure_column(conn, "results", "ai_viability_tier", "TEXT")
    conn.commit()

    existing = conn.execute(
        "SELECT user_id FROM users WHERE email = ?", (ADMIN_EMAIL,)
    ).fetchone()
    if not existing:
        conn.execute(
            "INSERT INTO users (email, password_hash) VALUES (?, ?)",
            (ADMIN_EMAIL, _hash_password(ADMIN_PASSWORD)),
        )
        conn.commit()

    conn.close()


init_db()


class LoginRequest(BaseModel):
    email: str
    password: str


class FeedbackRequest(BaseModel):
    result_id:         int
    run_id:            int
    company_name:      str
    original_verdict:  str
    corrected_verdict: str
    comment:           str
    feedback_type:     str


class FeedbackUpdate(BaseModel):
    corrected_verdict: str
    comment:           str
    feedback_type:     str


class ExemptRequest(BaseModel):
    exempt: bool


# ═══════════════════════════════════════════════════════════════════════════
# ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════════

@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/auth/login")
def login(body: LoginRequest):
    db = get_db_connection()
    try:
        user = db.execute(
            "SELECT * FROM users WHERE email = ?", (body.email,)
        ).fetchone()
    finally:
        db.close()

    if not user or not _verify_password(body.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    token      = _create_token(body.email)
    expires_at = (
        datetime.now(timezone.utc) + timedelta(hours=TOKEN_EXPIRE_HOURS)
    ).isoformat()

    return {"token": token, "expires_at": expires_at}


@app.get("/api/dashboard/metrics")
def get_dashboard_metrics(current_user: str = Depends(get_current_user)):
    db = get_db_connection()
    try:
        latest = db.execute(
            "SELECT * FROM runs ORDER BY run_date DESC LIMIT 1"
        ).fetchone()

        latest_run             = None
        cards                  = {}
        service_line_breakdown = []
        seniority_breakdown    = []
        draft_type_split       = {"senior_draft1": 0, "junior_draft2": 0}
        accuracy               = None
        top_leads              = []

        if latest:
            run_id     = latest["run_id"]
            total      = latest["total_jds"]       or 0
            viable     = latest["viable_count"]    or 0
            review     = latest["review_count"]    or 0
            nv         = latest["nv_count"]        or 0
            exclusions = latest["exclusion_count"] or 0
            short_jds  = latest["short_jd_count"]  or 0
            emails     = latest["emails_sent"]     or 0
            processing = latest["processing_secs"] or 0

            review_pct = round(review / total * 100, 1) if total else 0
            viable_pct = round(viable / total * 100, 1) if total else 0
            nv_pct     = round(nv     / total * 100, 1) if total else 0

            if review_pct < 15:
                review_status = "green"
            elif review_pct <= 20:
                review_status = "amber"
            else:
                review_status = "red"

            latest_run = {
                "run_id":   run_id,
                "run_date": latest["run_date"],
                "status":   latest["status"],
            }

            cards = {
                "total_jds":       total,
                "viable":          viable,
                "viable_pct":      viable_pct,
                "review":          review,
                "review_pct":      review_pct,
                "review_status":   review_status,
                "not_viable":      nv,
                "nv_pct":          nv_pct,
                "exclusions":      exclusions,
                "short_jds":       short_jds,
                "emails_queued":   emails,
                "processing_secs": processing,
            }

            sl_rows = db.execute(
                """
                SELECT ai_best_service_line AS sl, COUNT(*) AS count
                FROM results
                WHERE run_id = ? AND final_verdict = 'Viable'
                GROUP BY ai_best_service_line
                """,
                (run_id,),
            ).fetchall()

            service_line_breakdown = (
                [{"name": r["sl"] or "Unknown", "count": r["count"]} for r in sl_rows]
                or [{"name": sl, "count": 0} for sl in ["RIS", "CFO", "DIG", "PSS"]]
            )

            sen_rows = db.execute(
                """
                SELECT seniority_tier AS tier, COUNT(*) AS count
                FROM results
                WHERE run_id = ? AND final_verdict = 'Viable'
                GROUP BY seniority_tier
                """,
                (run_id,),
            ).fetchall()

            seniority_breakdown = [
                {"name": r["tier"] or "Unknown", "count": r["count"]}
                for r in sen_rows
            ]

            draft_rows = db.execute(
                """
                SELECT seniority_tier, COUNT(*) AS count
                FROM results
                WHERE run_id = ? AND final_verdict = 'Viable'
                GROUP BY seniority_tier
                """,
                (run_id,),
            ).fetchall()

            for dr in draft_rows:
                tier = dr["seniority_tier"] or ""
                if tier in ("Senior", "Executive"):
                    draft_type_split["senior_draft1"] += dr["count"]
                else:
                    draft_type_split["junior_draft2"] += dr["count"]

            top_rows = db.execute(
                """
                SELECT company_name, job_title, ai_viability_score,
                       ai_best_service_line, seniority_tier
                FROM results
                WHERE run_id = ? AND final_verdict = 'Viable'
                ORDER BY CAST(REPLACE(ai_viability_score, '%', '') AS REAL) DESC
                LIMIT 10
                """,
                (run_id,),
            ).fetchall()

            top_leads = [dict(r) for r in top_rows]

            # Requirement 4 — exclude exempt (trial) rows from accuracy metrics
            exempt_ids = {
                r["result_id"] for r in db.execute(
                    "SELECT result_id FROM results WHERE run_id = ? AND exempt = 1",
                    (run_id,)
                ).fetchall()
            }

            feedback_rows = [
                f for f in db.execute(
                    "SELECT * FROM feedback WHERE run_id = ?", (run_id,)
                ).fetchall()
                if f["result_id"] not in exempt_ids
            ]

            if feedback_rows:
                total_fb = len(feedback_rows)
                corrected = sum(
                    1 for f in feedback_rows
                    if f["corrected_verdict"]
                    and f["corrected_verdict"] != f["original_verdict"]
                    and f["feedback_type"] == "thumbs_down"
                    and f["original_verdict"] in ("Viable", "Not Viable")
                )
                fp = sum(
                    1 for f in feedback_rows
                    if f["original_verdict"] == "Viable"
                    and f["corrected_verdict"] in ("Not Viable", "Review")
                )
                fn = sum(
                    1 for f in feedback_rows
                    if f["original_verdict"] == "Not Viable"
                    and f["corrected_verdict"] == "Viable"
                )
                rev_approved = sum(
                    1 for f in feedback_rows
                    if f["original_verdict"] == "Review"
                    and f["corrected_verdict"] == "Viable"
                )
                rev_total = sum(
                    1 for f in feedback_rows if f["original_verdict"] == "Review"
                )
                viable_fb = sum(
                    1 for f in feedback_rows if f["original_verdict"] == "Viable"
                )
                non_viable_fb = sum(
                    1 for f in feedback_rows if f["original_verdict"] == "Not Viable"
                )

                accuracy = {
                    "correction_rate":        round(corrected / total_fb * 100, 1)     if total_fb      else 0,
                    "false_positive_rate":    round(fp / viable_fb * 100, 1)           if viable_fb     else 0,
                    "false_negative_rate":    round(fn / non_viable_fb * 100, 1)       if non_viable_fb else 0,
                    "review_conversion_rate": round(rev_approved / rev_total * 100, 1) if rev_total     else 0,
                }

        history_rows = db.execute(
            """
            SELECT run_id, run_date, total_jds, viable_count, review_count,
                   nv_count, exclusion_count, emails_sent, status
            FROM runs
            ORDER BY run_date DESC
            LIMIT 20
            """
        ).fetchall()

        run_history = []
        for r in history_rows:
            total_h   = r["total_jds"]    or 0
            rev_h     = r["review_count"] or 0
            rev_pct_h = round(rev_h / total_h * 100, 1) if total_h else 0

            fb_count = db.execute(
                "SELECT COUNT(*) AS c FROM feedback WHERE run_id = ?",
                (r["run_id"],)
            ).fetchone()["c"]

            corr_count = db.execute(
                """
                SELECT COUNT(*) AS c FROM feedback
                WHERE run_id = ?
                AND corrected_verdict != original_verdict
                AND feedback_type = 'thumbs_down'
                AND original_verdict IN ('Viable', 'Not Viable')
                """,
                (r["run_id"],)
            ).fetchone()["c"]

            run_history.append({
                "run_id":          r["run_id"],
                "run_date":        r["run_date"],
                "total_jds":       total_h,
                "viable":          r["viable_count"]    or 0,
                "review":          rev_h,
                "review_pct":      rev_pct_h,
                "not_viable":      r["nv_count"]        or 0,
                "exclusions":      r["exclusion_count"] or 0,
                "emails_sent":     r["emails_sent"]     or 0,
                "correction_rate": round(corr_count / fb_count * 100, 1) if fb_count else None,
                "status":          r["status"],
            })

        trend_data = list(
            reversed([
                {
                    "run_date":   r["run_date"][:10] if r["run_date"] else "",
                    "viable":     r["viable"],
                    "review_pct": r["review_pct"],
                }
                for r in run_history
            ])
        )

        examples_path   = _os.path.join(LAND_AGENT_PATH, "examples.json")
        enricher_path   = _os.path.join(LAND_AGENT_PATH, "openai_enricher.py")
        examples_health = {"viable": 0, "review": 0, "not_viable": 0, "total": 0}
        rules_count     = 0

        try:
            with open(examples_path, "r", encoding="utf-8") as f:
                ex = _json.load(f)
            examples_health["viable"]     = len(ex.get("viable",     []))
            examples_health["review"]     = len(ex.get("review",     []))
            examples_health["not_viable"] = len(ex.get("not_viable", []))
            examples_health["total"]      = (
                examples_health["viable"]
                + examples_health["review"]
                + examples_health["not_viable"]
            )
        except Exception:
            pass

        try:
            with open(enricher_path, "r", encoding="utf-8") as f:
                enricher_src = f.read()
            rules_count = len(_re.findall(r"RULE \d+", enricher_src))
        except Exception:
            pass

        return {
            "latest_run":             latest_run,
            "cards":                  cards,
            "service_line_breakdown": service_line_breakdown,
            "seniority_breakdown":    seniority_breakdown,
            "draft_type_split":       draft_type_split,
            "accuracy":               accuracy,
            "top_leads":              top_leads,
            "trend_data":             trend_data,
            "run_history":            run_history,
            "self_learning": {
                "examples":    examples_health,
                "rules_count": rules_count,
            },
        }

    finally:
        db.close()


# ── Pipeline endpoints ────────────────────────────────────────────────────

import uuid as _uuid


@app.post("/api/pipeline/run")
async def start_run(
    file: UploadFile = File(...),
    current_user: str = Depends(get_current_user),
):
    if not file.filename.endswith(".xlsx"):
        raise HTTPException(status_code=400, detail="File must be a .xlsx file")

    filename = f"jobs_{_uuid.uuid4().hex}.xlsx"
    filepath = os.path.join(UPLOADS_DIR, filename)
    contents = await file.read()
    with open(filepath, "wb") as f:
        f.write(contents)

    from pipeline_runner import start_pipeline
    run_id = start_pipeline(filepath)

    return {"run_id": run_id, "status": "started"}


@app.get("/api/pipeline/progress/{run_id}")
def get_run_progress(
    run_id: int,
    current_user: str = Depends(get_current_user),
):
    from pipeline_runner import get_progress
    progress = get_progress(run_id)
    if not progress:
        raise HTTPException(status_code=404, detail="Run not found")
    return progress


@app.get("/api/pipeline/results/{run_id}")
def get_run_results(
    run_id: int,
    current_user: str = Depends(get_current_user),
):
    db = get_db_connection()
    try:
        rows = db.execute(
            "SELECT * FROM results WHERE run_id = ?", (run_id,)
        ).fetchall()

        viable     = []
        review     = []
        not_viable = []
        exclusions = []

        for r in rows:
            row_dict = dict(r)
            v = row_dict.get("final_verdict", "")
            if v == "Viable":
                viable.append(row_dict)
            elif v == "Review":
                review.append(row_dict)
            elif v == "Not Viable":
                not_viable.append(row_dict)
            elif v == "Excluded":
                exclusions.append(row_dict)

        return {
            "viable":     viable,
            "review":     review,
            "not_viable": not_viable,
            "exclusions": exclusions,
        }
    finally:
        db.close()


# ── Feedback endpoints ────────────────────────────────────────────────────

@app.post("/api/feedback/submit")
def submit_feedback(
    body: FeedbackRequest,
    current_user: str = Depends(get_current_user),
):
    """Upsert: one feedback row per (run_id, result_id)."""
    db = get_db_connection()
    try:
        existing = db.execute(
            "SELECT feedback_id FROM feedback WHERE run_id = ? AND result_id = ?",
            (body.run_id, body.result_id)
        ).fetchone()

        if existing:
            db.execute(
                """
                UPDATE feedback SET
                    processed = CASE WHEN corrected_verdict IS ? AND comment IS ? AND feedback_type IS ? THEN processed ELSE 0 END,
                    company_name=?, original_verdict=?, corrected_verdict=?,
                    comment=?, feedback_type=?, submitted_at=datetime('now')
                WHERE feedback_id=?
                """,
                (body.corrected_verdict, body.comment, body.feedback_type,
                 body.company_name, body.original_verdict, body.corrected_verdict,
                 body.comment, body.feedback_type, existing["feedback_id"])
            )
            fid = existing["feedback_id"]
        else:
            cur = db.execute(
                """
                INSERT INTO feedback (
                    result_id, run_id, company_name,
                    original_verdict, corrected_verdict, comment, feedback_type
                ) VALUES (?,?,?,?,?,?,?)
                """,
                (body.result_id, body.run_id, body.company_name,
                 body.original_verdict, body.corrected_verdict,
                 body.comment, body.feedback_type)
            )
            fid = cur.lastrowid

        db.commit()
        return {"status": "saved", "feedback_id": fid}
    finally:
        db.close()


@app.get("/api/feedback/run/{run_id}")
def get_feedback_for_run(
    run_id: int,
    current_user: str = Depends(get_current_user),
):
    """All persisted feedback for a run — used by History to show/edit it."""
    db = get_db_connection()
    try:
        rows = db.execute(
            "SELECT * FROM feedback WHERE run_id = ? ORDER BY feedback_id",
            (run_id,)
        ).fetchall()
        return {"feedback": [dict(r) for r in rows]}
    finally:
        db.close()


@app.put("/api/feedback/{feedback_id}")
def update_feedback(
    feedback_id: int,
    body: FeedbackUpdate,
    current_user: str = Depends(get_current_user),
):
    """Edit a single feedback item."""
    db = get_db_connection()
    try:
        existing = db.execute(
            "SELECT feedback_id FROM feedback WHERE feedback_id = ?", (feedback_id,)
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Feedback not found")

        db.execute(
            """
            UPDATE feedback SET
                processed = CASE WHEN corrected_verdict IS ? AND comment IS ? AND feedback_type IS ? THEN processed ELSE 0 END,
                corrected_verdict=?, comment=?, feedback_type=?,
                submitted_at=datetime('now')
            WHERE feedback_id=?
            """,
            (body.corrected_verdict, body.comment, body.feedback_type,
             body.corrected_verdict, body.comment, body.feedback_type, feedback_id)
        )
        db.commit()
        return {"status": "updated", "feedback_id": feedback_id}
    finally:
        db.close()


@app.delete("/api/feedback/{feedback_id}")
def delete_feedback(
    feedback_id: int,
    current_user: str = Depends(get_current_user),
):
    """Undo a single feedback item."""
    db = get_db_connection()
    try:
        db.execute("DELETE FROM feedback WHERE feedback_id = ?", (feedback_id,))
        db.commit()
        return {"status": "deleted", "feedback_id": feedback_id}
    finally:
        db.close()


@app.post("/api/results/{result_id}/exempt")
def set_exempt(
    result_id: int,
    body: ExemptRequest,
    current_user: str = Depends(get_current_user),
):
    """Toggle the trial-reachout (exempt) flag on a result."""
    db = get_db_connection()
    try:
        existing = db.execute(
            "SELECT result_id FROM results WHERE result_id = ?", (result_id,)
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Result not found")

        db.execute(
            "UPDATE results SET exempt = ? WHERE result_id = ?",
            (1 if body.exempt else 0, result_id)
        )
        db.commit()
        return {"status": "ok", "result_id": result_id, "exempt": body.exempt}
    finally:
        db.close()


@app.post("/api/feedback/submit-and-send/{run_id}")
def submit_and_send(
    run_id: int,
    current_user: str = Depends(get_current_user),
):
    """
    1. Load all feedback for this run
    2. Run feedback processor (learn -> re-run uncertain -> apply overrides)
    3. Send emails ONLY for final-Viable leads (feedback verdict wins)
    """
    db = get_db_connection()
    try:
        feedback_rows = db.execute(
            "SELECT * FROM feedback WHERE run_id = ?", (run_id,)
        ).fetchall()
        feedback_list = [dict(f) for f in feedback_rows]
    finally:
        db.close()

    try:
        from feedback_processor import run_feedback_processor
        processor_result = run_feedback_processor(
            run_id           = run_id,
            feedback_list    = feedback_list,
            db_connection_fn = get_db_connection,
        )
        final_viable = processor_result["final_viable"]
    except Exception as e:
        logger.error(f"Feedback processor error: {e}")
        # Fallback: send by current FINAL verdict (still respects DB state)
        db = get_db_connection()
        try:
            rows = db.execute(
                "SELECT * FROM results WHERE run_id = ? AND final_verdict = 'Viable'",
                (run_id,)
            ).fetchall()
            final_viable = [dict(r) for r in rows]
        finally:
            db.close()
        processor_result = {"learning": {"error": str(e)}}

    if not final_viable:
        return {"status": "no viable leads", "sent": 0,
                "learning": processor_result.get("learning", {})}

    viable_leads = [
        {
            "CompanyName":        r.get("company_name", ""),
            "JobTitle":           r.get("job_title", ""),
            "OutreachEmailDraft": r.get("email_draft", ""),
            "RecipientEmail":     "",
        }
        for r in final_viable
    ]

    try:
        from outlook_sender import send_drafts_from_viable_leads
        send_drafts_from_viable_leads(viable_leads)

        db = get_db_connection()
        db.execute(
            "UPDATE runs SET emails_sent = ? WHERE run_id = ?",
            (len(viable_leads), run_id)
        )
        db.commit()
        db.close()
    except Exception as e:
        logger.error(f"Outlook send error: {e}")
        return {
            "status":   "emails_failed",
            "sent":     0,
            "learning": processor_result.get("learning", {}),
            "error":    str(e),
        }

    return {
        "status":   "sent",
        "sent":     len(viable_leads),
        "learning": processor_result.get("learning", {}),
    }


# ── History endpoint ──────────────────────────────────────────────────────

@app.get("/api/history/runs")
def get_history_runs(current_user: str = Depends(get_current_user)):
    db = get_db_connection()
    try:
        rows = db.execute(
            """
            SELECT run_id, run_date, total_jds, viable_count,
                   review_count, nv_count, exclusion_count,
                   emails_sent, processing_secs, status
            FROM runs
            ORDER BY run_date DESC
            """
        ).fetchall()

        runs = []
        for r in rows:
            total_h   = r["total_jds"]    or 0
            rev_h     = r["review_count"] or 0
            rev_pct_h = round(rev_h / total_h * 100, 1) if total_h else 0

            runs.append({
                "run_id":          r["run_id"],
                "run_date":        r["run_date"],
                "total_jds":       total_h,
                "viable_count":    r["viable_count"]    or 0,
                "review_count":    rev_h,
                "review_pct":      rev_pct_h,
                "nv_count":        r["nv_count"]        or 0,
                "exclusion_count": r["exclusion_count"] or 0,
                "emails_sent":     r["emails_sent"]     or 0,
                "processing_secs": r["processing_secs"] or 0,
                "status":          r["status"],
            })

        return {"runs": runs}
    finally:
        db.close()


# ── Reference Files endpoints ─────────────────────────────────────────────

@app.get("/api/files/info/{file_type}")
def get_file_info(
    file_type: str,
    current_user: str = Depends(get_current_user),
):
    if file_type not in REFERENCE_FILE_MAP:
        raise HTTPException(
            status_code=400, detail=f"Unknown file type: {file_type}"
        )
    db = get_db_connection()
    try:
        row = db.execute(
            """
            SELECT uploaded_at FROM reference_files
            WHERE file_type = ? AND is_active = 1
            ORDER BY uploaded_at DESC LIMIT 1
            """,
            (file_type,)
        ).fetchone()
        return {
            "file_type":   file_type,
            "uploaded_at": row["uploaded_at"] if row else None,
        }
    finally:
        db.close()


@app.post("/api/files/upload")
async def upload_reference_file(
    file:      UploadFile = File(...),
    file_type: str        = Form(...),
    current_user: str     = Depends(get_current_user),
):
    if file_type not in REFERENCE_FILE_MAP:
        raise HTTPException(
            status_code=400, detail=f"Unknown file type: {file_type}"
        )
    if not file.filename.endswith(".xlsx"):
        raise HTTPException(
            status_code=400, detail="File must be a .xlsx file"
        )

    dest     = os.path.join(LAND_AGENT_PATH, REFERENCE_FILE_MAP[file_type])
    contents = await file.read()
    with open(dest, "wb") as f:
        f.write(contents)

    uploaded_at = datetime.now(timezone.utc).isoformat()
    db = get_db_connection()
    db.execute(
        """
        INSERT INTO reference_files (file_type, file_name, file_path, uploaded_at)
        VALUES (?, ?, ?, ?)
        """,
        (file_type, REFERENCE_FILE_MAP[file_type], dest, uploaded_at)
    )
    db.commit()
    db.close()

    return {
        "status":      "ok",
        "file_type":   file_type,
        "uploaded_at": uploaded_at,
    }


# ── Export to Excel ───────────────────────────────────────────────────────

@app.get("/api/export/{run_id}")
def export_run(
    run_id: int,
    current_user: str = Depends(get_current_user),
):
    import openpyxl
    from openpyxl.styles import PatternFill, Font, Alignment
    from openpyxl.utils import get_column_letter

    db = get_db_connection()
    try:
        rows = db.execute(
            "SELECT * FROM results WHERE run_id = ?", (run_id,)
        ).fetchall()
        run = db.execute(
            "SELECT * FROM runs WHERE run_id = ?", (run_id,)
        ).fetchone()
    finally:
        db.close()

    if not run:
        raise HTTPException(status_code=404, detail="Run not found")

    viable     = [dict(r) for r in rows if r["final_verdict"] == "Viable"]
    review     = [dict(r) for r in rows if r["final_verdict"] == "Review"]
    not_viable = [dict(r) for r in rows if r["final_verdict"] == "Not Viable"]
    exclusions = [dict(r) for r in rows if r["final_verdict"] == "Excluded"]

    HEADER_FILL = PatternFill("solid", fgColor="1F3864")
    GREEN_FILL  = PatternFill("solid", fgColor="C6EFCE")
    AMBER_FILL  = PatternFill("solid", fgColor="FFEB9C")
    GREY_FILL   = PatternFill("solid", fgColor="F2F2F2")
    RED_FILL    = PatternFill("solid", fgColor="FFC7CE")
    BLUE_FILL   = PatternFill("solid", fgColor="BDD7EE")
    HEADER_FONT = Font(color="FFFFFF", bold=True, size=10)

    def write_sheet(ws, data, fill, columns):
        for ci, col in enumerate(columns, start=1):
            cell = ws.cell(row=1, column=ci, value=col.replace("_", " ").title())
            cell.fill = HEADER_FILL
            cell.font = HEADER_FONT
            cell.alignment = Alignment(horizontal="center", wrap_text=True, vertical="center")
        ws.row_dimensions[1].height = 36
        for ri, row in enumerate(data, start=2):
            for ci, col in enumerate(columns, start=1):
                cell = ws.cell(row=ri, column=ci, value=row.get(col, ""))
                cell.fill = fill
        for col in ws.columns:
            letter = get_column_letter(col[0].column)
            max_len = max((len(str(c.value)) if c.value else 0 for c in col), default=10)
            ws.column_dimensions[letter].width = min(max_len + 3, 80)
        ws.freeze_panes = "A2"

    wb = openpyxl.Workbook()

    ws_v = wb.active
    ws_v.title = "✅ Viable Leads"
    write_sheet(ws_v, viable, GREEN_FILL, [
        "company_name", "job_title", "ai_decision", "ai_confidence",
        "ai_viability_score", "ai_best_service_line", "seniority_tier",
        "ai_reasoning", "top_keywords", "keyword_count",
        "email_draft", "final_score", "exclusion_reason", "exempt",
    ])

    ws_r = wb.create_sheet("👁 Review Required")
    write_sheet(ws_r, review, AMBER_FILL, [
        "company_name", "job_title", "ai_decision", "ai_confidence",
        "ai_viability_score", "ai_best_service_line", "seniority_tier",
        "ai_reasoning", "top_keywords", "final_score",
    ])

    ws_nv = wb.create_sheet("❌ Not Viable")
    write_sheet(ws_nv, not_viable, GREY_FILL, [
        "company_name", "job_title", "ai_decision", "ai_confidence",
        "ai_reasoning", "final_score",
    ])

    ws_ex = wb.create_sheet("🚫 Exclusions")
    write_sheet(ws_ex, exclusions, RED_FILL, [
        "company_name", "job_title", "exclusion_reason", "fuzzy_match_score",
    ])

    ws_sum = wb.create_sheet("📊 Summary")
    summary_data = [
        ("── OVERALL COUNTS ──", ""),
        ("Total JDs Processed",  run["total_jds"]       or 0),
        ("✅ Viable Leads",       run["viable_count"]    or 0),
        ("👁 Review Required",    run["review_count"]    or 0),
        ("❌ Not Viable",          run["nv_count"]        or 0),
        ("🚫 Hard Excluded",       run["exclusion_count"] or 0),
        ("", ""),
        ("Run Date",              run["run_date"]        or ""),
        ("Processing Time",       f"{run['processing_secs'] or 0}s"),
        ("Emails Sent",           run["emails_sent"]     or 0),
    ]
    for ri, (metric, value) in enumerate(summary_data, start=1):
        cell_m = ws_sum.cell(row=ri, column=1, value=metric)
        cell_v = ws_sum.cell(row=ri, column=2, value=value)
        if str(metric).startswith("──"):
            cell_m.fill = BLUE_FILL
            cell_m.font = Font(bold=True)
    ws_sum.column_dimensions["A"].width = 30
    ws_sum.column_dimensions["B"].width = 20

    buffer = io.BytesIO()
    wb.save(buffer)
    buffer.seek(0)

    filename = f"lead_generation_output_run{run_id}.xlsx"
    return StreamingResponse(
        buffer,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )