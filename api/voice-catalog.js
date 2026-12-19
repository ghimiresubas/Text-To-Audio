// Public, non-secret provider status and voice catalogue for SUBAS TEXT AUDIO.
const GEMINI_VOICES = [
  ["Kore", "Kore · Balanced & clear"],
  ["Puck", "Puck · Bright & upbeat"],
  ["Aoede", "Aoede · Expressive & lyrical"],
  ["Charon", "Charon · Deep & resonant"],
  ["Fenrir", "Fenrir · Strong & confident"],
  ["Leda", "Leda · Warm & gentle"],
  ["Orus", "Orus · Firm & articulate"],
  ["Zephyr", "Zephyr · Light & airy"],
  ["Achernar", "Achernar · Smooth & composed"],
  ["Achird", "Achird · Friendly & natural"],
  ["Algenib", "Algenib · Rich & textured"],
  ["Algieba", "Algieba · Measured & steady"],
  ["Alnilam", "Alnilam · Bright & focused"],
  ["Autonoe", "Autonoe · Flowing & graceful"],
  ["Callirrhoe", "Callirrhoe · Easy & conversational"]
];

module.exports = function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed. Use GET." });
  }

  const geminiConfigured = Boolean(process.env.GEMINIAPIKEY || process.env.GEMINI_API_KEY);
  const composioConfigured = Boolean(process.env.COMPOSIO_API_KEY);
  const adminConfigured =
    typeof process.env.ADMIN_PASSWORD === "string" &&
    process.env.ADMIN_PASSWORD.length >= 16 &&
    typeof process.env.ADMIN_SESSION_SECRET === "string" &&
    process.env.ADMIN_SESSION_SECRET.length >= 32;

  return res.status(200).json({
    version: 1,
    defaultProvider: "gemini",
    languages: [
      { code: "ne-NP", name: "Nepali", nativeName: "नेपाली" },
      { code: "hi-IN", name: "Hindi", nativeName: "हिन्दी" },
      { code: "en-US", name: "English", nativeName: "English" }
    ],
    providers: {
      gemini: {
        configured: geminiConfigured,
        role: "primary",
        voices: GEMINI_VOICES.map(([id, label]) => ({ id, label }))
      },
      composio: {
        configured: composioConfigured,
        adminConfigured,
        role: "automation-only",
        note: "Composio connects apps and workflows; it is not a speech synthesis engine."
      }
    },
    notes: [
      "Only Nepali, Hindi and English are currently enabled by the TTS endpoint.",
      "All 15 listed Gemini voice IDs are accepted by the current TTS endpoint.",
      "Provider credentials are never returned by this endpoint."
    ]
  });
};
