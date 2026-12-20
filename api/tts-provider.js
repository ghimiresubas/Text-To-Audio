// Additional TTS providers for SUBAS TEXT TO AUDIO.
// Gemini remains on the existing /api/tts endpoint, unchanged.
const crypto = require("crypto");
const MAX_TEXT_LENGTH = 1800;
const recentRequests = new Map();

function xmlEscape(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
  }[ch]));
}

function wrapPcmWav(input, sampleRate = 22050, channels = 1, bits = 16) {
  const pcm = Buffer.from(input);
  if (pcm.length >= 44 && pcm.toString("ascii", 0, 4) === "RIFF") return pcm;
  const blockAlign = channels * bits / 8;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * blockAlign, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bits, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function audioResponse(res, audio) {
  if (!audio || audio.length < 44 || audio.toString("ascii", 0, 4) !== "RIFF") {
    return res.status(502).json({ error: "The selected provider returned an unsupported audio format." });
  }
  res.setHeader("Content-Type", "audio/wav");
  res.setHeader("Content-Length", audio.length);
  res.setHeader("Content-Disposition", "inline; filename=generated-voice.wav");
  return res.status(200).send(audio);
}

async function responseError(response, fallback) {
  const raw = await response.text().catch(() => "");
  let message = fallback;
  try {
    const parsed = JSON.parse(raw);
    const detail = parsed.detail;
    const nestedDetail = detail && typeof detail === "object"
      ? (detail.message || detail.error || detail.detail || detail.code || detail.type)
      : detail;
    const nestedError = parsed.error && typeof parsed.error === "object"
      ? (parsed.error.message || parsed.error.detail || parsed.error.code)
      : parsed.error;
    message = nestedError || parsed.message || nestedDetail || fallback;
    if (typeof message !== "string") message = JSON.stringify(message);
  } catch {
    if (raw) message = raw.slice(0, 500);
  }
  const error = new Error(String(message));
  error.status = response.status;
  throw error;
}

function awsHmac(key, value, encoding) {
  return crypto.createHmac("sha256", key).update(value, "utf8").digest(encoding);
}

async function synthesizeGoogleCloud(text, language, voice) {
  const key = process.env.GOOGLE_CLOUD_TTS_API_KEY;
  if (!key) throw new Error("Google Cloud TTS is not configured. Add GOOGLE_CLOUD_TTS_API_KEY in Vercel.");
  const voiceConfig = { languageCode: language };
  const voiceName = voice && voice !== "__default__" ? voice : process.env.GOOGLE_CLOUD_TTS_VOICE;
  if (voiceName) voiceConfig.name = voiceName;
  const response = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize?key=" + encodeURIComponent(key), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      input: { text },
      voice: voiceConfig,
      audioConfig: { audioEncoding: "LINEAR16", speakingRate: 1.0 }
    })
  });
  if (!response.ok) await responseError(response, "Google Cloud Text-to-Speech request failed.");
  const data = await response.json();
  if (!data.audioContent) throw new Error("Google Cloud TTS returned no audio.");
  return Buffer.from(data.audioContent, "base64");
}

async function synthesizeAzure(text, language, voice, speed) {
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) throw new Error("Azure Speech is not configured. Add AZURE_SPEECH_KEY and AZURE_SPEECH_REGION in Vercel.");
  const defaults = { "ne-NP": "ne-NP-HemkalaNeural", "hi-IN": "hi-IN-SwaraNeural", "en-US": "en-US-JennyNeural" };
  const voiceName = (voice && voice !== "__default__" ? voice : process.env.AZURE_SPEECH_VOICE) || defaults[language];
  const rate = Math.round((Number(speed) || 1) * 100);
  const ssml = '<speak version="1.0" xml:lang="' + language + '"><voice name="' + xmlEscape(voiceName) + '"><prosody rate="' + rate + '%">' + xmlEscape(text) + '</prosody></voice></speak>';
  const endpoint = "https://" + region + ".tts.speech.microsoft.com/cognitiveservices/v1";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": key,
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm",
      "User-Agent": "SUBAS-TEXT-TO-AUDIO"
    },
    body: ssml
  });
  if (!response.ok) await responseError(response, "Azure Speech synthesis failed.");
  return Buffer.from(await response.arrayBuffer());
}

