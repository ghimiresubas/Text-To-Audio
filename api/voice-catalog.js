// Public, non-secret voice/provider catalogue for the SUBAS TEXT AUDIO UI.
// Provider credentials are never returned by this endpoint.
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
const LANGUAGES = [
  { code: "ne-NP", name: "Nepali", nativeName: "नेपाली" },
  { code: "hi-IN", name: "Hindi", nativeName: "हिन्दी" },
  { code: "en-US", name: "English", nativeName: "English" },
  { code: "bn-IN", name: "Bengali", nativeName: "বাংলা", planned: true },
  { code: "ta-IN", name: "Tamil", nativeName: "தமிழ்", planned: true },
  { code: "te-IN", name: "Telugu", nativeName: "తెలుగు", planned: true },
  { code: "ja-JP", name: "Japanese", nativeName: "日本語", planned: true },
  { code: "ar-SA", name: "Arabic", nativeName: "العربية", planned: true }
];
module.exports = function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed. Use GET." });
  }
  const providers = {
    gemini: {
      configured: Boolean(process.env.GEMINIAPIKEY || process.env.GEMINI_API_KEY),
      role: "primary",
      voices: GEMINI_VOICES.map(([id, label]) => ({ id, label }))
    },
    elevenlabs: {
      configured: Boolean(process.env.ELEVENLABS_API_KEY),
      role: "optional-fallback",
      note: "Requires a provider voice ID mapping before it can be enabled."
    },
    composio: {
      configured: Boolean(process.env.COMPOSIO_API_KEY),
      role: "automation-only",
      note: "Composio orchestrates connected apps; it is not a speech synthesis engine."
    }
  };
  return res.status(200).json({
    version: 1,
    defaultProvider: "gemini",
    languages: LANGUAGES,
    providers,
    notes: [
      "Only Nepali, Hindi and English are currently enabled by the existing TTS endpoint.",
      "Languages marked planned must not be shown as available until a provider is configured and tested.",
      "Voice names are provider voice IDs, not guaranteed distinct gender labels."
    ]
  });
};
