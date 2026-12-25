// Settings for the Lead Lens website.
// Defaults work on a laptop. To change them, create a file named ".env.local" in the
// "frontend" folder (it is never uploaded to GitHub) with lines like:
//   REACT_APP_COMPANY_NAME=Your Company
//   REACT_APP_API_URL=https://your-server.example.com/api
// then restart "npm start" (or rebuild with "npm run build").

export const API = (process.env.REACT_APP_API_URL || "http://localhost:8000/api").replace(/\/+$/, "");

export const COMPANY_NAME = process.env.REACT_APP_COMPANY_NAME || "Company XYZ";
