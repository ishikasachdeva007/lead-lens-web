"""
pipeline_runner.py
------------------
Runs the LAND Agent pipeline in a background thread.
Saves progress + results to the database so the frontend
can poll for updates in real time.
"""

import sys
import os
import threading
import time
import traceback
import sqlite3
import shutil

# Add LAND AGENT folder to path so we can import from it
# Folder locations are worked out from where this file lives, so the app runs on any
# computer that uses the standard layout:  Documents\LAND AGENT  and  Documents\GitHub\lead-lens
# To use a different place for the agent, set the LAND_AGENT_PATH environment variable.
BACKEND_DIR     = os.path.dirname(os.path.abspath(__file__))
LAND_AGENT_PATH = os.getenv("LAND_AGENT_PATH") or os.path.abspath(os.path.join(BACKEND_DIR, "..", "..", "..", "LAND AGENT"))
DATABASE_PATH   = os.path.join(BACKEND_DIR, "lead_lens.db")
DATABASE_BACKUP = os.path.join(LAND_AGENT_PATH, "lead_lens_backup.db")

if LAND_AGENT_PATH not in sys.path:
    sys.path.insert(0, LAND_AGENT_PATH)

# In-memory store for run progress
# { run_id: { "status": "running"|"complete"|"error", "current": 0, "total": 0, "current_company": "" } }
_progress = {}
_progress_lock = threading.Lock()


def get_progress(run_id: int) -> dict:
    with _progress_lock:
        return _progress.get(run_id, {})


def _update_progress(run_id: int, **kwargs):
    with _progress_lock:
        if run_id not in _progress:
            _progress[run_id] = {}
        _progress[run_id].update(kwargs)


