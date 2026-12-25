import { useState, useEffect, useRef } from "react";
import axios from "axios";
import Navbar from "../components/Navbar";

import { API, COMPANY_NAME } from "../config";

const C = {
  bg:        "#0B1622",
  surface:   "#0F1923",
  card:      "#131F2D",
  border:    "#1E2D3D",
  accent:    "#4FC3F7",
  accentDim: "#1A4A6B",
  green:     "#4CAF50",
  greenDim:  "#1B3A1F",
  amber:     "#FFC107",
  red:       "#EF5350",
  textHi:    "#E8F0F8",
  textMid:   "#7A9AB5",
  textLo:    "#3D5A73",
};

const FILE_TYPES = [
  {
    key: "excluded_companies",
    label: "Excluded Companies",
    filename: "excluded_companies.xlsx",
    description: "Companies that should be automatically excluded from pipeline results.",
  },
  {
    key: "service_line_keywords",
    label: "Service Line Keywords",
    filename: "service_line_keywords.xlsx",
    description: `Keywords used to match job titles to ${COMPANY_NAME} service lines.`,
  },
  {
    key: "service_offerings",
    label: "Service Offerings",
    filename: "service_offerings.xlsx",
    description: "Descriptions of each service offering used in outreach email drafts.",
  },
];

