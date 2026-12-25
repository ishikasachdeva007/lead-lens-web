import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import {
  BarChart, Bar, LineChart, Line,
  XAxis, YAxis, Tooltip, ResponsiveContainer,
  Cell, CartesianGrid,
} from "recharts";
import Navbar from "../components/Navbar";

import { API } from "../config";

// ── Colour tokens ─────────────────────────────────────────────────────────
const C = {
  bg:         "#0B1622",
  surface:    "#0F1923",
  card:       "#131F2D",
  border:     "#1E2D3D",
  accent:     "#4FC3F7",
  accentDim:  "#1A4A6B",
  green:      "#4CAF50",
  amber:      "#FFC107",
  red:        "#EF5350",
  textHi:     "#E8F0F8",
  textMid:    "#7A9AB5",
  textLo:     "#3D5A73",
  viable:     "#4FC3F7",
  review:     "#FFC107",
  notViable:  "#546E7A",
  rис:        "#7E57C2",
  cfo:        "#26A69A",
  dig:        "#42A5F5",
  pss:        "#EC407A",
};

const SL_COLORS = { RIS: "#7E57C2", CFO: "#26A69A", DIG: "#42A5F5", PSS: "#EC407A" };
const SEN_COLORS = {
  Junior: "#78909C", Mid: "#42A5F5",
  Senior: "#7E57C2", Executive: "#4FC3F7",
};

// ── Small helpers ─────────────────────────────────────────────────────────
function pct(n) {
  return n != null ? `${n}%` : "—";
}