def get_db_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DATABASE_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def run_pipeline_background(run_id: int, jobs_filepath: str):
    """
    Runs in a background thread.
    1. Loads all input files from LAND AGENT folder
    2. Runs the pipeline stages
    3. Saves every result row to the database
    4. Updates progress so the frontend can poll
    """
    _update_progress(run_id, status="running", current=0, total=0, current_company="Starting...")
    start_time = time.time()

    try:
        from dotenv import load_dotenv
        load_dotenv(os.path.join(LAND_AGENT_PATH, ".env"))

        from config import (
            KEYWORDS_FILE, SERVICE_OFFERINGS_FILE,
            EXCLUDED_COMPANIES_FILE, PSS_DESCRIPTION,
        )
        from data_loader import (
            load_jobs, load_keywords, load_service_offerings,
            load_excluded_companies, build_excluded_lookup,
        )
        from pipeline import LeadPipeline
        from openai_enricher import enrich_dataframe

        # Build full paths for reference files
        keywords_path  = os.path.join(LAND_AGENT_PATH, KEYWORDS_FILE)
        offerings_path = os.path.join(LAND_AGENT_PATH, SERVICE_OFFERINGS_FILE)
        excluded_path  = os.path.join(LAND_AGENT_PATH, EXCLUDED_COMPANIES_FILE)

        # Load all input data
        _update_progress(run_id, current_company="Loading files...")
        jobs_df           = load_jobs(jobs_filepath)
        keywords          = load_keywords(keywords_path)
        service_offerings = load_service_offerings(offerings_path, PSS_DESCRIPTION)
        excluded_df       = load_excluded_companies(excluded_path)
        excluded_lookup   = build_excluded_lookup(excluded_df)

        total = len(jobs_df)
        _update_progress(run_id, total=total, current_company="Running pipeline...")

        # Update total in database
        db = get_db_connection()
        db.execute("UPDATE runs SET total_jds = ? WHERE run_id = ?", (total, run_id))
        db.commit()
        db.close()

        # Run pipeline stages 1-3
        pipeline = LeadPipeline(keywords, service_offerings, excluded_lookup)
        detail_df, exclusions_df = pipeline.run(jobs_df)

        # Update progress after pipeline
        _update_progress(run_id, current=total // 2, current_company="Running AI enrichment...")

        # Run AI enrichment
        detail_df = enrich_dataframe(detail_df)

        _update_progress(run_id, current=total, current_company="Saving results...")

        # Count outcomes
        viable_count    = int((detail_df["IsViable"] == True).sum())
        review_count    = int(detail_df["IsViable"].isna().sum())
        nv_count        = int((detail_df["IsViable"] == False).sum())
        exclusion_count = len(exclusions_df)
        short_jd_count  = int(detail_df["JDLengthFlag"].str.contains("Insufficient", na=False).sum())
        processing_secs = round(time.time() - start_time, 1)

        # Save all results to database
        db = get_db_connection()

        # Save detail rows
        for _, row in detail_df.iterrows():
            verdict = (
                "Viable"     if row.get("IsViable") is True
                else "Review" if row.get("IsViable") is None
                else "Not Viable"
            )
            db.execute(
                """
                INSERT INTO results (
                    run_id, company_name, job_title, company_description,
                    job_description, verdict, ai_decision, ai_confidence,
                    ai_reasoning, ai_viability_score, ai_best_service_line,
                    seniority_tier, top_keywords, keyword_count, email_draft,
                    final_verdict, company_type_signal, exclusion_reason,
                    final_score
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                (
                    run_id,
                    str(row.get("CompanyName",          "")),
                    str(row.get("JobTitle",             "")),
                    str(row.get("CompanyDescription",   "")),
                    str(row.get("JobDescription",       "")),
                    verdict,
                    str(row.get("AI_Decision",          "")),
                    str(row.get("AI_Confidence",        "")),
                    str(row.get("AI_Reasoning",         "")),
                    str(row.get("AI_ViabilityScore",    "")),
                    str(row.get("AI_BestServiceLine",   "")),
                    str(row.get("SeniorityTier",        "")),
                    str(row.get("TopKeywords",          "")),
                    str(row.get("KeywordCount",         "")),
                    str(row.get("OutreachEmailDraft",   "")),
                    verdict,
                    str(row.get("CompanyTypeSignal",    "")),
                    str(row.get("ExclusionReason",      "")),
                    str(row.get("FinalScore",           "")),
                )
            )

        # Save exclusion rows
        for _, row in exclusions_df.iterrows():
            db.execute(
                """
                INSERT INTO results (
                    run_id, company_name, job_title, verdict,
                    final_verdict, exclusion_reason, fuzzy_match_score
                ) VALUES (?,?,?,?,?,?,?)
                """,
                (
                    run_id,
                    str(row.get("CompanyName",      "")),
                    str(row.get("JobTitle",         "")),
                    "Excluded",
                    "Excluded",
                    str(row.get("ExclusionReason",  "")),
                    str(row.get("FuzzyMatchScore",  "")),
                )
            )

        # Update run summary
        db.execute(
            """
            UPDATE runs SET
                total_jds       = ?,
                viable_count    = ?,
                review_count    = ?,
                nv_count        = ?,
                exclusion_count = ?,
                short_jd_count  = ?,
                processing_secs = ?,
                status          = 'complete'
            WHERE run_id = ?
            """,
            (
                total, viable_count, review_count, nv_count,
                exclusion_count, short_jd_count, processing_secs,
                run_id,
            )
        )
        db.commit()
        db.close()

        # Backup database to LAND AGENT folder
        try:
            shutil.copy2(DATABASE_PATH, DATABASE_BACKUP)
        except Exception:
            pass

        _update_progress(
            run_id,
            status="complete",
            current=total,
            total=total,
            current_company="Done",
            viable=viable_count,
            review=review_count,
            not_viable=nv_count,
            exclusions=exclusion_count,
        )

    except Exception as e:
        error_msg = traceback.format_exc()
        print(f"Pipeline error for run {run_id}: {error_msg}")
        _update_progress(run_id, status="error", current_company=f"Error: {str(e)}")

        db = get_db_connection()
        db.execute(
            "UPDATE runs SET status = 'error' WHERE run_id = ?", (run_id,)
        )
        db.commit()
        db.close()


def start_pipeline(jobs_filepath: str) -> int:
    """
    Creates a new run record in the database and starts
    the pipeline in a background thread.
    Returns the new run_id.
    """
    db = get_db_connection()
    cursor = db.execute(
        "INSERT INTO runs (status) VALUES ('running')"
    )
    run_id = cursor.lastrowid
    db.commit()
    db.close()

    thread = threading.Thread(
        target=run_pipeline_background,
        args=(run_id, jobs_filepath),
        daemon=True,
    )
    thread.start()

    return run_id