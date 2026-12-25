import React, { useState, useRef, useEffect } from "react";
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
        background:   active ? (color + "33" || C.accentDim) : C.surface,
        color:        active ? (color || C.accent) : C.textLo,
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

function ResultRow({ row, onThumbsUp, onThumbsDown, onEdit, onUndo, onToggleExempt, feedbackGiven, exempt }) {
  const conf = row.ai_confidence || "";
  const confColor = conf === "High" ? C.green : conf === "Medium" ? C.amber : C.red;
  const fb = feedbackGiven[row.result_id];

  return (
    <tr style={{ borderBottom: `1px solid ${C.border}`, background: exempt ? "#1A1530" : "transparent" }}>
      <td style={styles.td}>
        <div style={{ fontWeight: 600, color: C.textHi }}>{row.company_name}</div>
      </td>
      <td style={styles.td}>
        <div style={{ color: C.textMid }}>{row.job_title}</div>
      </td>
      <td style={{ ...styles.td, maxWidth: 300 }}>
        <div style={{ color: C.textMid, fontSize: 12, lineHeight: 1.5 }}>
          {row.ai_reasoning || row.exclusion_reason || "—"}
        </div>
      </td>
      <td style={styles.td}>
        <span style={{
          display: "inline-block", padding: "2px 8px", borderRadius: 4,
          fontSize: 11, fontWeight: 600,
          background: confColor + "22", color: confColor,
        }}>
          {conf || "—"}
        </span>
      </td>
      <td style={styles.td}>
        <span style={{
          display: "inline-block", padding: "2px 8px", borderRadius: 4,
          fontSize: 11, fontWeight: 600,
          background: (SL_COLORS[row.ai_best_service_line] || C.textLo) + "33",
          color: SL_COLORS[row.ai_best_service_line] || C.textMid,
        }}>
          {row.ai_best_service_line || "—"}
        </span>
      </td>
      <td style={styles.td}>
        <span style={{ fontSize: 12, color: C.textMid }}>
          {row.seniority_tier || "—"}
        </span>
      </td>
      <td style={{ ...styles.td, textAlign: "center" }}>
        <button
          onClick={() => onToggleExempt(row)}
          title={exempt ? "Trial reachout ON — email sends, but no learning. Click to turn off." : "Mark as trial reachout — email sends but agent won't learn from it"}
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
      <td style={{ ...styles.td, textAlign: "center" }}>
        {fb ? (
          <div style={{ display: "flex", gap: 6, justifyContent: "center", alignItems: "center" }}>
            <span style={{
              fontSize: 11, color: fb.feedback_type === "thumbs_up" ? C.green : C.amber,
              fontWeight: 600,
            }}>
              {fb.feedback_type === "thumbs_up" ? "✓ Confirmed" : `→ ${fb.corrected_verdict}`}
            </span>
            {fb.feedback_type === "thumbs_down" && (
              <button onClick={() => onEdit(row)} title="Edit this feedback" style={styles.miniBtn}>✎</button>
            )}
            <button onClick={() => onUndo(row)} title="Undo this feedback" style={styles.miniBtn}>✕</button>
          </div>
        ) : (
          <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
            <button onClick={() => onThumbsUp(row)} title="Mark as correct" style={styles.thumbBtn}>👍</button>
            <button onClick={() => onThumbsDown(row)} title="Correct this verdict" style={styles.thumbBtn}>👎</button>
          </div>
        )}
      </td>
    </tr>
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

export default function RunPipeline({ onPipelineStart }) {
  const navigate   = useNavigate();
  const token      = localStorage.getItem("token");
  const savedRunId = localStorage.getItem("current_run_id");

  const [stage,      setStage]      = useState("upload");
  const [dragOver,   setDragOver]   = useState(false);
  const [file,       setFile]       = useState(null);
  const [runId,      setRunId]      = useState(savedRunId ? parseInt(savedRunId) : null);
  const [progress,   setProgress]   = useState({ current: 0, total: 0, current_company: "", status: "" });
  const [results,    setResults]    = useState(null);
  const [activeTab,  setActiveTab]  = useState("viable");
  // Feedback is restored from local storage so it survives tab switches and reloads
  const [feedback,   setFeedback]   = useState(() => {
    try {
      const s = savedRunId ? localStorage.getItem(`feedback_${savedRunId}`) : null;
      return s ? JSON.parse(s) : {};
    } catch { return {}; }
  });
  const [exemptMap,  setExemptMap]  = useState({});
  const [modalRow,   setModalRow]   = useState(null);
  const [modalInit,  setModalInit]  = useState(null);
  const [sending,    setSending]    = useState(false);
  const [sendDone,   setSendDone]   = useState(false);
  const [error,      setError]      = useState("");
  const pollRef      = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!token) navigate("/login");
  }, [token, navigate]);

  // Persist feedback to local storage on every change (survives tab switch / refresh)
  useEffect(() => {
    const rid = runId || (savedRunId ? parseInt(savedRunId) : null);
    if (rid) {
      try { localStorage.setItem(`feedback_${rid}`, JSON.stringify(feedback)); } catch {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedback, runId]);

  // seed exempt flags from loaded results
  function seedExempt(data) {
    const map = {};
    ["viable", "review", "not_viable", "exclusions"].forEach(k => {
      (data[k] || []).forEach(r => { map[r.result_id] = (r.exempt || 0) === 1; });
    });
    setExemptMap(map);
  }

  useEffect(() => {
    if (!savedRunId || !token) return;
    axios.get(`${API}/pipeline/results/${savedRunId}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    .then(res => { setResults(res.data); seedExempt(res.data); setStage("results"); })
    .catch(() => { localStorage.removeItem("current_run_id"); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (stage !== "processing" || !runId) return;
    pollRef.current = setInterval(async () => {
      try {
        const res = await axios.get(`${API}/pipeline/progress/${runId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setProgress(res.data);
        if (res.data.status === "complete") {
          clearInterval(pollRef.current);
          const rRes = await axios.get(`${API}/pipeline/results/${runId}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          setResults(rRes.data);
          seedExempt(rRes.data);
          setStage("results");
        } else if (res.data.status === "error") {
          clearInterval(pollRef.current);
          setError(`Pipeline error: ${res.data.current_company}`);
          setStage("upload");
        }
      } catch (e) {
        clearInterval(pollRef.current);
        setError("Lost connection to backend.");
        setStage("upload");
      }
    }, 2000);
    return () => clearInterval(pollRef.current);
  }, [stage, runId, token]);

  function handleDrop(e) {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f && f.name.endsWith(".xlsx")) { setFile(f); setError(""); }
    else setError("Please upload a .xlsx file.");
  }

  function handleFileInput(e) {
    const f = e.target.files[0];
    if (f && f.name.endsWith(".xlsx")) { setFile(f); setError(""); }
    else setError("Please upload a .xlsx file.");
  }

  async function handleRun() {
    if (!file) { setError("Please upload a file first."); return; }
    setError("");
    setResults(null);
    setFeedback({});
    setExemptMap({});
    setSendDone(false);
    localStorage.removeItem("current_run_id");
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await axios.post(`${API}/pipeline/run`, formData, {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "multipart/form-data" },
      });
      const newRunId = res.data.run_id;
      // fresh run starts with no feedback stored
      try { localStorage.removeItem(`feedback_${newRunId}`); } catch {}
      setRunId(newRunId);
      localStorage.setItem("current_run_id", newRunId);
      setStage("processing");
      setProgress({ current: 0, total: 0, current_company: "Starting...", status: "running" });
      if (onPipelineStart) onPipelineStart(newRunId);
    } catch (e) {
      setError("Failed to start pipeline. Is the backend running?");
    }
  }

  async function handleExport() {
    const currentRunId = runId || parseInt(savedRunId);
    try {
      const res = await axios.get(`${API}/export/${currentRunId}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: "blob",
      });
      const url  = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href  = url;
      link.setAttribute("download", `lead_generation_output_run${currentRunId}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (e) {
      setError("Export failed. Check backend logs.");
    }
  }

  function handleThumbsUp(row) {
    setFeedback(prev => ({
      ...prev,
      [row.result_id]: {
        result_id: row.result_id, run_id: runId || parseInt(savedRunId),
        company_name: row.company_name, original_verdict: row.final_verdict,
        corrected_verdict: row.final_verdict, comment: "", feedback_type: "thumbs_up",
      }
    }));
  }

  function handleThumbsDown(row) { setModalInit(null); setModalRow(row); }

  function handleEdit(row) {
    const existing = feedback[row.result_id];
    setModalInit(existing || null);
    setModalRow(row);
  }

  function handleUndo(row) {
    setFeedback(prev => {
      const next = { ...prev };
      delete next[row.result_id];
      return next;
    });
  }

  function handleFeedbackSubmit({ row, verdict, comment }) {
    setFeedback(prev => ({
      ...prev,
      [row.result_id]: {
        result_id: row.result_id, run_id: runId || parseInt(savedRunId),
        company_name: row.company_name, original_verdict: row.final_verdict,
        corrected_verdict: verdict, comment, feedback_type: "thumbs_down",
      }
    }));
  }

  async function handleToggleExempt(row) {
    const next = !exemptMap[row.result_id];
    setExemptMap(prev => ({ ...prev, [row.result_id]: next }));  // optimistic
    try {
      await axios.post(`${API}/results/${row.result_id}/exempt`, { exempt: next }, {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (e) {
      setExemptMap(prev => ({ ...prev, [row.result_id]: !next }));  // revert on failure
      setError("Could not update trial flag. Check backend.");
    }
  }

  async function handleSubmitAndSend() {
    setSending(true);
    const currentRunId = runId || parseInt(savedRunId);
    try {
      for (const fb of Object.values(feedback)) {
        await axios.post(`${API}/feedback/submit`, fb, {
          headers: { Authorization: `Bearer ${token}` },
        });
      }
      const res = await axios.post(`${API}/feedback/submit-and-send/${currentRunId}`, {}, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const status = res.data && res.data.status;
      if (status === "sent") {
        setSendDone(true);
      } else if (status === "no viable leads") {
        setError("Feedback saved. There are no Viable leads, so no emails were created.");
      } else {
        setError(
          "Feedback saved and applied, but the Outlook drafts were NOT created" +
          (res.data && res.data.error ? `: ${res.data.error}` : ".") +
          " Check the Microsoft (Graph) keys in the LAND AGENT .env file."
        );
      }
    } catch (e) {
      setError("Submit & Send failed. Check backend logs.");
    } finally {
      setSending(false);
    }
  }

  const pct = progress.total > 0
    ? Math.round((progress.current / progress.total) * 100)
    : 0;

  const tabConfig = [
    { key: "viable",     label: "✅ Viable",    color: C.green   },
    { key: "review",     label: "👁 Review",     color: C.amber   },
    { key: "not_viable", label: "❌ Not Viable", color: C.textMid },
    { key: "exclusions", label: "🚫 Exclusions", color: C.red     },
  ];

  return (
    <div style={styles.page}>
      <Navbar />
      <div style={styles.content}>

        <div style={styles.pageHeader}>
          <div>
            <h1 style={styles.pageTitle}>Run Pipeline</h1>
            <div style={{ fontSize: 12, color: C.textLo, marginTop: 2 }}>
              Upload job posts to score and qualify leads
            </div>
          </div>
          {stage === "results" && (
            <button
              onClick={() => {
                setStage("upload"); setFile(null); setResults(null);
                setFeedback({}); setExemptMap({}); setSendDone(false);
                localStorage.removeItem("current_run_id");
              }}
              style={styles.newRunBtn}
            >
              + New Run
            </button>
          )}
        </div>

        {error && (
          <div style={styles.errorBanner}>
            {error}
            <button onClick={() => setError("")} style={{ background: "none", border: "none", color: C.red, cursor: "pointer", marginLeft: 12, fontSize: 16 }}>×</button>
          </div>
        )}

        {/* STAGE 1 — UPLOAD */}
        {stage === "upload" && (
          <div style={styles.card}>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.textHi, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 20 }}>
              Step 1 — Upload Jobs File
            </div>
            <div
              onDragOver={e => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current.click()}
              style={{
                ...styles.dropZone,
                borderColor: dragOver ? C.accent : file ? C.green : C.border,
                background:  dragOver ? C.accentDim + "33" : C.bg,
              }}
            >
              <input ref={fileInputRef} type="file" accept=".xlsx" onChange={handleFileInput} style={{ display: "none" }} />
              <div style={{ fontSize: 32, marginBottom: 12 }}>📂</div>
              {file ? (
                <>
                  <div style={{ color: C.green, fontWeight: 600, fontSize: 14 }}>✓ {file.name}</div>
                  <div style={{ color: C.textLo, fontSize: 12, marginTop: 4 }}>Click to change file</div>
                </>
              ) : (
                <>
                  <div style={{ color: C.textMid, fontSize: 14 }}>
                    Drag & drop your <strong style={{ color: C.textHi }}>job posts</strong> file here
                  </div>
                  <div style={{ color: C.textLo, fontSize: 12, marginTop: 6 }}>or click to browse</div>
                </>
              )}
            </div>
            <button
              onClick={handleRun}
              disabled={!file}
              style={{ ...styles.runBtn, opacity: file ? 1 : 0.4, cursor: file ? "pointer" : "not-allowed", marginTop: 20 }}
            >
              ▶ Run Pipeline
            </button>
          </div>
        )}

        {/* STAGE 2 — PROCESSING */}
        {stage === "processing" && (
          <div style={styles.card}>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.textHi, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 24 }}>
              Step 2 — Processing
            </div>
            <div style={{ fontSize: 14, color: C.textMid, marginBottom: 8 }}>{progress.current_company || "Starting..."}</div>
            <div style={{ fontSize: 12, color: C.textLo, marginBottom: 16 }}>
              {progress.total > 0 ? `${progress.current} of ${progress.total} JDs processed` : "Loading files..."}
            </div>
            <div style={{ height: 8, background: C.border, borderRadius: 4, overflow: "hidden", marginBottom: 8 }}>
              <div style={{ height: "100%", width: `${pct}%`, background: C.accent, borderRadius: 4, transition: "width 0.3s ease" }} />
            </div>
            <div style={{ fontSize: 12, color: C.textLo, textAlign: "right" }}>{pct}%</div>
            <div style={{ marginTop: 24, fontSize: 12, color: C.textLo }}>
              A file of 64 posts takes about 10–18 minutes. Do not close this tab.
            </div>
          </div>
        )}

        {/* STAGE 3 — RESULTS */}
        {stage === "results" && results && (
          <>
            <div style={{ display: "flex", gap: 12, marginBottom: 24, flexWrap: "wrap" }}>
              {[
                { label: "Viable",     value: results.viable?.length     || 0, color: C.green   },
                { label: "Review",     value: results.review?.length      || 0, color: C.amber   },
                { label: "Not Viable", value: results.not_viable?.length  || 0, color: C.textMid },
                { label: "Exclusions", value: results.exclusions?.length  || 0, color: C.red     },
              ].map(({ label, value, color }) => (
                <div key={label} style={{ ...styles.card, flex: "1 1 120px", borderTop: `2px solid ${color}`, marginBottom: 0 }}>
                  <div style={{ fontSize: 26, fontWeight: 700, color }}>{value}</div>
                  <div style={{ fontSize: 11, color: C.textLo, marginTop: 4, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</div>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: 4, marginBottom: 0, borderBottom: `1px solid ${C.border}` }}>
              {tabConfig.map(({ key, label, color }) => (
                <TabBtn
                  key={key} label={label} count={results[key]?.length || 0}
                  active={activeTab === key} color={color} onClick={() => setActiveTab(key)}
                />
              ))}
            </div>

            <div style={{ ...styles.card, borderRadius: "0 0 8px 8px", borderTop: "none", overflowX: "auto", marginBottom: 20 }}>
              {(results[activeTab] || []).length === 0 ? (
                <div style={{ padding: "40px 0", textAlign: "center", color: C.textLo, fontSize: 13 }}>
                  No results in this tab.
                </div>
              ) : (
                <table style={styles.table}>
                  <thead>
                    <tr>
                      {["Company", "Role", "AI Reasoning", "Confidence", "Service Line", "Seniority", "Trial", "Feedback"].map(h => (
                        <th key={h} style={styles.th}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(results[activeTab] || []).map((row, i) => (
                      <ResultRow
                        key={row.result_id || i}
                        row={row}
                        onThumbsUp={handleThumbsUp}
                        onThumbsDown={handleThumbsDown}
                        onEdit={handleEdit}
                        onUndo={handleUndo}
                        onToggleExempt={handleToggleExempt}
                        feedbackGiven={feedback}
                        exempt={!!exemptMap[row.result_id]}
                      />
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              {sendDone ? (
                <div style={{ color: C.green, fontSize: 14, fontWeight: 600 }}>
                  ✓ Done. Emails for final Viable leads sent to Outlook Drafts. Check your drafts folder.
                </div>
              ) : (
                <button
                  onClick={handleSubmitAndSend}
                  disabled={sending}
                  style={{ ...styles.runBtn, opacity: sending ? 0.6 : 1 }}
                >
                  {sending ? "Processing, please wait..." : "📧 Submit & Send"}
                </button>
              )}
              <button onClick={handleExport} style={styles.cancelBtn}>
                📥 Export to Excel
              </button>
              <button onClick={() => navigate("/")} style={styles.cancelBtn}>
                Back to Dashboard
              </button>
            </div>
            <div style={{ fontSize: 11, color: C.textLo, marginTop: 10, lineHeight: 1.5 }}>
              Your feedback sets the final verdict: marking a lead Not Viable suppresses its email; marking one Viable generates one.
              &nbsp;“TRIAL” rows still get an email but are excluded from the agent’s learning.
            </div>
          </>
        )}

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

const styles = {
  page: {
    minHeight: "100vh",
    background: C.bg,
    fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
    color: C.textHi,
  },
  content: {
    maxWidth: 1100,
    margin: "0 auto",
    padding: "32px 24px 64px",
  },
  pageHeader: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 28,
  },
  pageTitle: {
    margin: 0,
    fontSize: 22,
    fontWeight: 700,
    color: C.textHi,
    letterSpacing: "-0.02em",
  },
  card: {
    background: C.card,
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    padding: "20px 24px",
    marginBottom: 16,
  },
  dropZone: {
    border: "2px dashed",
    borderRadius: 8,
    padding: "48px 24px",
    textAlign: "center",
    cursor: "pointer",
    transition: "all 0.15s",
  },
  runBtn: {
    background: C.accentDim,
    border: `1px solid ${C.accent}`,
    color: C.accent,
    fontSize: 14,
    fontWeight: 600,
    padding: "10px 24px",
    borderRadius: 6,
    cursor: "pointer",
    letterSpacing: "0.01em",
  },
  newRunBtn: {
    background: "none",
    border: `1px solid ${C.border}`,
    color: C.textMid,
    fontSize: 13,
    fontWeight: 500,
    padding: "8px 16px",
    borderRadius: 6,
    cursor: "pointer",
  },
  cancelBtn: {
    background: "none",
    border: `1px solid ${C.border}`,
    color: C.textMid,
    fontSize: 13,
    fontWeight: 500,
    padding: "10px 20px",
    borderRadius: 6,
    cursor: "pointer",
  },
  errorBanner: {
    background: "#3A1515",
    border: `1px solid ${C.red}`,
    color: C.red,
    borderRadius: 6,
    padding: "10px 16px",
    fontSize: 13,
    marginBottom: 20,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 13,
  },
  th: {
    textAlign: "left",
    padding: "8px 12px",
    fontSize: 11,
    fontWeight: 700,
    color: C.textLo,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    borderBottom: `1px solid ${C.border}`,
    whiteSpace: "nowrap",
  },
  td: {
    padding: "10px 12px",
    color: C.textMid,
    fontSize: 13,
    verticalAlign: "top",
  },
  thumbBtn: {
    background: "none",
    border: `1px solid ${C.border}`,
    borderRadius: 4,
    padding: "3px 7px",
    cursor: "pointer",
    fontSize: 14,
  },
  miniBtn: {
    background: "none",
    border: `1px solid ${C.border}`,
    borderRadius: 4,
    padding: "1px 6px",
    cursor: "pointer",
    fontSize: 11,
    color: C.textMid,
  },
  modalOverlay: {
    position: "fixed",
    top: 0, left: 0, right: 0, bottom: 0,
    background: "rgba(0,0,0,0.7)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 200,
  },
  modal: {
    background: C.card,
    border: `1px solid ${C.border}`,
    borderRadius: 10,
    padding: "28px 32px",
    width: "100%",
    maxWidth: 440,
  },
  label: {
    display: "block",
    fontSize: 12,
    fontWeight: 600,
    color: C.textMid,
    marginBottom: 6,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
  },
  select: {
    width: "100%",
    padding: "8px 12px",
    background: C.bg,
    border: `1px solid ${C.border}`,
    borderRadius: 6,
    color: C.textHi,
    fontSize: 13,
  },
  textarea: {
    width: "100%",
    padding: "8px 12px",
    background: C.bg,
    border: `1px solid ${C.border}`,
    borderRadius: 6,
    color: C.textHi,
    fontSize: 13,
    resize: "vertical",
    fontFamily: "inherit",
    boxSizing: "border-box",
  },
  submitBtn: {
    background: C.accentDim,
    border: `1px solid ${C.accent}`,
    color: C.accent,
    fontSize: 13,
    fontWeight: 600,
    padding: "8px 20px",
    borderRadius: 6,
    cursor: "pointer",
  },
};