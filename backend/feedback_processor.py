"""
feedback_processor.py
---------------------
Intelligent feedback processor for Lead Lens.

Order of operations in run_feedback_processor:
1. Learn from feedback -> update examples.json (skips exempt rows)
2. Re-run Medium/Low confidence NON-corrected, NON-exempt companies
3. Apply human feedback overrides to FINAL verdict (persist to DB),
   generating an email for anything the human turned Viable
4. Return the final Viable set (each guaranteed an email draft) to send

Key rules:
- FINAL verdict = human feedback verdict if given, else AI verdict
- Emails are based on FINAL verdict (Not Viable feedback suppresses the email;
  Viable feedback on a Not-Viable row generates one)
- Exempt ("trial reachout") rows: email still generates/sends, but they are
  completely skipped by learning, re-run, and accuracy metrics
- examples.json cap = 150. Nothing is ever deleted because it is old.
  At the cap, a correction strengthens the closest existing example in the
  same category; if none is close enough, it is NOT added and is written to
  examples_pending_review.json for a human to decide.
"""

import os
import sys
import json
import logging
import time
from datetime import datetime, timezone
from typing import Optional

logger = logging.getLogger(__name__)

# Folder locations are worked out from where this file lives, so the app runs on any
# computer that uses the standard layout:  Documents\LAND AGENT  and  Documents\GitHub\lead-lens
# To use a different place for the agent, set the LAND_AGENT_PATH environment variable.
BACKEND_DIR     = os.path.dirname(os.path.abspath(__file__))
LAND_AGENT_PATH = os.getenv("LAND_AGENT_PATH") or os.path.abspath(os.path.join(BACKEND_DIR, "..", "..", "..", "LAND AGENT"))
EXAMPLES_PATH   = os.path.join(LAND_AGENT_PATH, "examples.json")
EXAMPLES_CAP    = 150   # at this size: strengthen or flag, never delete
PENDING_REVIEW_PATH = os.path.join(LAND_AGENT_PATH, "examples_pending_review.json")
NEAR_MATCH_AT_CAP   = 0.20  # looser similarity allowed for strengthening once at the cap

if LAND_AGENT_PATH not in sys.path:
    sys.path.insert(0, LAND_AGENT_PATH)

# examples.json always says "Company XYZ" instead of the company's name, so the
# file can be shared without naming the company. The name (COMPANY_NAME in the
# agent's .env) is swapped in when examples are read and swapped back out when they
# are saved, so learning works exactly as if the name were in the file.
_PLACEHOLDER = "Company XYZ"

def _company_name() -> str:
    try:
        from dotenv import dotenv_values
        name = (os.getenv("COMPANY_NAME") or
                dotenv_values(os.path.join(LAND_AGENT_PATH, ".env")).get("COMPANY_NAME") or "")
    except Exception:
        name = os.getenv("COMPANY_NAME") or ""
    return name.strip() or _PLACEHOLDER

def _swap_name(data, old: str, new: str):
    if not old or old == new:
        return data
    raw = json.dumps(data, ensure_ascii=False)
    raw = raw.replace(json.dumps(old, ensure_ascii=False)[1:-1],
                      json.dumps(new, ensure_ascii=False)[1:-1])
    return json.loads(raw)


# ── examples.json helpers ─────────────────────────────────────────────────
def _load_examples() -> dict:
    try:
        with open(EXAMPLES_PATH, "r", encoding="utf-8") as f:
            return _swap_name(json.load(f), _PLACEHOLDER, _company_name())
    except Exception as e:
        logger.error(f"Could not load examples.json: {e}")
        return {"viable": [], "review": [], "not_viable": []}


def _save_examples(examples: dict) -> bool:
    try:
        examples = _swap_name(examples, _company_name(), _PLACEHOLDER)
        with open(EXAMPLES_PATH, "w", encoding="utf-8") as f:
            json.dump(examples, f, indent=2, ensure_ascii=False)
        logger.info("examples.json updated successfully.")
        return True
    except Exception as e:
        logger.error(f"Could not save examples.json: {e}")
        return False


