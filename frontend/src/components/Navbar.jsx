import React from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { COMPANY_NAME } from "../config";

const NAV_LINKS = [
  { label: "Dashboard",       path: "/" },
  { label: "Run Pipeline",    path: "/run" },
  { label: "History",         path: "/history" },
  { label: "Reference Files", path: "/reference-files" },
];

export default function Navbar() {
  const navigate  = useNavigate();
  const location  = useLocation();

  function handleLogout() {
    localStorage.removeItem("token");
    navigate("/login");
  }

  return (
    <nav style={styles.nav}>
      {/* Brand */}
      <div style={styles.brand} onClick={() => navigate("/")}>
        <span style={styles.brandIcon}>◈</span>
        <div>
          <div style={styles.brandName}>Lead Lens</div>
          <div style={styles.brandSub}>{COMPANY_NAME} Lead Intelligence</div>
        </div>
      </div>

      {/* Links */}
      <div style={styles.links}>
        {NAV_LINKS.map(({ label, path }) => {
          const active = location.pathname === path;
          return (
            <button
              key={path}
              onClick={() => navigate(path)}
              style={{
                ...styles.navBtn,
                ...(active ? styles.navBtnActive : {}),
              }}
            >
              {label}
              {active && <span style={styles.activeDot} />}
            </button>
          );
        })}
      </div>

      {/* Logout */}
      <button onClick={handleLogout} style={styles.logoutBtn}>
        Sign out
      </button>
    </nav>
  );
}

const styles = {
  nav: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "0 32px",
    height: 56,
    background: "#0F1923",
    borderBottom: "1px solid #1E2D3D",
    position: "sticky",
    top: 0,
    zIndex: 100,
    gap: 24,
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    cursor: "pointer",
    flexShrink: 0,
  },
  brandIcon: {
    fontSize: 22,
    color: "#4FC3F7",
    lineHeight: 1,
  },
  brandName: {
    fontSize: 15,
    fontWeight: 700,
    color: "#E8F0F8",
    letterSpacing: "0.02em",
    lineHeight: 1.2,
  },
  brandSub: {
    fontSize: 10,
    color: "#5B7A99",
    letterSpacing: "0.06em",
    textTransform: "uppercase",
  },
  links: {
    display: "flex",
    alignItems: "center",
    gap: 4,
    flex: 1,
    justifyContent: "center",
  },
  navBtn: {
    position: "relative",
    background: "none",
    border: "none",
    cursor: "pointer",
    color: "#7A9AB5",
    fontSize: 13,
    fontWeight: 500,
    padding: "6px 16px",
    borderRadius: 6,
    letterSpacing: "0.01em",
    transition: "color 0.15s, background 0.15s",
  },
  navBtnActive: {
    color: "#E8F0F8",
    background: "#1A2733",
  },
  activeDot: {
    position: "absolute",
    bottom: -1,
    left: "50%",
    transform: "translateX(-50%)",
    width: 4,
    height: 4,
    borderRadius: "50%",
    background: "#4FC3F7",
  },
  logoutBtn: {
    background: "none",
    border: "1px solid #1E2D3D",
    cursor: "pointer",
    color: "#5B7A99",
    fontSize: 12,
    padding: "5px 14px",
    borderRadius: 6,
    letterSpacing: "0.02em",
    flexShrink: 0,
    transition: "color 0.15s, border-color 0.15s",
  },
};