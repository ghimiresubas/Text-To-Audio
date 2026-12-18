// Provider-neutral serverless endpoint scaffold.
// This endpoint deliberately does not call Gemini or any third-party TTS service.
// Configure an age-eligible provider only after its terms and API contract are reviewed.

const MAX_TEXT_LENGTH = 10000;

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const language = typeof body.language === "string" ? body.language : "";

  if (!text) return res.status(400).json({ error: "Text is required." });
  if (text.length > MAX_TEXT_LENGTH) {
    return res.status(413).json({ error: "Text is too long. Maximum is 10,000 characters." });
  }
  if (!["ne-NP", "en-US", "hi-IN"].includes(language)) {
    return res.status(400).json({ error: "Supported languages: ne-NP, en-US, hi-IN." });
  }

  // Intentionally disabled until a compatible, age-eligible provider is selected.
  // Never expose provider credentials in browser JavaScript.
  return res.status(503).json({
    error: "A server-side speech provider has not been configured.",
    code: "TTS_PROVIDER_NOT_CONFIGURED",
    message: "The existing browser-based voice engine remains available. No API key was used."
  });
};