function FileCard({ fileType, token }) {
  const [lastUploaded, setLastUploaded] = useState(null);
  const [loadingInfo, setLoadingInfo]   = useState(true);
  const [uploading, setUploading]       = useState(false);
  const [dragOver, setDragOver]         = useState(false);
  const [successMsg, setSuccessMsg]     = useState("");
  const [errorMsg, setErrorMsg]         = useState("");
  const inputRef                        = useRef(null);

  useEffect(() => {
    fetchInfo();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fetchInfo() {
    setLoadingInfo(true);
    try {
      const res = await axios.get(`${API}/files/info/${fileType.key}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setLastUploaded(res.data.uploaded_at);
    } catch {
      setLastUploaded(null);
    } finally {
      setLoadingInfo(false);
    }
  }

  async function handleUpload(file) {
    if (!file) return;
    if (!file.name.endsWith(".xlsx")) {
      setErrorMsg("Only .xlsx files are accepted.");
      return;
    }
    setErrorMsg("");
    setSuccessMsg("");
    setUploading(true);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("file_type", fileType.key);

    try {
      await axios.post(`${API}/files/upload`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "multipart/form-data",
        },
      });
      setSuccessMsg("File uploaded successfully.");
      await fetchInfo();
    } catch (e) {
      const detail = e?.response?.data?.detail || "Upload failed. Please try again.";
      setErrorMsg(detail);
    } finally {
      setUploading(false);
    }
  }

  function onInputChange(e) {
    const file = e.target.files?.[0];
    if (file) handleUpload(file);
    e.target.value = "";
  }

  function onDrop(e) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleUpload(file);
  }

  function formatDate(iso) {
    if (!iso) return "Never uploaded";
    let t = String(iso).trim();
    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(t) && !/(Z|[+-]\d{2}:?\d{2})$/i.test(t)) t = t.replace(" ", "T") + "Z";
    const d = new Date(t);
    return d.toLocaleString("en-GB", {
      day: "2-digit", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit",
    });
  }

  const dropStyle = {
    ...styles.dropZone,
    ...(dragOver ? styles.dropZoneActive : {}),
    ...(uploading ? styles.dropZoneDisabled : {}),
  };

  return (
    <div style={styles.card}>
      <div style={styles.cardHeader}>
        <div>
          <div style={styles.cardTitle}>{fileType.label}</div>
          <div style={styles.cardFilename}>{fileType.filename}</div>
        </div>
        <div style={styles.lastUploadedBadge}>
          {loadingInfo ? (
            <span style={{ color: C.textLo, fontSize: 12 }}>Loading…</span>
          ) : (
            <>
              <span style={styles.badgeDot(lastUploaded)} />
              <span style={styles.badgeText(lastUploaded)}>
                {lastUploaded ? formatDate(lastUploaded) : "Never uploaded"}
              </span>
            </>
          )}
        </div>
      </div>

      <p style={styles.cardDesc}>{fileType.description}</p>

      <div
        style={dropStyle}
        onDragOver={(e) => { e.preventDefault(); if (!uploading) setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={uploading ? (e) => e.preventDefault() : onDrop}
        onClick={() => !uploading && inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === "Enter" && !uploading && inputRef.current?.click()}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx"
          style={{ display: "none" }}
          onChange={onInputChange}
        />
        {uploading ? (
          <span style={styles.dropText}>Uploading…</span>
        ) : (
          <>
            <span style={styles.dropIcon}>⬆</span>
            <span style={styles.dropText}>
              {dragOver ? "Drop to upload" : "Drag & drop or click to replace file"}
            </span>
            <span style={styles.dropHint}>.xlsx only</span>
          </>
        )}
      </div>

      {successMsg && <p style={styles.success}>{successMsg}</p>}
      {errorMsg   && <p style={styles.error}>{errorMsg}</p>}
    </div>
  );
}

export default function ReferenceFiles() {
  const token = localStorage.getItem("token");

  return (
    <div style={styles.page}>
      <Navbar />
      <div style={styles.content}>
        <div style={styles.pageHeader}>
          <h1 style={styles.pageTitle}>Reference Files</h1>
          <p style={styles.pageSubtitle}>
            Manage the lookup files used by the Lead Lens pipeline. Uploading a new
            version overwrites the existing file in the LAND AGENT folder.
          </p>
        </div>

        <div style={styles.grid}>
          {FILE_TYPES.map((ft) => (
            <FileCard key={ft.key} fileType={ft} token={token} />
          ))}
        </div>
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    backgroundColor: C.bg,
    fontFamily: "Inter, Arial, sans-serif",
  },
  content: {
    maxWidth: 900,
    margin: "0 auto",
    padding: "40px 24px",
  },
  pageHeader: {
    marginBottom: 36,
  },
  pageTitle: {
    fontSize: 26,
    fontWeight: 700,
    color: C.textHi,
    margin: "0 0 8px 0",
  },
  pageSubtitle: {
    fontSize: 14,
    color: C.textMid,
    margin: 0,
    lineHeight: 1.6,
  },
  grid: {
    display: "flex",
    flexDirection: "column",
    gap: 20,
  },
  card: {
    backgroundColor: C.card,
    border: `1px solid ${C.border}`,
    borderRadius: 12,
    padding: "28px 28px 20px 28px",
  },
  cardHeader: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
    marginBottom: 8,
    flexWrap: "wrap",
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: 600,
    color: C.textHi,
    marginBottom: 3,
  },
  cardFilename: {
    fontSize: 12,
    color: C.textLo,
    fontFamily: "monospace",
  },
  lastUploadedBadge: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
  },
  badgeDot: (hasDate) => ({
    width: 7,
    height: 7,
    borderRadius: "50%",
    backgroundColor: hasDate ? C.green : C.textLo,
    flexShrink: 0,
  }),
  badgeText: (hasDate) => ({
    fontSize: 12,
    color: hasDate ? C.green : C.textLo,
    whiteSpace: "nowrap",
  }),
  cardDesc: {
    fontSize: 13,
    color: C.textMid,
    margin: "0 0 18px 0",
    lineHeight: 1.55,
  },
  dropZone: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    padding: "22px 20px",
    border: `1.5px dashed ${C.border}`,
    borderRadius: 8,
    cursor: "pointer",
    transition: "border-color 0.15s, background 0.15s",
    backgroundColor: C.bg,
    userSelect: "none",
  },
  dropZoneActive: {
    borderColor: C.accent,
    backgroundColor: "#0D1F30",
  },
  dropZoneDisabled: {
    cursor: "not-allowed",
    opacity: 0.6,
  },
  dropIcon: {
    fontSize: 20,
    color: C.accent,
  },
  dropText: {
    fontSize: 13,
    color: C.textMid,
  },
  dropHint: {
    fontSize: 11,
    color: C.textLo,
  },
  success: {
    marginTop: 10,
    fontSize: 13,
    color: C.green,
    margin: "10px 0 0 0",
  },
  error: {
    marginTop: 10,
    fontSize: 13,
    color: C.red,
    margin: "10px 0 0 0",
  },
};
