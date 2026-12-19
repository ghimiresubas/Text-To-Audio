const crypto = require("crypto");

const COOKIE_NAME = "subas_admin";
const SESSION_SECONDS = 8 * 60 * 60;

function secretReady() {
  return typeof process.env.ADMIN_SESSION_SECRET === "string" &&
    process.env.ADMIN_SESSION_SECRET.length >= 32;
}

function sign(value) {
  return crypto.createHmac("sha256", process.env.ADMIN_SESSION_SECRET)
    .update(value)
    .digest("base64url");
}

function cookieOptions(maxAge) {
  return [
    COOKIE_NAME + "=" + (maxAge ? "" : ""),
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Strict",
    "Max-Age=" + maxAge
  ].join("; ");
}

function createCookie() {
  const expires = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
  const value = expires + "." + sign(expires);
  return [
    COOKIE_NAME + "=" + value,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Strict",
    "Max-Age=" + SESSION_SECONDS
  ].join("; ");
}

function clearCookie() {
  return [
    COOKIE_NAME + "=",
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Strict",
    "Max-Age=0"
  ].join("; ");
}

function getCookie(req) {
  const raw = String(req.headers.cookie || "");
  const item = raw.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(COOKIE_NAME + "="));
  return item ? item.slice(COOKIE_NAME.length + 1) : "";
}

function isAdminRequest(req) {
  if (!secretReady()) return false;
  const value = getCookie(req);
  const parts = value.split(".");
  if (parts.length !== 2) return false;
  const expires = parts[0];
  if (!/^\d{10,}$/.test(expires) || Number(expires) <= Math.floor(Date.now() / 1000)) return false;
  const expected = Buffer.from(sign(expires));
  const supplied = Buffer.from(parts[1]);
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return req.headers["sec-fetch-site"] !== "cross-site";
  try {
    const parsed = new URL(origin);
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
    return parsed.protocol === "https:" && parsed.host === host;
  } catch (_) {
    return false;
  }
}

module.exports = { createCookie, clearCookie, isAdminRequest, sameOrigin, secretReady };
