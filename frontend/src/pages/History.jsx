import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import Navbar from "../components/Navbar";

import { API } from "../config";

const C = {
  bg:        "#0B1622",
  surface:   "#0F1923",
  card:      "#131F2D",
  border:    "#1E2D3D",
  accent:    "#4FC3F7",
  accentDim: "#1A4A6B",
  green:     "#4CAF50",
  amber:     "#FFC107",
  red:       "#EF5350",
  purple:    "#B388FF",
  textHi:    "#E8F0F8",
  textMid:   "#7A9AB5",
  textLo:    "#3D5A73",
};

const SL_COLORS = {
  RIS: "#7E57C2", CFO: "#26A69A", DIG: "#42A5F5", PSS: "#EC407A"
};

function reviewColor(pct) {
  if (pct < 15)  return C.green;
  if (pct <= 20) return C.amber;
  return C.red;
}

// Server times are stored in UTC without a timezone marker; treat them as UTC
// so they display in the viewer's local time (e.g. IST), not 5.5 hours early.
function parseServerDate(str) {
  let t = String(str).trim();
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(t) && !/(Z|[+-]\d{2}:?\d{2})$/i.test(t)) {
    t = t.replace(" ", "T") + "Z";
  }
  return new Date(t);
}

function fmtDate(str) {
  if (!str) return "—";
  try {
    return parseServerDate(str).toLocaleString("en-GB", {
      day: "2-digit", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit",
    });
  } catch { return str; }
}

function TabBtn({ label, count, active, color, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        background:   active ? C.card : "none",
        border:       active ? `1px solid ${C.border}` : "1px solid transparent",
        borderBottom: active ? `2px solid ${color || C.accent}` : "2px solid transparent",
        color:        active ? C.textHi : C.textMid,
        fontSize:     13,
        fontWeight:   active ? 700 : 400,
        padding:      "8px 20px",
        cursor:       "pointer",
        borderRadius: "6px 6px 0 0",
        display:      "flex",
        alignItems:   "center",
        gap:          8,
      }}
    >
      {label}
      <span style={{
        background:   active ? (color + "33") : C.surface,
        color:        active ? color : C.textLo,
        borderRadius: 10,
        fontSize:     11,
        fontWeight:   700,
        padding:      "1px 7px",
      }}>
        {count}
      </span>
    </button>
  );
}

function FeedbackModal({ row, initial, onClose, onSubmit }) {
  const [verdict, setVerdict] = useState(initial?.corrected_verdict || "");
  const [comment, setComment] = useState(initial?.comment || "");
  const [error,   setError]   = useState("");

  function handleSubmit() {
    if (!verdict)        { setError("Please select a correct verdict."); return; }
    if (!comment.trim()) { setError("Comment is required."); return; }
    onSubmit({ row, verdict, comment });
    onClose();
  }

  return (
    <div style={styles.modalOverlay}>
      <div style={styles.modal}>
        <div style={{ fontSize: 15, fontWeight: 700, color: C.textHi, marginBottom: 4 }}>
          {initial ? "Edit feedback" : "Correct this verdict"}
        </div>
        <div style={{ fontSize: 12, color: C.textMid, marginBottom: 20 }}>
          {row.company_name} — {row.job_title}
        </div>
        <div style={{ marginBottom: 16 }}>
          <label style={styles.label}>Correct verdict</label>
          <select value={verdict} onChange={e => setVerdict(e.target.value)} style={styles.select}>
            <option value="">Select...</option>
            <option value="Viable">Viable</option>
            <option value="Review">Review</option>
            <option value="Not Viable">Not Viable</option>
          </select>
        </div>
        <div style={{ marginBottom: 16 }}>
          <label style={styles.label}>Comment (required)</label>
          <textarea
            value={comment}
            onChange={e => setComment(e.target.value)}
            placeholder="Why is this verdict incorrect?"
            style={styles.textarea}
            rows={3}
          />
        </div>
        {error && <div style={{ color: C.red, fontSize: 12, marginBottom: 12 }}>{error}</div>}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button onClick={onClose}      style={styles.cancelBtn}>Cancel</button>
          <button onClick={handleSubmit} style={styles.submitBtn}>{initial ? "Save" : "Submit"}</button>
        </div>
      </div>
    </div>
  );
}

