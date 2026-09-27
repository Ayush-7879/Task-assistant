import jwt from "jsonwebtoken";

// Requires "Authorization: Bearer <token>". Sets req.user = { id }.
export function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");

  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Login required" } });
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: payload.sub };
    next();
  } catch {
    res.status(401).json({ error: { code: "INVALID_TOKEN", message: "Session expired, please log in again" } });
  }
}
