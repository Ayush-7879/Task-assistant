// The app can live in a sub-folder (for example https://intechgenius.in/tools/tasktracker/).
// BASE always ends with "/". appPath("/login") gives the full path to use with window.location.
export const BASE = import.meta.env.BASE_URL || "/";
export const appPath = (p = "/") => BASE.replace(/\/$/, "") + (p.startsWith("/") ? p : "/" + p);