function reviewColor(status) {
  if (status === "green") return C.green;
  if (status === "amber") return C.amber;
  if (status === "red")   return C.red;
  return C.textMid;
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
  try { return parseServerDate(str).toLocaleString("en-GB", { day:"2-digit", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit" }); }
  catch { return str; }
}

function fmtDateShort(str) {
  if (!str) return "";
  try { return parseServerDate(str).toLocaleDateString("en-GB", { day:"2-digit", month:"short" }); }
  catch { return str.slice(0,10); }
}

// ── Stat card ─────────────────────────────────────────────────────────────
function StatCard({ label, value, sub, subColor, highlight }) {
  return (
    <div style={{
      ...styles.card,
      borderTop: highlight ? `2px solid ${highlight}` : `2px solid ${C.border}`,
      flex: "1 1 120px",
      minWidth: 110,
    }}>
      <div style={{ fontSize: 28, fontWeight: 700, color: highlight || C.textHi, lineHeight: 1.1 }}>
        {value ?? "—"}
      </div>
      {sub != null && (
        <div style={{ fontSize: 13, fontWeight: 600, color: subColor || C.textMid, marginTop: 2 }}>
          {sub}
        </div>
      )}
      <div style={{ fontSize: 11, color: C.textLo, marginTop: 6, textTransform: "uppercase", letterSpacing: "0.07em" }}>
        {label}
      </div>
    </div>
  );
}

// ── Section heading ───────────────────────────────────────────────────────
function SectionHead({ title, sub }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: C.textHi, letterSpacing: "0.04em", textTransform: "uppercase" }}>
        {title}
      </div>
      {sub && <div style={{ fontSize: 12, color: C.textMid, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

// ── Chart card wrapper ────────────────────────────────────────────────────
function ChartCard({ title, children, flex = "1 1 340px" }) {
  return (
    <div style={{ ...styles.card, flex, minWidth: 280, padding: "20px 20px 12px" }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: C.textMid, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 16 }}>
        {title}
      </div>
      {children}
    </div>
  );
}

// ── Custom tooltip ────────────────────────────────────────────────────────
function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 6, padding: "8px 12px", fontSize: 12 }}>
      <div style={{ color: C.textMid, marginBottom: 4 }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color || C.accent }}>
          {p.name}: <strong>{p.value}</strong>
        </div>
      ))}
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────
function EmptyState({ message }) {
  return (
    <div style={{ textAlign: "center", padding: "40px 0", color: C.textLo }}>
      <div style={{ fontSize: 28, marginBottom: 8 }}>◈</div>
      <div style={{ fontSize: 13 }}>{message}</div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════════════
export default function Dashboard() {
  const navigate = useNavigate();
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState("");

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) { navigate("/login"); return; }

    axios.get(`${API}/dashboard/metrics`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    .then(r => { setData(r.data); setLoading(false); })
    .catch(err => {
      if (err.response?.status === 401) { navigate("/login"); return; }
      setError("Could not load dashboard data. Is the backend running?");
      setLoading(false);
    });
  }, [navigate]);

  if (loading) return (
    <div style={styles.page}>
      <Navbar />
      <div style={styles.center}>
        <div style={{ color: C.textMid, fontSize: 14 }}>Loading dashboard…</div>
      </div>
    </div>
  );

  if (error) return (
    <div style={styles.page}>
      <Navbar />
      <div style={styles.center}>
        <div style={{ color: C.red, fontSize: 14 }}>{error}</div>
      </div>
    </div>
  );

  const {
    latest_run, cards, service_line_breakdown, seniority_breakdown,
    draft_type_split, accuracy, top_leads, trend_data, run_history,
    self_learning,
  } = data;

  const hasRun = !!latest_run;

  return (
    <div style={styles.page}>
      <Navbar />

      <div style={styles.content}>

        {/* ── Page header ─────────────────────────────────────────── */}
        <div style={styles.pageHeader}>
          <div>
            <h1 style={styles.pageTitle}>Dashboard</h1>
            {latest_run && (
              <div style={{ fontSize: 12, color: C.textLo, marginTop: 2 }}>
                Last run: {fmtDate(latest_run.run_date)}
              </div>
            )}
          </div>
          <button
            style={styles.runBtn}
            onClick={() => navigate("/run")}
          >
            + New Run
          </button>
        </div>

        {/* ── No runs yet ─────────────────────────────────────────── */}
        {!hasRun && (
          <div style={styles.card}>
            <EmptyState message="No runs yet. Upload a job posts file to get started." />
            <div style={{ textAlign: "center", paddingBottom: 24 }}>
              <button style={styles.runBtn} onClick={() => navigate("/run")}>
                Run Pipeline
              </button>
            </div>
          </div>
        )}

        {/* ── Section 1: Run summary cards ────────────────────────── */}
        {hasRun && (
          <>
            <SectionHead title="Run Summary" sub={`${cards.total_jds} JDs processed`} />
            <div style={styles.cardRow}>
              <StatCard
                label="Total JDs"
                value={cards.total_jds}
                highlight={C.accent}
              />
              <StatCard
                label="Viable"
                value={cards.viable}
                sub={pct(cards.viable_pct)}
                subColor={C.viable}
                highlight={C.viable}
              />
              <StatCard
                label="Review Required"
                value={cards.review}
                sub={pct(cards.review_pct)}
                subColor={reviewColor(cards.review_status)}
                highlight={reviewColor(cards.review_status)}
              />
              <StatCard
                label="Not Viable"
                value={cards.not_viable}
                sub={pct(cards.nv_pct)}
                subColor={C.textMid}
              />
              <StatCard
                label="Hard Excluded"
                value={cards.exclusions}
              />
              <StatCard
                label="Short JDs"
                value={cards.short_jds}
                subColor={C.amber}
              />
              <StatCard
                label="Emails Queued"
                value={cards.emails_queued}
                highlight={C.green}
              />
              <StatCard
                label="Run Time"
                value={cards.processing_secs ? `${cards.processing_secs}s` : "—"}
              />
            </div>

            {/* Review % band legend */}
            <div style={{ display: "flex", gap: 16, marginBottom: 28, marginTop: -4 }}>
              {[
                { label: "< 15% review = on target", color: C.green },
                { label: "15–20% = borderline",      color: C.amber },
                { label: "> 20% = needs attention",   color: C.red  },
              ].map(({ label, color }) => (
                <div key={label} style={{ display: "flex", alignItems: "center", gap: 5 }}>
                  <div style={{ width: 8, height: 8, borderRadius: "50%", background: color }} />
                  <span style={{ fontSize: 11, color: C.textLo }}>{label}</span>
                </div>
              ))}
            </div>
          </>
        )}

        {/* ── Section 2: Lead quality charts ──────────────────────── */}
        {hasRun && (
          <>
            <SectionHead title="Lead Quality" />
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 28 }}>

              {/* Service line bar */}
              <ChartCard title="Service Line Breakdown">
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={service_line_breakdown} barSize={32} margin={{ top: 0, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: C.textMid, fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: C.textLo, fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="count" name="Viable leads" radius={[3, 3, 0, 0]}>
                      {service_line_breakdown.map((entry) => (
                        <Cell key={entry.name} fill={SL_COLORS[entry.name] || C.accent} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              {/* Seniority bar */}
              <ChartCard title="Seniority Breakdown">
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={seniority_breakdown} barSize={32} margin={{ top: 0, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: C.textMid, fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: C.textLo, fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="count" name="Viable leads" radius={[3, 3, 0, 0]}>
                      {seniority_breakdown.map((entry) => (
                        <Cell key={entry.name} fill={SEN_COLORS[entry.name] || C.accent} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              {/* Draft type split */}
              <ChartCard title="Email Draft Type" flex="0 1 200px">
                <div style={{ display: "flex", flexDirection: "column", gap: 16, paddingTop: 12 }}>
                  {[
                    { label: "Draft 1 — Senior", value: draft_type_split.senior_draft1, color: C.viable },
                    { label: "Draft 2 — Junior / Mid", value: draft_type_split.junior_draft2, color: C.accentDim },
                  ].map(({ label, value, color }) => (
                    <div key={label}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                        <span style={{ fontSize: 11, color: C.textMid }}>{label}</span>
                        <span style={{ fontSize: 18, fontWeight: 700, color }}>{value}</span>
                      </div>
                      <div style={{ height: 4, background: C.border, borderRadius: 2 }}>
                        <div style={{
                          height: "100%", borderRadius: 2, background: color,
                          width: (draft_type_split.senior_draft1 + draft_type_split.junior_draft2) > 0
                            ? `${value / (draft_type_split.senior_draft1 + draft_type_split.junior_draft2) * 100}%`
                            : "0%",
                        }} />
                      </div>
                    </div>
                  ))}
                </div>
              </ChartCard>

            </div>
          </>
        )}

        {/* ── Section 3: Accuracy (post-feedback only) ──────────── */}
        {hasRun && accuracy && (
          <>
            <SectionHead
              title="Accuracy (This Run)"
              sub="Calculated from submitted feedback"
            />
            <div style={{ ...styles.cardRow, marginBottom: 28 }}>
              <StatCard label="Correction Rate"       value={pct(accuracy.correction_rate)} />
              <StatCard label="False Positive Rate"   value={pct(accuracy.false_positive_rate)} highlight={accuracy.false_positive_rate > 10 ? C.amber : undefined} />
              <StatCard label="False Negative Rate"   value={pct(accuracy.false_negative_rate)} />
              <StatCard label="Review Conversion"     value={pct(accuracy.review_conversion_rate)} highlight={C.green} />
            </div>
          </>
        )}

        {/* ── Section 4: Top leads table ────────────────────────── */}
        {hasRun && top_leads?.length > 0 && (
          <>
            <SectionHead title="Top Viable Leads" sub="Ranked by AI viability score" />
            <div style={{ ...styles.card, marginBottom: 28, overflowX: "auto" }}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    {["#", "Company", "Role", "Score", "Service Line", "Seniority"].map(h => (
                      <th key={h} style={styles.th}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {top_leads.map((lead, i) => (
                    <tr key={i} style={{ borderBottom: `1px solid ${C.border}` }}>
                      <td style={{ ...styles.td, color: C.textLo, width: 28 }}>{i + 1}</td>
                      <td style={{ ...styles.td, color: C.textHi, fontWeight: 600 }}>{lead.company_name}</td>
                      <td style={{ ...styles.td, color: C.textMid }}>{lead.job_title}</td>
                      <td style={{ ...styles.td, textAlign: "right" }}>
                        <span style={{
                          display: "inline-block",
                          background: C.accentDim,
                          color: C.accent,
                          borderRadius: 4,
                          padding: "2px 8px",
                          fontSize: 12,
                          fontWeight: 700,
                        }}>
                          {parseFloat(lead.ai_viability_score || 0).toFixed(2)}
                        </span>
                      </td>
                      <td style={{ ...styles.td }}>
                        <span style={{
                          display: "inline-block",
                          background: SL_COLORS[lead.ai_best_service_line] + "33",
                          color: SL_COLORS[lead.ai_best_service_line] || C.textMid,
                          borderRadius: 4,
                          padding: "2px 8px",
                          fontSize: 11,
                          fontWeight: 600,
                        }}>
                          {lead.ai_best_service_line || "—"}
                        </span>
                      </td>
                      <td style={{ ...styles.td, color: C.textMid, fontSize: 12 }}>{lead.seniority_tier || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* ── Section 5: Historical trend charts ────────────────── */}
        {trend_data?.length > 1 && (
          <>
            <SectionHead title="Historical Trends" />
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 28 }}>

              <ChartCard title="Viable Leads per Run">
                <ResponsiveContainer width="100%" height={160}>
                  <LineChart data={trend_data} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={C.border} />
                    <XAxis dataKey="run_date" tick={{ fill: C.textLo, fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={fmtDateShort} />
                    <YAxis tick={{ fill: C.textLo, fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Line type="monotone" dataKey="viable" name="Viable" stroke={C.viable} strokeWidth={2} dot={{ r: 3, fill: C.viable }} activeDot={{ r: 5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard title="Review % per Run">
                <ResponsiveContainer width="100%" height={160}>
                  <LineChart data={trend_data} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={C.border} />
                    <XAxis dataKey="run_date" tick={{ fill: C.textLo, fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={fmtDateShort} />
                    <YAxis tick={{ fill: C.textLo, fontSize: 10 }} axisLine={false} tickLine={false} unit="%" />
                    <Tooltip content={<CustomTooltip />} />
                    <Line type="monotone" dataKey="review_pct" name="Review %" stroke={C.amber} strokeWidth={2} dot={{ r: 3, fill: C.amber }} activeDot={{ r: 5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>

            </div>
          </>
        )}

        {/* ── Section 6: Self-learning health ───────────────────── */}
        <SectionHead title="Self-Learning Health" sub="examples.json + rule set status" />
        <div style={{ ...styles.card, marginBottom: 28 }}>
          <div style={{ display: "flex", gap: 32, flexWrap: "wrap" }}>
            {[
              { label: "Total Examples",     value: self_learning.examples.total },
              { label: "Viable Examples",    value: self_learning.examples.viable,    color: C.viable },
              { label: "Review Examples",    value: self_learning.examples.review,    color: C.amber },
              { label: "Not Viable Examples",value: self_learning.examples.not_viable, color: C.textMid },
              { label: "Rules in _RULES",    value: self_learning.rules_count,        color: C.accent },
            ].map(({ label, value, color }) => (
              <div key={label} style={{ minWidth: 120 }}>
                <div style={{ fontSize: 24, fontWeight: 700, color: color || C.textHi }}>{value}</div>
                <div style={{ fontSize: 11, color: C.textLo, marginTop: 4, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 16, padding: "12px 16px", background: C.bg, borderRadius: 6, border: `1px solid ${C.border}` }}>
            <div style={{ fontSize: 11, color: C.textLo }}>
              Cap: 150 examples. Currently at <strong style={{ color: self_learning.examples.total >= 150 ? C.amber : C.green }}>{self_learning.examples.total}</strong> / 150.
              {self_learning.examples.total >= 150
                ? " At the cap: new corrections strengthen existing examples or are flagged for review. Nothing is deleted."
                : " Within healthy range."}
            </div>
          </div>
        </div>

        {/* ── Section 7: Run history table ──────────────────────── */}
        {run_history?.length > 0 && (
          <>
            <SectionHead title="Run History" sub="Click any row to view full results" />
            <div style={{ ...styles.card, overflowX: "auto", marginBottom: 40 }}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    {["Date", "Total", "Viable", "Review", "Review %", "Not Viable", "Exclusions", "Emails", "Correction Rate", "Status"].map(h => (
                      <th key={h} style={styles.th}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {run_history.map((run, i) => {
                    const isLatest = latest_run && run.run_id === latest_run.run_id;
                    return (
                      <tr
                        key={run.run_id}
                        style={{
                          borderBottom: `1px solid ${C.border}`,
                          cursor: "pointer",
                          background: isLatest ? "#0F2030" : "transparent",
                          transition: "background 0.12s",
                        }}
                        onClick={() => navigate(`/history/${run.run_id}`)}
                        onMouseEnter={e => e.currentTarget.style.background = "#111C28"}
                        onMouseLeave={e => e.currentTarget.style.background = isLatest ? "#0F2030" : "transparent"}
                      >
                        <td style={{ ...styles.td, color: C.textHi, whiteSpace: "nowrap" }}>{fmtDate(run.run_date)}</td>
                        <td style={{ ...styles.td, textAlign: "right" }}>{run.total_jds}</td>
                        <td style={{ ...styles.td, textAlign: "right", color: C.viable, fontWeight: 600 }}>{run.viable}</td>
                        <td style={{ ...styles.td, textAlign: "right" }}>{run.review}</td>
                        <td style={{ ...styles.td, textAlign: "right" }}>
                          <span style={{ color: reviewColor(run.review_pct < 15 ? "green" : run.review_pct <= 20 ? "amber" : "red") }}>
                            {pct(run.review_pct)}
                          </span>
                        </td>
                        <td style={{ ...styles.td, textAlign: "right", color: C.textLo }}>{run.not_viable}</td>
                        <td style={{ ...styles.td, textAlign: "right", color: C.textLo }}>{run.exclusions}</td>
                        <td style={{ ...styles.td, textAlign: "right", color: C.green }}>{run.emails_sent}</td>
                        <td style={{ ...styles.td, textAlign: "right", color: run.correction_rate != null ? C.textMid : C.textLo }}>
                          {run.correction_rate != null ? pct(run.correction_rate) : "No feedback"}
                        </td>
                        <td style={{ ...styles.td }}>
                          <span style={{
                            display: "inline-block",
                            padding: "2px 8px",
                            borderRadius: 4,
                            fontSize: 11,
                            fontWeight: 600,
                            background: run.status === "complete" ? "#1A3A1A" : "#3A2A10",
                            color: run.status === "complete" ? C.green : C.amber,
                          }}>
                            {run.status || "—"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

      </div>
    </div>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────
const styles = {
  page: {
    minHeight: "100vh",
    background: C.bg,
    fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
    color: C.textHi,
  },
  content: {
    maxWidth: 1200,
    margin: "0 auto",
    padding: "32px 24px 64px",
  },
  center: {
    display: "flex", alignItems: "center", justifyContent: "center",
    height: "calc(100vh - 56px)",
  },
  pageHeader: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 32,
  },
  pageTitle: {
    margin: 0,
    fontSize: 22,
    fontWeight: 700,
    color: C.textHi,
    letterSpacing: "-0.02em",
  },
  runBtn: {
    background: C.accentDim,
    border: `1px solid ${C.accent}`,
    color: C.accent,
    fontSize: 13,
    fontWeight: 600,
    padding: "8px 18px",
    borderRadius: 6,
    cursor: "pointer",
    letterSpacing: "0.01em",
  },
  card: {
    background: C.card,
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    padding: "16px 20px",
  },
  cardRow: {
    display: "flex",
    gap: 12,
    flexWrap: "wrap",
    marginBottom: 12,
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
  },
};