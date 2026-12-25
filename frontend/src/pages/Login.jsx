import { useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { API, COMPANY_NAME } from "../config";

export default function Login() {
  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [error, setError]       = useState("");
  const [loading, setLoading]   = useState(false);
  const navigate                = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await axios.post(`${API}/auth/login`, {
        email,
        password,
      });
      localStorage.setItem("token", res.data.token);
      navigate("/");
    } catch (err) {
      setError("Invalid email or password");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <h1 style={styles.title}>Lead Lens</h1>
        <p style={styles.subtitle}>{COMPANY_NAME} Lead Intelligence</p>

        <form onSubmit={handleSubmit} style={styles.form}>
          <div style={styles.field}>
            <label style={styles.label}>Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={styles.input}
              placeholder="admin@example.com"
              required
            />
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={styles.input}
              placeholder="Enter password"
              required
            />
          </div>

          {error && <p style={styles.error}>{error}</p>}

          <button
            type="submit"
            style={loading ? styles.buttonDisabled : styles.button}
            disabled={loading}
          >
            {loading ? "Logging in..." : "Login"}
          </button>
        </form>
      </div>
    </div>
  );
}

const styles = {
  container: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0B1622",
    fontFamily: "Inter, Arial, sans-serif",
  },
  card: {
    backgroundColor: "#131F2D",
    padding: "48px 40px",
    borderRadius: "12px",
    border: "1px solid #1E2D3D",
    width: "100%",
    maxWidth: "400px",
  },
  title: {
    fontSize: "28px",
    fontWeight: "700",
    color: "#E8F0F8",
    margin: "0 0 4px 0",
    textAlign: "center",
  },
  subtitle: {
    fontSize: "14px",
    color: "#5B7A99",
    textAlign: "center",
    margin: "0 0 32px 0",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "20px",
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  },
  label: {
    fontSize: "14px",
    fontWeight: "500",
    color: "#7A9AB5",
  },
  input: {
    padding: "10px 14px",
    borderRadius: "8px",
    border: "1px solid #1E2D3D",
    fontSize: "14px",
    outline: "none",
    color: "#E8F0F8",
    backgroundColor: "#0B1622",
  },
  button: {
    padding: "12px",
    backgroundColor: "#1A4A6B",
    color: "#4FC3F7",
    border: "1px solid #4FC3F7",
    borderRadius: "8px",
    fontSize: "15px",
    fontWeight: "600",
    cursor: "pointer",
    marginTop: "8px",
  },
  buttonDisabled: {
    padding: "12px",
    backgroundColor: "#1E2D3D",
    color: "#5B7A99",
    border: "1px solid #1E2D3D",
    borderRadius: "8px",
    fontSize: "15px",
    fontWeight: "600",
    cursor: "not-allowed",
    marginTop: "8px",
  },
  error: {
    color: "#EF5350",
    fontSize: "13px",
    textAlign: "center",
    margin: "0",
  },
};