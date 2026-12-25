import React, { useState } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import axios from "axios";
import { useEffect, useRef } from "react";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import RunPipeline from "./pages/RunPipeline";
import History from "./pages/History";
import ReferenceFiles from "./pages/ReferenceFiles";

import { API } from "./config";

function PrivateRoute({ children }) {
  const token = localStorage.getItem("token");
  return token ? children : <Navigate to="/login" replace />;
}

function PipelineBanner({ runId, onComplete }) {
  const [progress, setProgress] = useState(null);
  const pollRef = useRef(null);
  const token = localStorage.getItem("token");

  useEffect(() => {
    if (!runId || !token) return;

    pollRef.current = setInterval(async () => {
      try {
        const res = await axios.get(`${API}/pipeline/progress/${runId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setProgress(res.data);
        if (res.data.status === "complete" || res.data.status === "error") {
          clearInterval(pollRef.current);
          if (onComplete) onComplete(res.data.status);
        }
      } catch (e) {
        clearInterval(pollRef.current);
      }
    }, 2000);

    return () => clearInterval(pollRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, token]);

  if (!progress || progress.status === "complete" || progress.status === "error") return null;

  const pct = progress.total > 0
    ? Math.round((progress.current / progress.total) * 100)
    : 0;

  return (
    <div style={{
      position: "fixed",
      bottom: 0,
      left: 0,
      right: 0,
      background: "#0F1923",
      borderTop: "1px solid #1E2D3D",
      padding: "10px 24px",
      display: "flex",
      alignItems: "center",
      gap: 16,
      zIndex: 999,
    }}>
      <div style={{ fontSize: 12, color: "#4FC3F7", fontWeight: 600, whiteSpace: "nowrap" }}>
        ⚡ Pipeline running
      </div>
      <div style={{ flex: 1, height: 4, background: "#1E2D3D", borderRadius: 2, overflow: "hidden" }}>
        <div style={{
          height: "100%",
          width: `${pct}%`,
          background: "#4FC3F7",
          borderRadius: 2,
          transition: "width 0.3s ease",
        }} />
      </div>
      <div style={{ fontSize: 12, color: "#7A9AB5", whiteSpace: "nowrap" }}>
        {progress.current_company || "Processing..."}
      </div>
      <div style={{ fontSize: 12, color: "#3D5A73", whiteSpace: "nowrap" }}>
        {pct}%
      </div>
    </div>
  );
}

export default function App() {
  const [activePipelineRunId, setActivePipelineRunId] = useState(() => {
    const saved = localStorage.getItem("current_run_id");
    return saved ? parseInt(saved) : null;
  });

  return (
    <Router>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
        <Route
          path="/run"
          element={
            <PrivateRoute>
              <RunPipeline onPipelineStart={setActivePipelineRunId} />
            </PrivateRoute>
          }
        />
        <Route path="/history" element={<PrivateRoute><History /></PrivateRoute>} />
        <Route path="/history/:run_id" element={<PrivateRoute><History /></PrivateRoute>} />
        <Route path="/reference-files" element={<PrivateRoute><ReferenceFiles /></PrivateRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      {activePipelineRunId && (
        <PipelineBanner
          runId={activePipelineRunId}
          onComplete={(status) => {
            if (status === "complete" || status === "error") {
              setActivePipelineRunId(null);
            }
          }}
        />
      )}
    </Router>
  );
}