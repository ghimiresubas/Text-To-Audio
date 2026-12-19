// Gemini TTS serverless endpoint. The API key is read only on the server.
const MAX_TEXT_LENGTH = 2400;
const MODEL = "gemini-3.8-flash-lite-tts";
const recentRequests = new Map();

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const key = process.env.GEMINIAPIKEY || process.env.GEMINI_API_KEY;
  if (!key) {
    return res.status(503).json({
      error: "Gemini API key is not configured in Vercel.",
      code: "MISSING_API_KEY"
    });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const language = typeof body.language === "string" ? body.language : "ne-NP";
  const voice = typeof body.voice === "string" ? body.voice : "Kore";
  const style = typeof body.style === "string" ? body.style : "natural, clear narration";

  if (!text) return res.status(400).json({ error: "Text is required." });
  if (text.length > MAX_TEXT_LENGTH) {
    return res.status(413).json({ error: "Text chunk is too long. Maximum is 2,400 characters." });
  }
  if (!["ne-NP", "en-US", "hi-IN"].includes(language)) {
    return res.status(400).json({ error: "Supported languages: Nepali, English and Hindi." });
  }
  const safeVoices = ["Kore", "Puck", "Aoede", "Charon", "Fenrir", "Leda", "Orus", "Zephyr", "Achernar", "Achird", "Algenib", "Algieba", "Alnilam", "Autonoe", "Callirrhoe"];
  if (!safeVoices.includes(voice)) {
    return res.status(400).json({ error: "Unsupported voice selection. Choose one of the 15 available Gemini voices." });
  }

  // Basic per-IP throttle to help protect the owner's API quota.
  const ip = (req.headers["x-forwarded-for"] || "unknown").toString().split(",")[0].trim();
  const now = Date.now();
  const recent = (recentRequests.get(ip) || []).filter((time) => now - time < 60000);
  if (recent.length >= 18) {
    return res.status(429).json({ error: "Too many requests. Please wait a minute and try again." });
  }
  recent.push(now);
  recentRequests.set(ip, recent);

  const languageNames = { "ne-NP": "Nepali", "en-US": "English", "hi-IN": "Hindi" };
  const promptStyle = `Speak naturally in ${languageNames[language]}. ${style}`;

  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": key
      },
      body: JSON.stringify({
        model: MODEL,
        input: [{
          type: "user_input",
          content: [{
            type: "text",
            text,
            annotations: [{ type: "speech_metadata", style: promptStyle }]
          }]
        }],
        response_format: { type: "audio" },
        generation_config: { speech_config: [{ voice }] }
      })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = data?.error?.message || "Google Gemini TTS request failed.";
      return res.status(response.status === 429 ? 429 : 502).json({
        error: message,
        code: "GEMINI_TTS_ERROR"
      });
    }

    let audioData = data?.output_audio?.data;
    if (!audioData && Array.isArray(data?.steps)) {
      for (const step of data.steps) {
        if (step?.type === "model_output" && Array.isArray(step.content)) {
          const audioPart = step.content.find((part) => part?.type === "audio" && part?.data);
          if (audioPart) audioData = audioPart.data;
        }
      }
    }
    if (!audioData) {
      return res.status(502).json({
        error: "Gemini returned no audio. Try again or choose another voice.",
        code: "NO_AUDIO_RETURNED"
      });
    }

    const audio = Buffer.from(audioData, "base64");
    if (audio.length < 44 || audio.toString("ascii", 0, 4) !== "RIFF") {
      return res.status(502).json({
        error: "Gemini returned an unexpected audio format.",
        code: "INVALID_AUDIO_FORMAT"
      });
    }
    res.setHeader("Content-Type", "audio/wav");
    res.setHeader("Content-Length", audio.length);
    res.setHeader("Content-Disposition", "inline; filename=generated-voice.wav");
    return res.status(200).send(audio);
  } catch (error) {
    console.error("Gemini TTS request failed:", error);
    return res.status(502).json({
      error: "Could not reach Gemini TTS. Check the connection and try again.",
      code: "TTS_NETWORK_ERROR"
    });
  }
};
