import axios from "axios";
import { appPath } from "../utils/base.js";

export const TOKEN_KEY = "ta_token";
// Which company the person is working in. Missing or "main" is the Main profile, which shows everything.
export const COMPANY_KEY = "ta_company";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  timeout: 15000,
});

// Send the login token with every request.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  const company = localStorage.getItem(COMPANY_KEY);
  if (company && company !== "main") config.headers["X-Company"] = company;
  return config;
});

// If the token is rejected, clear it and go to the login page.
api.interceptors.response.use(
  (res) => res,
  (err) => {
    const isAuthForm = /\/auth\/(login|register)$/.test(err.config?.url || "");
    if (err.response?.status === 401 && !isAuthForm) {
      localStorage.removeItem(TOKEN_KEY);
      if (window.location.pathname !== appPath("/login")) window.location.assign(appPath("/login"));
    }
    // The chosen company was deleted (maybe on another device): fall back to the Main profile.
    if (err.response?.status === 404 && err.response?.data?.error?.code === "COMPANY_NOT_FOUND") {
      localStorage.removeItem(COMPANY_KEY);
      window.location.assign(appPath("/"));
    }
    return Promise.reject(err);
  }
);

// Readable message from an API error.
export const errorMessage = (err) =>
  err.response?.data?.error?.message || (err.request ? "Cannot reach the server" : err.message);

export default api;