def _count_examples(examples: dict) -> int:
    return (
        len(examples.get("viable",     [])) +
        len(examples.get("review",     [])) +
        len(examples.get("not_viable", []))
    )


def _flag_for_review(item: dict) -> bool:
    """Append a correction that could not be learned (cap reached, no close
    example) to examples_pending_review.json for a human to look at."""
    try:
        pending = []
        if os.path.exists(PENDING_REVIEW_PATH):
            with open(PENDING_REVIEW_PATH, "r", encoding="utf-8") as f:
                pending = json.load(f)
        pending.append(_swap_name(item, _company_name(), _PLACEHOLDER))
        with open(PENDING_REVIEW_PATH, "w", encoding="utf-8") as f:
            json.dump(pending, f, indent=2, ensure_ascii=False)
        return True
    except Exception as e:
        logger.error(f"Could not write examples_pending_review.json: {e}")
        return False


def _similar(a: str, b: str) -> float:
    if not a or not b:
        return 0.0
    a_tokens = set(a.lower().split())
    b_tokens = set(b.lower().split())
    if not a_tokens or not b_tokens:
        return 0.0
    overlap = a_tokens & b_tokens
    return len(overlap) / max(len(a_tokens), len(b_tokens))


def _find_closest_example(examples: list, company: str, title: str,
                          reasoning: str, min_score: float = 0.35) -> Optional[int]:
    best_idx   = None
    best_score = 0.0
    for i, ex in enumerate(examples):
        title_sim  = _similar(title, ex.get("title", ""))
        reason_sim = _similar(reasoning, ex.get("reason", "") + " " + ex.get("signal", ""))
        score = title_sim * 0.5 + reason_sim * 0.5
        if score > best_score:
            best_score = score
            best_idx   = i
    return best_idx if best_score >= min_score else None


def _strengthen_example(example: dict, company: str, title: str, comment: str) -> dict:
    existing = example.get("signal", "")
    new_signal = f"{existing} | Also: {company} ({title}) — {comment[:120]}"
    example["signal"] = new_signal.strip()
    # The AI reads "exclusion" (Not Viable) or "reason" from each example, so the
    # lesson is added there too; "signal" alone is never shown to it.
    field = "exclusion" if example.get("exclusion") else "reason"
    example[field] = f"{example.get(field, '')} Also: {title}: {comment[:120]}".strip()
    return example


def _build_new_example(company, title, reasoning, comment,
                       corrected_verdict, original_verdict, confidence,
                       service_line="RIS", seniority="Mid") -> dict:
    reason_text = (
        f"Corrected from {original_verdict} to {corrected_verdict} "
        f"({confidence} confidence). {comment[:150]}"
    )
    example = {
        "company":      company,
        "title":        title,
        "signal":       f"{reasoning[:200]}. Human correction: {comment[:120]}",
        "decision":     corrected_verdict,
        "score":        0.5,
        "service_line": service_line or "RIS",
        "seniority":    seniority or "Mid",
        "reason":       reason_text,
        "added_by":     "feedback",
        "added_at":     datetime.now(timezone.utc).isoformat(),
    }
    # Not Viable examples are read with different field names in
    # openai_enricher.py (it expects 'exclusion' and 'key_signals').
    # Populate both formats so any example is readable regardless of section.
    if corrected_verdict == "Not Viable":
        example["exclusion"]   = reason_text
        example["key_signals"] = []
    return example


# ── Email generation for rows the human turned Viable ─────────────────────
def _generate_email_for_result(result: dict) -> str:
    """
    Build an outreach email draft for a result that has none (e.g. a row the
    human moved from Not Viable to Viable). Uses the same _email() template
    the pipeline uses so output is consistent.
    """
    try:
        from openai_enricher import _email
    except Exception as e:
        logger.error(f"Could not import _email for draft generation: {e}")
        return ""

    kw_raw = result.get("top_keywords", "") or ""
    keywords = [k.strip() for k in kw_raw.replace(";", ",").split(",") if k.strip()]

    try:
        return _email(
            company   = result.get("company_name", "") or "",
            title     = result.get("job_title", "") or "",
            seniority = result.get("seniority_tier", "") or "Mid",
            jd        = result.get("job_description", "") or "",
            keywords  = keywords,
        )
    except Exception as e:
        logger.error(f"Email generation failed for {result.get('company_name')}: {e}")
        return ""