async function synthesizePolly(text, language, voice) {
  const access = process.env.AWS_ACCESS_KEY_ID;
  const secret = process.env.AWS_SECRET_ACCESS_KEY;
  const region = process.env.AWS_REGION || "ap-south-1";
  if (!access || !secret) throw new Error("Amazon Polly is not configured. Add AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY in Vercel.");
  if (language === "ne-NP") throw new Error("Amazon Polly does not currently have a Nepali voice in this integration. Choose English or Hindi.");
  const defaults = { "hi-IN": "Aditi", "en-US": "Joanna" };
  const voiceId = (voice && voice !== "__default__" ? voice : process.env.AWS_POLLY_VOICE_ID) || defaults[language];
  const host = "polly." + region + ".amazonaws.com";
  const path = "/v1/speech";
  const payload = JSON.stringify({
    Engine: voiceId === "Aditi" || voiceId === "Kajal" ? "standard" : "neural",
    LanguageCode: language,
    OutputFormat: "pcm",
    SampleRate: "16000",
    Text: text,
    TextType: "text",
    VoiceId: voiceId
  });
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = crypto.createHash("sha256").update(payload).digest("hex");
  const canonicalHeaders = "content-type:application/json\nhost:" + host + "\nx-amz-content-sha256:" + payloadHash + "\nx-amz-date:" + amzDate + "\n";
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = "POST\n" + path + "\n\n" + canonicalHeaders + "\n" + signedHeaders + "\n" + payloadHash;
  const scope = dateStamp + "/" + region + "/polly/aws4_request";
  const stringToSign = "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" + crypto.createHash("sha256").update(canonicalRequest).digest("hex");
  const kDate = awsHmac("AWS4" + secret, dateStamp);
  const kRegion = awsHmac(kDate, region);
  const kService = awsHmac(kRegion, "polly");
  const kSigning = awsHmac(kService, "aws4_request");
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");
  const authorization = "AWS4-HMAC-SHA256 Credential=" + access + "/" + scope + ", SignedHeaders=" + signedHeaders + ", Signature=" + signature;
  const response = await fetch("https://" + host + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Host": host,
      "X-Amz-Date": amzDate,
      "X-Amz-Content-Sha256": payloadHash,
      "Authorization": authorization
    },
    body: payload
  });
  if (!response.ok) await responseError(response, "Amazon Polly synthesis failed.");
  return wrapPcmWav(Buffer.from(await response.arrayBuffer()), 16000);
}

async function synthesizeElevenLabs(text, voice) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("ElevenLabs is not configured. Add ELEVENLABS_API_KEY in Vercel.");
  const voiceId = voice && voice !== "__default__" ? voice : process.env.ELEVENLABS_VOICE_ID;
  if (!voiceId) throw new Error("Select a free ElevenLabs voice from the available voice list.");
  // Enforce the same free premade-voice allowlist used by /api/voice-catalog.
  const catalogueResponse = await fetch("https://api.elevenlabs.io/v2/voices?page_size=100", {
    headers: { "xi-api-key": key }
  });
  if (!catalogueResponse.ok) await responseError(catalogueResponse, "Could not verify free ElevenLabs voice access.");
  const catalogue = await catalogueResponse.json();
  const freeVoice = (Array.isArray(catalogue.voices) ? catalogue.voices : [])
    .some(item => item && item.voice_id === voiceId && item.category === "premade" && ["Brian", "Hope"].some(name => typeof item.name === "string" && (item.name.trim().toLowerCase() === name.toLowerCase() || item.name.trim().toLowerCase().startsWith(name.toLowerCase() + " -"))));
  if (!freeVoice) {
    throw new Error("This ElevenLabs voice is not available on the Free API plan. Select a Free premade voice from the voice list.");
  }
  const url = "https://api.elevenlabs.io/v1/text-to-speech/" + encodeURIComponent(voiceId) + "?output_format=pcm_22050";
  const response = await fetch(url, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ text, model_id: process.env.ELEVENLABS_MODEL_ID || "eleven_multilingual_v2" })
  });
  if (!response.ok) await responseError(response, "ElevenLabs speech generation failed.");
  return wrapPcmWav(Buffer.from(await response.arrayBuffer()), 22050);
}