function ResultsView({ runId, token }) {
  const [results,     setResults]     = useState(null);
  const [activeTab,   setActiveTab]   = useState("viable");
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState("");
  const [feedback,    setFeedback]    = useState({});   // keyed by result_id; may hold feedback_id
  const [exemptMap,   setExemptMap]   = useState({});
  const [modalRow,    setModalRow]    = useState(null);
  const [modalInit,   setModalInit]   = useState(null);
  const [submitting,  setSubmitting]  = useState(false);
  const [submitDone,  setSubmitDone]  = useState(false);
  const [submitError, setSubmitError] = useState("");

  useEffect(() => {
    if (!runId) return;
    setLoading(true);

    const loadResults = axios.get(`${API}/pipeline/results/${runId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const loadFeedback = axios.get(`${API}/feedback/run/${runId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    Promise.all([loadResults, loadFeedback])
      .then(([rRes, fRes]) => {
        setResults(rRes.data);

        // seed exempt flags
        const emap = {};
        ["viable", "review", "not_viable", "exclusions"].forEach(k => {
          (rRes.data[k] || []).forEach(r => { emap[r.result_id] = (r.exempt || 0) === 1; });
        });
        setExemptMap(emap);

        // seed persisted feedback keyed by result_id
        const fmap = {};
        (fRes.data.feedback || []).forEach(f => {
          fmap[f.result_id] = {
            feedback_id:       f.feedback_id,
            result_id:         f.result_id,
            run_id:            f.run_id,
            company_name:      f.company_name,
            original_verdict:  f.original_verdict,
            corrected_verdict: f.corrected_verdict,
            comment:           f.comment,
            feedback_type:     f.feedback_type,
          };
        });
        setFeedback(fmap);
        setLoading(false);
      })
      .catch(() => { setError("Could not load results."); setLoading(false); });
  }, [runId, token]);

  function handleThumbsUp(row) {
    setFeedback(prev => ({
      ...prev,
      [row.result_id]: {
        result_id: row.result_id, run_id: runId,
        company_name: row.company_name, original_verdict: row.final_verdict,
        corrected_verdict: row.final_verdict, comment: "", feedback_type: "thumbs_up",
      }
    }));
  }

  function handleThumbsDown(row) { setModalInit(null); setModalRow(row); }

  function handleEdit(row) {
    setModalInit(feedback[row.result_id] || null);
    setModalRow(row);
  }

  async function handleUndo(row) {
    const existing = feedback[row.result_id];
    // if already persisted in DB, delete it there too
    if (existing && existing.feedback_id) {
      try {
        await axios.delete(`${API}/feedback/${existing.feedback_id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch (e) {
        setSubmitError("Could not undo feedback. Check backend.");
        return;
      }
    }
    setFeedback(prev => {
      const next = { ...prev };
      delete next[row.result_id];
      return next;
    });
  }

  async function handleFeedbackSubmit({ row, verdict, comment }) {
    const existing = feedback[row.result_id];
    const entry = {
      result_id: row.result_id, run_id: runId,
      company_name: row.company_name, original_verdict: row.final_verdict,
      corrected_verdict: verdict, comment, feedback_type: "thumbs_down",
      feedback_id: existing?.feedback_id,
    };
    // If already persisted, update it in the DB immediately
    if (existing && existing.feedback_id) {
      try {
        await axios.put(`${API}/feedback/${existing.feedback_id}`, {
          corrected_verdict: verdict, comment, feedback_type: "thumbs_down",
        }, { headers: { Authorization: `Bearer ${token}` } });
      } catch (e) {
        setSubmitError("Could not save edit. Check backend.");
      }
    }
    setFeedback(prev => ({ ...prev, [row.result_id]: entry }));
  }

  async function handleToggleExempt(row) {
    const next = !exemptMap[row.result_id];
    setExemptMap(prev => ({ ...prev, [row.result_id]: next }));
    try {
      await axios.post(`${API}/results/${row.result_id}/exempt`, { exempt: next }, {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (e) {
      setExemptMap(prev => ({ ...prev, [row.result_id]: !next }));
      setSubmitError("Could not update trial flag. Check backend.");
    }
  }

  async function handleSubmitFeedback() {
    const entries = Object.values(feedback);
    if (entries.length === 0) {
      setSubmitError("No feedback to submit. Use thumbs up/down on results first.");
      return;
    }
    setSubmitting(true);
    setSubmitError("");
    try {
      for (const fb of entries) {
        const { feedback_id, ...payload } = fb;
        await axios.post(`${API}/feedback/submit`, payload, {
          headers: { Authorization: `Bearer ${token}` },
        });
      }
      // reload persisted feedback so every item now has a feedback_id
      const fRes = await axios.get(`${API}/feedback/run/${runId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const fmap = {};
      (fRes.data.feedback || []).forEach(f => {
        fmap[f.result_id] = {
          feedback_id: f.feedback_id, result_id: f.result_id, run_id: f.run_id,
          company_name: f.company_name, original_verdict: f.original_verdict,
          corrected_verdict: f.corrected_verdict, comment: f.comment,
          feedback_type: f.feedback_type,
        };
      });
      setFeedback(fmap);
      setSubmitDone(true);
      setTimeout(() => setSubmitDone(false), 4000);
    } catch (e) {
      setSubmitError("Failed to save feedback. Check backend logs.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleExport() {
    try {
      const res = await axios.get(`${API}/export/${runId}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: "blob",
      });
      const url  = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href  = url;
      link.setAttribute("download", `lead_generation_output_run${runId}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (e) {
      console.error("Export failed", e);
    }
  }

  const tabConfig = [
    { key: "viable",     label: "✅ Viable",    color: C.green   },
    { key: "review",     label: "👁 Review",     color: C.amber   },
    { key: "not_viable", label: "❌ Not Viable", color: C.textMid },
    { key: "exclusions", label: "🚫 Exclusions", color: C.red     },
  ];

  if (loading) return (
    <div style={{ padding: "32px 0", textAlign: "center", color: C.textMid, fontSize: 13 }}>
      Loading results...
    </div>
  );

  if (error) return (
    <div style={{ padding: "32px 0", textAlign: "center", color: C.red, fontSize: 13 }}>
      {error}
    </div>
  );

  if (!results) return null;

  return (
    <div style={{ marginTop: 24 }}>
      <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
        {[
          { label: "Viable",     value: results.viable?.length     || 0, color: C.green   },
          { label: "Review",     value: results.review?.length      || 0, color: C.amber   },
          { label: "Not Viable", value: results.not_viable?.length  || 0, color: C.textMid },
          { label: "Exclusions", value: results.exclusions?.length  || 0, color: C.red     },
        ].map(({ label, value, color }) => (
          <div key={label} style={{
            background: C.card, border: `1px solid ${C.border}`,
            borderTop: `2px solid ${color}`, borderRadius: 8,
            padding: "14px 20px", flex: "1 1 100px",
          }}>
            <div style={{ fontSize: 24, fontWeight: 700, color }}>{value}</div>
            <div style={{ fontSize: 11, color: C.textLo, marginTop: 4, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 4, borderBottom: `1px solid ${C.border}` }}>
        {tabConfig.map(({ key, label, color }) => (
          <TabBtn
            key={key} label={label} count={results[key]?.length || 0}
            active={activeTab === key} color={color} onClick={() => setActiveTab(key)}
          />
        ))}
      </div>

      <div style={{
        background: C.card, border: `1px solid ${C.border}`,
        borderTop: "none", borderRadius: "0 0 8px 8px",
        overflowX: "auto", marginBottom: 16,
      }}>
        {(results[activeTab] || []).length === 0 ? (
          <div style={{ padding: "40px 0", textAlign: "center", color: C.textLo, fontSize: 13 }}>
            No results in this tab.
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr>
                {["Company", "Role", "AI Reasoning", "Confidence", "Service Line", "Seniority", "Trial", "Feedback"].map(h => (
                  <th key={h} style={{
                    textAlign: "left", padding: "8px 12px",
                    fontSize: 11, fontWeight: 700, color: C.textLo,
                    textTransform: "uppercase", letterSpacing: "0.06em",
                    borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap",
                  }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(results[activeTab] || []).map((row, i) => {
                const conf      = row.ai_confidence || "";
                const confColor = conf === "High" ? C.green : conf === "Medium" ? C.amber : C.red;
                const fb        = feedback[row.result_id];
                const exempt    = !!exemptMap[row.result_id];
                return (
                  <tr key={i} style={{ borderBottom: `1px solid ${C.border}`, background: exempt ? "#1A1530" : "transparent" }}>
                    <td style={{ padding: "10px 12px", verticalAlign: "top" }}>
                      <div style={{ fontWeight: 600, color: C.textHi }}>{row.company_name}</div>
                    </td>
                    <td style={{ padding: "10px 12px", color: C.textMid, verticalAlign: "top" }}>
                      {row.job_title}
                    </td>
                    <td style={{ padding: "10px 12px", color: C.textMid, fontSize: 12, maxWidth: 280, verticalAlign: "top", lineHeight: 1.5 }}>
                      {row.ai_reasoning || row.exclusion_reason || "—"}
                    </td>
                    <td style={{ padding: "10px 12px", verticalAlign: "top" }}>
                      {conf && (
                        <span style={{
                          display: "inline-block", padding: "2px 8px", borderRadius: 4,
                          fontSize: 11, fontWeight: 600,
                          background: confColor + "22", color: confColor,
                        }}>
                          {conf}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: "10px 12px", verticalAlign: "top" }}>
                      {row.ai_best_service_line && (
                        <span style={{
                          display: "inline-block", padding: "2px 8px", borderRadius: 4,
                          fontSize: 11, fontWeight: 600,
                          background: (SL_COLORS[row.ai_best_service_line] || C.textLo) + "33",
                          color: SL_COLORS[row.ai_best_service_line] || C.textMid,
                        }}>
                          {row.ai_best_service_line}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: "10px 12px", verticalAlign: "top" }}>
                      <span style={{ fontSize: 12, color: C.textMid }}>
                        {row.seniority_tier || "—"}
                      </span>
                    </td>
                    <td style={{ padding: "10px 12px", verticalAlign: "top", textAlign: "center" }}>
                      <button
                        onClick={() => handleToggleExempt(row)}
                        title={exempt ? "Trial reachout ON — email sends, no learning. Click to turn off." : "Mark as trial reachout — email sends but agent won't learn from it"}
                        style={{
                          background: exempt ? C.purple + "33" : "none",
                          border: `1px solid ${exempt ? C.purple : C.border}`,
                          color: exempt ? C.purple : C.textLo,
                          borderRadius: 4, padding: "3px 8px", cursor: "pointer",
                          fontSize: 10, fontWeight: 700, letterSpacing: "0.04em",
                        }}
                      >
                        {exempt ? "✓ TRIAL" : "TRIAL"}
                      </button>
                    </td>
                    <td style={{ padding: "10px 12px", verticalAlign: "top", textAlign: "center" }}>
                      {fb ? (
                        <div style={{ display: "flex", gap: 6, justifyContent: "center", alignItems: "center" }}>
                          <span style={{
                            fontSize: 11, fontWeight: 600,
                            color: fb.feedback_type === "thumbs_up" ? C.green : C.amber,
                          }}>
                            {fb.feedback_type === "thumbs_up" ? "✓ Confirmed" : `→ ${fb.corrected_verdict}`}
                          </span>
                          {fb.feedback_type === "thumbs_down" && (
                            <button onClick={() => handleEdit(row)} title="Edit this feedback" style={styles.miniBtn}>✎</button>
                          )}
                          <button onClick={() => handleUndo(row)} title="Undo this feedback" style={styles.miniBtn}>✕</button>
                        </div>
                      ) : (
                        <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
                          <button onClick={() => handleThumbsUp(row)} title="Mark as correct" style={styles.thumbBtn}>👍</button>
                          <button onClick={() => handleThumbsDown(row)} title="Correct this verdict" style={styles.thumbBtn}>👎</button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 16, paddingTop: 8, flexWrap: "wrap" }}>
        {submitDone ? (
          <div style={{ color: C.green, fontSize: 13, fontWeight: 600 }}>
            ✓ Feedback saved. It stays here and the agent will learn from these corrections.
          </div>
        ) : (
          <>
            <button
              onClick={handleSubmitFeedback}
              disabled={submitting || Object.keys(feedback).length === 0}
              style={{
                ...styles.submitBtn,
                opacity: (submitting || Object.keys(feedback).length === 0) ? 0.4 : 1,
                cursor:  (submitting || Object.keys(feedback).length === 0) ? "not-allowed" : "pointer",
                fontSize: 13, padding: "9px 20px",
              }}
            >
              {submitting ? "Saving..." : `Submit Feedback (${Object.keys(feedback).length})`}
            </button>
            <span style={{ fontSize: 12, color: C.textLo }}>
              No emails sent — feedback is saved for agent learning only
            </span>
          </>
        )}
        {submitError && <span style={{ fontSize: 12, color: C.red }}>{submitError}</span>}
        <button onClick={handleExport} style={{
          background: "none", border: `1px solid ${C.border}`,
          color: C.textMid, fontSize: 12, fontWeight: 500,
          padding: "8px 16px", borderRadius: 6, cursor: "pointer",
        }}>
          📥 Export to Excel
        </button>
      </div>

      {modalRow && (
        <FeedbackModal
          row={modalRow}
          initial={modalInit}
          onClose={() => { setModalRow(null); setModalInit(null); }}
          onSubmit={handleFeedbackSubmit}
        />
      )}
    </div>
  );
}

export default function History() {
  const navigate   = useNavigate();
  const token      = localStorage.getItem("token");
  const [runs,     setRuns]     = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState("");
  const [expanded, setExpanded] = useState(null);

  useEffect(() => {
    if (!token) { navigate("/login"); return; }
    axios.get(`${API}/history/runs`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    .then(res => { setRuns(res.data.runs || []); setLoading(false); })
    .catch(err => {
      if (err.response?.status === 401) { navigate("/login"); return; }
      setError("Could not load run history.");
      setLoading(false);
    });
  }, [token, navigate]);

  if (loading) return (
    <div style={{ minHeight: "100vh", background: C.bg }}>
      <Navbar />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "calc(100vh - 56px)" }}>
        <div style={{ color: C.textMid, fontSize: 14 }}>Loading history...</div>
      </div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: C.bg, fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif", color: C.textHi }}>
      <Navbar />
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "32px 24px 64px" }}>

        <div style={{ marginBottom: 28 }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: C.textHi, letterSpacing: "-0.02em" }}>
            History
          </h1>
          <div style={{ fontSize: 12, color: C.textLo, marginTop: 2 }}>
            All past runs — click any row to view results and submit feedback
          </div>
        </div>

        {error && (
          <div style={{ background: "#3A1515", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "10px 16px", fontSize: 13, marginBottom: 20 }}>
            {error}
          </div>
        )}

        {runs.length === 0 ? (
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: "60px 24px", textAlign: "center" }}>
            <div style={{ fontSize: 28, marginBottom: 8 }}>◈</div>
            <div style={{ fontSize: 13, color: C.textLo }}>No runs yet. Run the pipeline to see history here.</div>
            <button
              onClick={() => navigate("/run")}
              style={{ marginTop: 20, background: C.accentDim, border: `1px solid ${C.accent}`, color: C.accent, fontSize: 13, fontWeight: 600, padding: "8px 20px", borderRadius: 6, cursor: "pointer" }}
            >
              Run Pipeline
            </button>
          </div>
        ) : (
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr>
                  {["Date", "Total", "Viable", "Review", "Review %", "Not Viable", "Exclusions", "Emails", "Time", "Status"].map(h => (
                    <th key={h} style={{
                      textAlign: "left", padding: "10px 14px",
                      fontSize: 11, fontWeight: 700, color: C.textLo,
                      textTransform: "uppercase", letterSpacing: "0.06em",
                      borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap",
                      background: C.surface,
                    }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => {
                  const isExpanded = expanded === run.run_id;
                  const revColor   = reviewColor(run.review_pct || 0);
                  return (
                    <React.Fragment key={run.run_id}>
                      <tr
                        onClick={() => setExpanded(isExpanded ? null : run.run_id)}
                        style={{
                          borderBottom: `1px solid ${C.border}`,
                          cursor: "pointer",
                          background: isExpanded ? "#0F2030" : "transparent",
                          transition: "background 0.12s",
                        }}
                        onMouseEnter={e => { if (!isExpanded) e.currentTarget.style.background = "#111C28"; }}
                        onMouseLeave={e => { if (!isExpanded) e.currentTarget.style.background = "transparent"; }}
                      >
                        <td style={{ padding: "12px 14px", color: C.textHi, whiteSpace: "nowrap" }}>
                          <span style={{ marginRight: 8, color: C.textLo, fontSize: 11 }}>{isExpanded ? "▲" : "▶"}</span>
                          {fmtDate(run.run_date)}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", color: C.textMid }}>{run.total_jds}</td>
                        <td style={{ padding: "12px 14px", textAlign: "right", color: C.green, fontWeight: 600 }}>{run.viable_count}</td>
                        <td style={{ padding: "12px 14px", textAlign: "right", color: C.amber }}>{run.review_count}</td>
                        <td style={{ padding: "12px 14px", textAlign: "right" }}>
                          <span style={{ color: revColor, fontWeight: 600 }}>{run.review_pct}%</span>
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", color: C.textLo }}>{run.nv_count}</td>
                        <td style={{ padding: "12px 14px", textAlign: "right", color: C.textLo }}>{run.exclusion_count}</td>
                        <td style={{ padding: "12px 14px", textAlign: "right", color: C.green }}>{run.emails_sent}</td>
                        <td style={{ padding: "12px 14px", textAlign: "right", color: C.textLo }}>{run.processing_secs ? `${run.processing_secs}s` : "—"}</td>
                        <td style={{ padding: "12px 14px" }}>
                          <span style={{
                            display: "inline-block", padding: "2px 8px", borderRadius: 4,
                            fontSize: 11, fontWeight: 600,
                            background: run.status === "complete" ? "#1A3A1A" : "#3A2A10",
                            color: run.status === "complete" ? C.green : C.amber,
                          }}>
                            {run.status}
                          </span>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr>
                          <td colSpan={10} style={{ padding: "0 24px 24px", background: "#0A1520" }}>
                            <ResultsView runId={run.run_id} token={token} />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  modalOverlay: {
    position: "fixed",
    top: 0, left: 0, right: 0, bottom: 0,
    background: "rgba(0,0,0,0.7)",
    display: "flex", alignItems: "center", justifyContent: "center",
    zIndex: 200,
  },
  modal: {
    background: C.card, border: `1px solid ${C.border}`,
    borderRadius: 10, padding: "28px 32px", width: "100%", maxWidth: 440,
  },
  label: {
    display: "block", fontSize: 12, fontWeight: 600, color: C.textMid,
    marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.05em",
  },
  select: {
    width: "100%", padding: "8px 12px", background: C.bg,
    border: `1px solid ${C.border}`, borderRadius: 6, color: C.textHi, fontSize: 13,
  },
  textarea: {
    width: "100%", padding: "8px 12px", background: C.bg,
    border: `1px solid ${C.border}`, borderRadius: 6, color: C.textHi,
    fontSize: 13, resize: "vertical", fontFamily: "inherit", boxSizing: "border-box",
  },
  cancelBtn: {
    background: "none", border: `1px solid ${C.border}`, color: C.textMid,
    fontSize: 13, fontWeight: 500, padding: "8px 16px", borderRadius: 6, cursor: "pointer",
  },
  submitBtn: {
    background: C.accentDim, border: `1px solid ${C.accent}`, color: C.accent,
    fontSize: 13, fontWeight: 600, padding: "8px 20px", borderRadius: 6, cursor: "pointer",
  },
  thumbBtn: {
    background: "none", border: `1px solid ${C.border}`,
    borderRadius: 4, padding: "3px 7px", cursor: "pointer", fontSize: 14,
  },
  miniBtn: {
    background: "none", border: `1px solid ${C.border}`,
    borderRadius: 4, padding: "1px 6px", cursor: "pointer", fontSize: 11, color: C.textMid,
  },
};