# ── STEP 1 — learning ──────────────────────────────────────────────────────
def process_feedback_and_update_examples(feedback_list: list, results: list,
                                         exempt_ids: set) -> dict:
    examples     = _load_examples()
    total_before = _count_examples(examples)
    updated = added = skipped = flagged = 0
    learning_log = []

    results_by_id = {r.get("result_id"): r for r in results}

    for fb in feedback_list:
        result_id = fb.get("result_id")

        # Requirement 4 — exempt rows are completely skipped by learning
        if result_id in exempt_ids:
            skipped += 1
            learning_log.append(f"SKIPPED result {result_id} — exempt (trial reachout)")
            continue

        company           = fb.get("company_name",      "")
        original_verdict  = fb.get("original_verdict",  "")
        corrected_verdict = fb.get("corrected_verdict", "")
        comment           = (fb.get("comment", "") or "").strip()
        feedback_type     = fb.get("feedback_type",     "")

        result     = results_by_id.get(result_id, {})
        confidence = result.get("ai_confidence", "")
        title      = result.get("job_title",     "")
        reasoning  = result.get("ai_reasoning",  "")
        sl         = result.get("ai_best_service_line", "RIS")
        sen        = result.get("seniority_tier", "Mid")

        if feedback_type == "thumbs_up":
            skipped += 1
            continue
        if not comment:
            skipped += 1
            learning_log.append(f"SKIPPED {company} — no comment provided")
            continue
        if confidence == "High" and original_verdict != corrected_verdict:
            skipped += 1
            learning_log.append(
                f"SKIPPED {company} — High confidence, single correction not enough to override"
            )
            continue
        if original_verdict == corrected_verdict:
            skipped += 1
            continue

        if corrected_verdict == "Viable":
            section = "viable"
        elif corrected_verdict == "Not Viable":
            section = "not_viable"
        else:
            section = "review"

        section_examples = examples.get(section, [])
        closest_idx = _find_closest_example(section_examples, company, title, reasoning)

        if closest_idx is not None:
            examples[section][closest_idx] = _strengthen_example(
                examples[section][closest_idx], company, title, comment
            )
            updated += 1
            learning_log.append(f"STRENGTHENED example #{closest_idx} in '{section}' with {company}")
        elif _count_examples(examples) < EXAMPLES_CAP:
            new_ex = _build_new_example(
                company, title, reasoning, comment,
                corrected_verdict, original_verdict, confidence, sl, sen
            )
            examples[section].append(new_ex)
            added += 1
            learning_log.append(f"ADDED new example to '{section}': {company} — {title}")
        else:
            # At the cap: never delete. Strengthen the nearest example if one is
            # reasonably close, otherwise flag the correction for human review.
            near_idx = _find_closest_example(section_examples, company, title,
                                             reasoning, min_score=NEAR_MATCH_AT_CAP)
            if near_idx is not None:
                examples[section][near_idx] = _strengthen_example(
                    examples[section][near_idx], company, title, comment
                )
                updated += 1
                learning_log.append(
                    f"AT CAP: strengthened nearest example #{near_idx} in '{section}' with {company}"
                )
            else:
                _flag_for_review({
                    "company": company, "title": title,
                    "original_verdict": original_verdict,
                    "corrected_verdict": corrected_verdict,
                    "confidence": confidence, "comment": comment,
                    "section": section,
                    "flagged_at": datetime.now(timezone.utc).isoformat(),
                    "why": f"examples.json is at the cap of {EXAMPLES_CAP} and no similar example exists",
                })
                flagged += 1
                learning_log.append(
                    f"AT CAP: flagged {company} for human review (no similar example)"
                )

    # Cap rule: nothing is ever removed (see module docstring)
    removed = 0

    if updated or added:
        _save_examples(examples)

    return {
        "examples_updated": updated,
        "examples_added":   added,
        "examples_skipped": skipped,
        "examples_removed": removed,
        "examples_flagged": flagged,
        "total_before":     total_before,
        "total_after":      _count_examples(examples),
        "learning_log":     learning_log,
    }