async function synthesizeCartesia(text, language, voice) {
  const key = process.env.CARTESIA_API_KEY;
  if (!key) throw new Error("Cartesia is not configured. Add CARTESIA_API_KEY in Vercel.");
  const voiceId = (voice && voice !== "__default__" ? voice : process.env.CARTESIA_VOICE_ID) || "f786b574-daa5-4673-aa0c-cbe3e8534c02";
  const response = await fetch("https://api.cartesia.ai/tts/bytes", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Cartesia-Version": process.env.CARTESIA_API_VERSION || "2026-08-14",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model_id: process.env.CARTESIA_MODEL_ID || "sonic-3.6",
      transcript: text,
      voice: { mode: "id", id: voiceId },
      language: language === "ne-NP" ? "ne" : language === "hi-IN" ? "hi" : "en",
      output_format: { container: "wav", sample_rate: 24000 }
    })
  });
  if (!response.ok) await responseError(response, "Cartesia speech generation failed.");
  return Buffer.from(await response.arrayBuffer());
}

async function synthesizeDeepgram(text, language, voice, speed) {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) throw new Error("Deepgram Aura is not configured. Add DEEPGRAM_API_KEY in Vercel.");
  if (language === "ne-NP") throw new Error("Deepgram Aura integration is currently enabled for English and Hindi, not Nepali.");
  const defaultModel = language === "hi-IN" ? "aura-2-anushka-hi" : "aura-2-thalia-en";
  const model = (voice && voice !== "__default__" ? voice : process.env.DEEPGRAM_MODEL) || defaultModel;
  const query = new URLSearchParams({
    model,
    encoding: "linear16",
    container: "wav",
    sample_rate: "24000",
    speed: String(Math.min(1.5, Math.max(0.7, Number(speed) || 1)))
  });
  const response = await fetch("https://api.deepgram.com/v1/speak?" + query.toString(), {
    method: "POST",
    headers: { Authorization: "Token " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ text })
  });
  if (!response.ok) await responseError(response, "Deepgram Aura speech generation failed.");
  return Buffer.from(await response.arrayBuffer());
}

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
  const provider = typeof body.provider === "string" ? body.provider : "";
  const language = typeof body.language === "string" ? body.language : "ne-NP";
  const voice = typeof body.voice === "string" ? body.voice : "__default__";
  const speed = Number(body.speed) || 1;
  if (!text) return res.status(400).json({ error: "Text is required." });
  if (text.length > MAX_TEXT_LENGTH) return res.status(413).json({ error: "Text chunk is too long. Maximum is 1,800 characters." });
  if (!["ne-NP", "en-US", "hi-IN"].includes(language)) return res.status(400).json({ error: "Supported languages: Nepali, English and Hindi." });
  if (!["googleCloud", "azure", "polly", "elevenlabs", "cartesia", "deepgram"].includes(provider)) {
    return res.status(400).json({ error: "Unsupported TTS provider." });
  }
  const ip = (req.headers["x-forwarded-for"] || "unknown").toString().split(",")[0].trim();
  const now = Date.now();
  const recent = (recentRequests.get(ip) || []).filter((time) => now - time < 60000);
  if (recent.length >= 18) return res.status(429).json({ error: "Too many requests. Please wait a minute and try again." });
  recent.push(now);
  recentRequests.set(ip, recent);

  try {
    let audio;
    if (provider === "googleCloud") audio = await synthesizeGoogleCloud(text, language, voice);
    else if (provider === "azure") audio = await synthesizeAzure(text, language, voice, speed);
    else if (provider === "polly") audio = await synthesizePolly(text, language, voice);
    else if (provider === "elevenlabs") audio = await synthesizeElevenLabs(text, voice);
    else if (provider === "cartesia") audio = await synthesizeCartesia(text, language, voice);
    else if (provider === "deepgram") audio = await synthesizeDeepgram(text, language, voice, speed);
    return audioResponse(res, audio);
  } catch (error) {
    console.error("TTS provider request failed:", provider, error.message);
    const status = error.status === 429 ? 429 : error.status === 401 || error.status === 403 ? 502 : 502;
    return res.status(status).json({ error: error.message || "Speech generation failed.", code: "TTS_PROVIDER_ERROR" });
  }
};
