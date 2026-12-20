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

// A user-supplied ElevenLabs voice URL/ID. The voice ID is public, not an API key.
const CUSTOM_ELEVENLABS_VOICES = [
  { id: "Wo7PeARZInemS6bTT4xW", label: "Custom Voice · Wo7PeARZInemS6bTT4xW" }
];

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed. Use GET." });
  }

  const geminiConfigured = Boolean(process.env.GEMINIAPIKEY || process.env.GEMINI_API_KEY);
  const composioConfigured = Boolean(process.env.COMPOSIO_API_KEY);
  const googleCloudConfigured = Boolean(process.env.GOOGLE_CLOUD_TTS_API_KEY);
  const azureConfigured = Boolean(process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION);
  const pollyConfigured = Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
  const elevenLabsConfigured = Boolean(process.env.ELEVENLABS_API_KEY);
  let elevenLabsVoices = [...CUSTOM_ELEVENLABS_VOICES];
  let elevenLabsVoiceError = false;
  let elevenLabsVoiceErrorMessage = "";
  if (elevenLabsConfigured) {
    try {
      const voiceResponse = await fetch("https://api.elevenlabs.io/v2/voices?page_size=100", {
        headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY }
      });
      if (!voiceResponse.ok) {
        const detail = await voiceResponse.text().catch(() => "");
        const safeDetail = detail.slice(0, 500);
        throw new Error("ElevenLabs API returned HTTP " + voiceResponse.status + (safeDetail ? ": " + safeDetail : ""));
      }
      const voiceData = await voiceResponse.json();
      const allowedElevenLabsVoiceNames = new Set([
        "Mark", "Brittney", "Hope", "Clyde", "Bill", "Chris"
      ]);
      const accountVoices = (Array.isArray(voiceData.voices) ? voiceData.voices : [])
        .filter((item) =>
          item &&
          typeof item.voice_id === "string" &&
          typeof item.name === "string" &&
          allowedElevenLabsVoiceNames.has(item.name.trim())
        )
        .map((item) => ({
          id: item.voice_id,
          label: item.name + (item.category ? " · " + item.category : "")
        }));
      const knownIds = new Set(elevenLabsVoices.map((voice) => voice.id));
      elevenLabsVoices.push(...accountVoices.filter((voice) => !knownIds.has(voice.id)));
    } catch (error) {
      elevenLabsVoiceError = true;
      console.error("ElevenLabs voice catalogue unavailable:", error.message);
      // Keep a safe, actionable status for the UI; never expose the API key.
      elevenLabsVoiceErrorMessage = error.message;
    }
  }

  const cartesiaConfigured = Boolean(process.env.CARTESIA_API_KEY);
  const deepgramConfigured = Boolean(process.env.DEEPGRAM_API_KEY);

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
      googleCloud: { configured: googleCloudConfigured, role: "optional", label: "Google Cloud TTS" },
      azure: { configured: azureConfigured, role: "optional", label: "Microsoft Azure TTS" },
      polly: { configured: pollyConfigured, role: "optional", label: "Amazon Polly" },
      elevenlabs: { configured: elevenLabsConfigured, role: "optional", label: "ElevenLabs", voices: elevenLabsVoices, voiceListUnavailable: elevenLabsVoiceError, voiceListErrorMessage: elevenLabsVoiceErrorMessage },
      cartesia: { configured: cartesiaConfigured, role: "optional", label: "Cartesia" },
      deepgram: { configured: deepgramConfigured, role: "optional", label: "Deepgram Aura" },
      composio: {
        configured: composioConfigured,
        role: "automation-only",
        note: "Composio connects apps and workflows; it is not a speech synthesis engine."
      }
    },
    notes: [
      "Gemini remains the default provider and its existing 15 voice IDs are unchanged.",
      "Optional providers require their own credentials in Vercel Environment Variables.",
      "Amazon Polly and Deepgram Aura do not currently support Nepali in this integration.",
      "Provider credentials are never returned by this endpoint."
    ]
  });
};