# ── STEP 2 — re-run uncertain, non-corrected, non-exempt ──────────────────
def rerun_uncertain_companies(run_id, results, feedback_list, exempt_ids,
                              db_connection_fn) -> list:
    from dotenv import load_dotenv
    load_dotenv(os.path.join(LAND_AGENT_PATH, ".env"))

    try:
        from openai_enricher import enrich_single
    except ImportError as e:
        logger.error(f"Could not import enrich_single: {e}")
        return results

    explicitly_corrected = {
        fb["result_id"] for fb in feedback_list
        if fb.get("feedback_type") == "thumbs_down"
        and fb.get("original_verdict") != fb.get("corrected_verdict")
    }

    rerun_candidates = [
        r for r in results
        if r.get("ai_confidence") in ("Medium", "Low")
        and r.get("result_id") not in explicitly_corrected
        and r.get("result_id") not in exempt_ids          # skip exempt
        and r.get("final_verdict") not in ("Excluded",)
    ]

    if not rerun_candidates:
        logger.info("No Medium/Low confidence companies to re-run.")
        return results

    logger.info(f"Re-running {len(rerun_candidates)} Medium/Low confidence companies...")
    db = db_connection_fn()
    reruns = 0

    for result in rerun_candidates:
        try:
            new_result = enrich_single(
                company        = result.get("company_name", ""),
                title          = result.get("job_title", ""),
                jd             = result.get("job_description", ""),
                existing_score = result.get("final_score", ""),
                existing_sl    = result.get("ai_best_service_line", ""),
                company_desc   = result.get("company_description", ""),
            )
            if not new_result:
                continue

            dec    = str(new_result.get("ai_decision", "Review")).strip()
            conf   = str(new_result.get("ai_confidence", "Medium")).strip()
            score  = str(new_result.get("ai_viability_score", 0.5))
            tier   = str(new_result.get("ai_viability_tier", ""))
            sl     = str(new_result.get("ai_best_service_line", ""))
            sen    = str(new_result.get("seniority_tier", ""))
            reason = str(new_result.get("ai_reasoning", ""))
            new_verdict = ("Viable" if dec == "Viable"
                           else "Not Viable" if dec == "Not Viable" else "Review")
            # A lead that becomes (or stays) Viable on the re-run needs its email draft
            draft = _generate_email_for_result({**result, "seniority_tier": sen}) \
                if new_verdict == "Viable" else ""

            db.execute(
                """
                UPDATE results SET
                    ai_decision=?, ai_confidence=?, ai_viability_score=?,
                    ai_viability_tier=?, ai_best_service_line=?, seniority_tier=?,
                    ai_reasoning=?, email_draft=?, final_verdict=?
                WHERE result_id=?
                """,
                (dec, conf, score, tier, sl, sen, reason, draft, new_verdict,
                 result["result_id"])
            )
            db.commit()
            reruns += 1
            time.sleep(0.5)
        except Exception as e:
            logger.error(f"Re-run failed for {result.get('company_name')}: {e}")
            continue

    db.close()
    logger.info(f"Re-run complete. {reruns} companies updated.")

    db2 = db_connection_fn()
    updated = [dict(r) for r in db2.execute(
        "SELECT * FROM results WHERE run_id=?", (run_id,)).fetchall()]
    db2.close()
    return updated


