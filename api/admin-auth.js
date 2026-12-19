const crypto = require("crypto");
const { createCookie, clearCookie, isAdminRequest, sameOrigin, secretReady } = require("../lib/admin-session");

const attempts = new Map();

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Vary", "Cookie");

  if (!secretReady() || typeof process.env.ADMIN_PASSWORD !== "string" || process.env.ADMIN_PASSWORD.length < 16) {
    return res.status(503).json({
      authenticated: false,
      error: "Admin setup incomplete. Configure ADMIN_PASSWORD (16+ characters) and ADMIN_SESSION_SECRET (32+ characters) in Vercel."
    });
  }

  if (req.method === "GET") {
    return res.status(200).json({ authenticated: isAdminRequest(req) });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  if (!sameOrigin(req)) return res.status(403).json({ error: "Request origin not allowed." });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const action = body.action;

  if (action === "logout") {
    res.setHeader("Set-Cookie", clearCookie());
    return res.status(200).json({ authenticated: false });
  }

  if (action !== "login") return res.status(400).json({ error: "Unsupported action." });

  const ip = String(req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
  const now = Date.now();
  const recent = (attempts.get(ip) || []).filter((time) => now - time < 10 * 60 * 1000);
  if (recent.length >= 8) return res.status(429).json({ error: "Too many login attempts. Try again later." });

  if (!safeEqual(body.password || "", process.env.ADMIN_PASSWORD)) {
    recent.push(now);
    attempts.set(ip, recent);
    return res.status(401).json({ authenticated: false, error: "Password मिलेन।" });
  }

  attempts.delete(ip);
  res.setHeader("Set-Cookie", createCookie());
  return res.status(200).json({ authenticated: true });
};