# ── STEP 3 — apply human overrides to FINAL verdict + generate emails ─────
def apply_feedback_overrides(run_id, results, feedback_list,
                             db_connection_fn) -> list:
    """
    FINAL verdict = human feedback verdict if a correction was given, else AI.
    Persists the override to results.final_verdict. If the human turned a row
    Viable and it has no email draft, one is generated and saved so it shows
    in the UI/export AND gets sent.
    """
    override_by_id = {}
    for fb in feedback_list:
        if fb.get("feedback_type") == "thumbs_down":
            cv = (fb.get("corrected_verdict") or "").strip()
            if cv in ("Viable", "Review", "Not Viable"):
                override_by_id[fb.get("result_id")] = cv

    if not override_by_id:
        return results

    db = db_connection_fn()
    changed = 0
    for result in results:
        rid = result.get("result_id")
        if rid not in override_by_id:
            continue

        new_verdict = override_by_id[rid]
        current     = result.get("final_verdict", "")
        if new_verdict == current:
            continue

        new_draft = result.get("email_draft", "") or ""
        if new_verdict == "Viable" and not new_draft.strip():
            new_draft = _generate_email_for_result(result)

        db.execute(
            "UPDATE results SET final_verdict=?, email_draft=? WHERE result_id=?",
            (new_verdict, new_draft, rid)
        )
        result["final_verdict"] = new_verdict
        result["email_draft"]   = new_draft
        changed += 1

    db.commit()
    db.close()
    logger.info(f"Applied {changed} human verdict override(s) to FINAL verdict.")

    db2 = db_connection_fn()
    updated = [dict(r) for r in db2.execute(
        "SELECT * FROM results WHERE run_id=?", (run_id,)).fetchall()]
    db2.close()
    return updated


# ── ORCHESTRATION ─────────────────────────────────────────────────────────
def run_feedback_processor(run_id, feedback_list, db_connection_fn) -> dict:
    logger.info(f"Feedback processor starting for run {run_id}...")

    db = db_connection_fn()
    results = [dict(r) for r in db.execute(
        "SELECT * FROM results WHERE run_id=?", (run_id,)).fetchall()]
    db.close()

    exempt_ids = {r.get("result_id") for r in results if (r.get("exempt") or 0) == 1}
    if exempt_ids:
        logger.info(f"{len(exempt_ids)} exempt (trial) row(s) — excluded from learning/re-run/metrics.")

    # Step 1 — learn (skips exempt). Each correction is learned only once:
    # feedback already marked processed is not learned again (it is reset to
    # unprocessed only if the user edits it).
    to_learn = [f for f in feedback_list if not f.get("processed")]
    try:
        learning_stats = process_feedback_and_update_examples(
            to_learn, results, exempt_ids
        )
        ids = [f["feedback_id"] for f in to_learn if f.get("feedback_id") is not None]
        if ids:
            dbp = db_connection_fn()
            dbp.executemany("UPDATE feedback SET processed = 1 WHERE feedback_id = ?",
                            [(i,) for i in ids])
            dbp.commit()
            dbp.close()
        logger.info(
            f"Learning — updated:{learning_stats['examples_updated']} "
            f"added:{learning_stats['examples_added']} "
            f"removed:{learning_stats['examples_removed']} "
            f"skipped:{learning_stats['examples_skipped']}"
        )
    except Exception as e:
        logger.error(f"Learning step failed (continuing): {e}")
        learning_stats = {"error": str(e)}

    # Step 2 — re-run uncertain (skips exempt + explicitly corrected)
    try:
        results = rerun_uncertain_companies(
            run_id, results, feedback_list, exempt_ids, db_connection_fn
        )
    except Exception as e:
        logger.error(f"Re-run step failed (continuing): {e}")

    # Step 3 — apply human overrides to FINAL verdict + generate emails
    try:
        results = apply_feedback_overrides(
            run_id, results, feedback_list, db_connection_fn
        )
    except Exception as e:
        logger.error(f"Override step failed (continuing): {e}")

    # Final Viable set (by FINAL verdict) — ensure each has an email draft.
    final_viable = []
    for r in results:
        if r.get("final_verdict") == "Viable":
            if not (r.get("email_draft") or "").strip():
                r["email_draft"] = _generate_email_for_result(r)
            final_viable.append(r)

    # Update run counts from FINAL verdicts
    db = db_connection_fn()
    db.execute(
        "UPDATE runs SET viable_count=?, review_count=?, nv_count=? WHERE run_id=?",
        (
            len([r for r in results if r.get("final_verdict") == "Viable"]),
            len([r for r in results if r.get("final_verdict") == "Review"]),
            len([r for r in results if r.get("final_verdict") == "Not Viable"]),
            run_id,
        )
    )
    db.commit()
    db.close()

    logger.info(f"Feedback processor complete. Final viable to send: {len(final_viable)}")
    return {
        "learning":      learning_stats,
        "final_viable":  final_viable,
        "total_results": len(results),
    }