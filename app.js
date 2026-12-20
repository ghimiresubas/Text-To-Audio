const $ = (selector) => document.querySelector(selector);
const script = $("#script");
const language = $("#language");
const voice = $("#voice");
const provider = $("#provider");
const style = $("#style");
const speed = $("#speed");
const generate = $("#generate");
const stop = $("#stop");
const status = $("#status");
const player = $("#player");

const voiceNames = [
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

const stylePrompts = {
  documentary: "measured, authoritative documentary narration with natural pauses",
  emotional: "gentle, warm and expressive narration",
  news: "clear, formal broadcast-news delivery, confident and neutral",
  story: "warm storytelling delivery with natural rhythm",
  cinematic: "slow, cinematic and dramatic narration",
  calm: "soft, calm and steady delivery",
  professional: "balanced, polished professional narration",
  conversational: "natural conversational delivery",
  energetic: "lively, engaging and upbeat delivery"
};

let busy = false;
let requestToken = 0;
let activeController = null;
let generatedBlob = null;
let objectUrl = null;

const sampleText = {
  "ne-NP": "नमस्कार। इतिहास, समाज र समयका कथाहरूलाई स्पष्ट र प्रभावशाली आवाजमा सुनौँ।",
  "hi-IN": "नमस्कार। इतिहास, समाज और समय की कहानियों को एक स्पष्ट और प्रभावशाली आवाज़ में सुनिए।",
  "en-US": "Welcome to Text to Audio. Turn your words into clear narration for documentaries, news and stories."
};

function setStatus(message) { status.textContent = message; }

let engineConfigured = false;
let providerCatalog = null;
async function checkVoiceEngine() {
  const dot = $("#engineDot");
  const label = $("#engineStatus");
  generate.disabled = true;
  $("#preview").disabled = true;
  label.textContent = "Checking TTS provider configuration…";
  dot.style.background = "#f4c77c";
  try {
    const response = await fetch("/api/voice-catalog", { cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Voice status unavailable.");
    providerCatalog = data;
    // Only show TTS engines configured on this deployment.
    if (provider) {
      [...provider.options].forEach(option => {
        const engine = data.providers?.[option.value];
        option.hidden = !engine?.configured;
        option.disabled = !engine?.configured;
      });
      if (!data.providers?.[provider.value]?.configured) {
        const available = [...provider.options].find(option => data.providers?.[option.value]?.configured);
        if (available) provider.value = available.value;
      }
    }
    await updateVoices();
    const selectedProvider = provider?.value || "gemini";
    const selected = data.providers?.[selectedProvider];
    engineConfigured = Boolean(selected?.configured);
    const providerLabel = selected?.label || (selectedProvider === "gemini" ? "Gemini TTS" : selectedProvider);
    if (engineConfigured) {
      label.textContent = providerLabel + " · configured";
      dot.style.background = "#36b879";
      setStatus(providerLabel + " is configured. Add your script to generate audio.");
      generate.disabled = false;
      $("#preview").disabled = false;
    } else {
      label.textContent = providerLabel + " · API credentials not configured";
      dot.style.background = "#e0a13a";
      setStatus(providerLabel + " चलाउन Vercel Environment Variables मा यसको API credentials थप्नुहोस्।");
    }
  } catch (_) {
    engineConfigured = false;
    label.textContent = "TTS provider · status unavailable";
    dot.style.background = "#f4c77c";
    setStatus("TTS सेवा स्थिति जाँच हुन सकेन। पेज पुनः लोड गरेर फेरि प्रयास गर्नुहोस्।");
    generate.disabled = true;
    $("#preview").disabled = true;
  }
}

async function updateVoices() {
  voice.innerHTML = "";
  const selectedProvider = provider?.value || "gemini";
  let choices = selectedProvider === "gemini"
    ? voiceNames
    : [[ "__default__", "Provider default voice" ]];

  if (selectedProvider === "elevenlabs") {
    const configuredVoices = providerCatalog?.providers?.elevenlabs?.voices;
    if (Array.isArray(configuredVoices) && configuredVoices.length) {
      choices = configuredVoices.map(item => [item.id, item.label]);
    }
  }

  choices.forEach(([id, name]) => {
    const option = document.createElement("option");
    option.value = id;
    option.textContent = name;
    voice.append(option);
  });

  const note = $("#voiceNote");
  if (note) {
    if (selectedProvider === "gemini") {
      note.textContent = "Choose from your existing 15 Gemini voices.";
    } else if (selectedProvider === "elevenlabs") {
      const voiceState = providerCatalog?.providers?.elevenlabs;
      note.textContent = choices.length > 1
        ? choices.length + " ElevenLabs voices available in your account. Select any voice."
        : voiceState?.voiceListUnavailable
          ? "Could not load ElevenLabs voices. Check the API key permissions, then refresh."
          : "No ElevenLabs voices were returned by this API account.";
    } else {
      note.textContent = "This provider uses its configured default voice. You can set a custom voice ID in Vercel Environment Variables.";
    }
  }
  $("#languageFlag").textContent =
    language.value === "ne-NP" ? "🇳🇵" :
    language.value === "hi-IN" ? "🇮🇳" : "🇺🇸";
}

function splitText(value, max = 1800) {
  const sentences = value.match(/[^.!?।॥！？\n]+[.!?।॥！？\n]*/gu) || [value];
  const chunks = [];
  let current = "";
  for (const sentence of sentences) {
    if ((current + sentence).length <= max) {
      current += sentence;
      continue;
    }
    if (current.trim()) chunks.push(current.trim());
    let rest = sentence.trim();
    while (rest.length > max) {
      let cut = Math.max(rest.lastIndexOf(" ", max), rest.lastIndexOf(",", max), rest.lastIndexOf("।", max));
      if (cut < 60) cut = max;
      chunks.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    current = rest;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.length ? chunks : [value];
}

function readWav(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const readTag = (offset) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (buffer.byteLength < 44 || readTag(0) !== "RIFF" || readTag(8) !== "WAVE") {
    throw new Error("Audio chunk is not a valid WAV file.");
  }
  let offset = 12;
  let format = null;
  const dataParts = [];
  while (offset + 8 <= buffer.byteLength) {
    const tag = readTag(offset);
    const size = view.getUint32(offset + 4, true);
    const begin = offset + 8;
    const finish = begin + size;
    if (finish > buffer.byteLength) throw new Error("Audio file is incomplete or damaged.");
    if (tag === "fmt ") {
      if (size < 16) throw new Error("Unsupported WAV audio header.");
      format = {
        code: view.getUint16(begin, true),
        channels: view.getUint16(begin + 2, true),
        sampleRate: view.getUint32(begin + 4, true),
        byteRate: view.getUint32(begin + 8, true),
        blockAlign: view.getUint16(begin + 12, true),
        bits: view.getUint16(begin + 14, true)
      };
    } else if (tag === "data") {
      dataParts.push(bytes.slice(begin, finish));
    }
    offset = finish + (size % 2);
  }
  if (!format || !dataParts.length) throw new Error("WAV audio data is missing.");
  if (format.code !== 1 || ![8, 16, 24, 32].includes(format.bits) || !format.channels || !format.sampleRate) {
    throw new Error("This audio encoding cannot be safely combined.");
  }
  return { format, pcm: dataParts.reduce((all, part) => {
    const merged = new Uint8Array(all.length + part.length);
    merged.set(all); merged.set(part, all.length);
    return merged;
  }, new Uint8Array()) };
}

function assembleWav(wavBuffers) {
  const decoded = wavBuffers.map(readWav);
  const format = decoded[0].format;
  for (const part of decoded) {
    const f = part.format;
    if (f.code !== format.code || f.channels !== format.channels ||
        f.sampleRate !== format.sampleRate || f.bits !== format.bits ||
        f.blockAlign !== format.blockAlign) {
      throw new Error("Gemini returned audio chunks with different audio formats. Please generate again.");
    }
  }
  const silenceFrames = Math.round(format.sampleRate * 0.12);
  const silence = new Uint8Array(silenceFrames * format.blockAlign);
  if (format.bits === 8) silence.fill(128);
  const totalLength = decoded.reduce((sum, part) => sum + part.pcm.length, 0) +
    Math.max(0, decoded.length - 1) * silence.length;
  if (totalLength > 0xffffffff - 36) throw new Error("Generated audio is too large to export as WAV.");
  const output = new ArrayBuffer(44 + totalLength);
  const view = new DataView(output);
  const bytes = new Uint8Array(output);
  const writeText = (offset, value) => {
    for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i);
  };
  writeText(0, "RIFF"); view.setUint32(4, 36 + totalLength, true);
  writeText(8, "WAVE"); writeText(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, format.code, true);
  view.setUint16(22, format.channels, true); view.setUint32(24, format.sampleRate, true);
  view.setUint32(28, format.sampleRate * format.blockAlign, true);
  view.setUint16(32, format.blockAlign, true); view.setUint16(34, format.bits, true);
  writeText(36, "data"); view.setUint32(40, totalLength, true);
  let cursor = 44;
  decoded.forEach((part, index) => {
    bytes.set(part.pcm, cursor); cursor += part.pcm.length;
    if (index < decoded.length - 1) {
      bytes.set(silence, cursor); cursor += silence.length;
    }
  });
  return new Blob([output], { type: "audio/wav" });
}
function fileName() {
  const base = script.value.trim().slice(0, 36)
    .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase();
  return (base || "text-to-audio") + ".wav";
}

async function requestAudio(text, controller) {
  const selectedProvider = provider?.value || "gemini";
  const endpoint = selectedProvider === "gemini" ? "/api/tts" : "/api/tts-provider";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: controller.signal,
    body: JSON.stringify({
      provider: selectedProvider,
      text,
      language: language.value,
      voice: voice.value,
      speed: Number(speed.value),
      style: (stylePrompts[style.value] || stylePrompts.professional) + (Number(speed.value) < 0.95 ? ", speaking slowly" : Number(speed.value) > 1.05 ? ", speaking briskly" : ", at a natural pace")
    })
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Audio generation failed. Please try again.");
  }
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength < 44) throw new Error("The speech service returned an empty audio file.");
  return buffer;
}

async function createAudio(text, save = true) {
  if (busy) return;
  if (!engineConfigured) {
    const providerName = provider?.selectedOptions?.[0]?.textContent || "Selected TTS provider";
    setStatus(providerName + " चलाउन पहिले Vercel Environment Variables मा आवश्यक API credentials थप्नुहोस्।");
    return;
  }
  busy = true;
  const current = ++requestToken;
  const controller = new AbortController();
  activeController = controller;
  generate.disabled = true;
  $("#preview").disabled = true;
  stop.disabled = false;
  $("#progressTrack").hidden = false;
  $("#progressTrack").classList.add("is-active");
  $("#progressTrack").setAttribute("aria-label", save ? "Generating audio waveform" : "Preparing voice preview");
  $("#progressFill").style.width = "0%";
  $("#resultCard").hidden = true;
  generatedBlob = null;

  const chunks = splitText(text);
  const audioParts = [];
  try {
    for (let i = 0; i < chunks.length; i++) {
      if (current !== requestToken) throw new Error("cancelled");
      $("#progressTrack").classList.add("is-active");
      setStatus("Generating natural voice · " + (i + 1) + " of " + chunks.length + " parts…");
      $("#progressFill").style.width = Math.round(i / chunks.length * 100) + "%";
      audioParts.push(await requestAudio(chunks[i], controller));
    }
    if (current !== requestToken) throw new Error("cancelled");

    const audioBlob = assembleWav(audioParts);
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(audioBlob);
    player.src = objectUrl;
    $("#duration").textContent =
      Math.max(1, Math.round((audioBlob.size - 44) / 48000)) + " SEC · WAV";
    $("#resultCard").hidden = false;

    if (save) {
      generatedBlob = audioBlob;
      $("#download").disabled = false;
      saveAudioToLibrary(audioBlob, text).catch(error => {
        console.warn("Could not save audio to local library:", error);
        $("#libraryStatus").textContent = "Audio is ready, but this device could not store a library copy.";
      });
      setStatus("Your audio is ready. Listen or download the WAV file.");
    } else {
      $("#download").disabled = true;
      setStatus("Voice preview ready.");
    }
    player.play().catch(() => {});
    $("#resultCard").classList.add("has-audio");
    $("#progressFill").style.width = "100%";
  } catch (error) {
    if (error.name === "AbortError" || error.message === "cancelled") {
      setStatus("Generation stopped.");
    } else {
      console.error(error);
      setStatus("Generation error: " + (error.message || "Please try again."));
    }
  } finally {
    if (current === requestToken) {
      busy = false;
      activeController = null;
      generate.disabled = false;
      $("#preview").disabled = false;
      stop.disabled = true;
      setTimeout(() => { $("#progressTrack").hidden = true; $("#progressTrack").classList.remove("is-active"); }, 900);
    }
  }
}

language.addEventListener("change", () => {
  updateVoices();
  checkVoiceEngine();
  script.placeholder = language.value === "ne-NP"
    ? "यहाँ आफ्नो स्क्रिप्ट लेख्नुहोस् वा टाँस्नुहोस्…"
    : "Type or paste your script here.";
});
provider?.addEventListener("change", () => {
  updateVoices();
  checkVoiceEngine();
});
script.addEventListener("input", () => {
  $("#count").textContent = script.value.length.toLocaleString();
});
speed.addEventListener("input", () => {
  $("#speedValue").textContent = Number(speed.value).toFixed(2) + "×";
});
$("#sample").addEventListener("click", () => {
  script.value = sampleText[language.value];
  $("#count").textContent = script.value.length.toLocaleString();
  script.dispatchEvent(new Event("input", { bubbles: true }));
});
$("#clear").addEventListener("click", () => {
  requestToken++;
  if (activeController) activeController.abort();
  busy = false;
  player.pause();
  script.value = "";
  $("#count").textContent = "0";
  script.dispatchEvent(new Event("input", { bubbles: true }));
  $("#resultCard").hidden = true;
  generatedBlob = null;
  $("#download").disabled = true;
  generate.disabled = false;
  stop.disabled = true;
  setStatus("Script cleared. Add a new one whenever you're ready.");
});
generate.addEventListener("click", () => {
  const text = script.value.trim();
  if (!text) {
    setStatus("Please add your script first.");
    script.focus();
    return;
  }
  createAudio(text, true);
});
$("#preview").addEventListener("click", () => {
  const text = script.value.trim() || sampleText[language.value];
  createAudio(text, false);
});
stop.addEventListener("click", () => {
  requestToken++;
  if (activeController) activeController.abort();
  busy = false;
  player.pause();
  generate.disabled = false;
  $("#preview").disabled = false;
  stop.disabled = true;
  setStatus("Generation stopped.");
  $("#progressTrack").hidden = true;
  $("#progressTrack").classList.remove("is-active");
});
$("#download").addEventListener("click", () => {
  if (!generatedBlob) return;
  const url = URL.createObjectURL(generatedBlob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName();
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
});

$("#year").textContent = new Date().getFullYear();
updateVoices();
checkVoiceEngine();

/* Installable app (PWA) */
let deferredInstallPrompt = null;
const installButton = document.getElementById("installApp");
const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
if ("serviceWorker" in navigator && location.protocol === "https:") {
  let refreshingForUpdate = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshingForUpdate) return;
    refreshingForUpdate = true;
    window.location.reload();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" })
      .then(registration => registration.update())
      .catch(error => console.warn("App offline support unavailable:", error));
  });
}
if (installButton && !isStandalone) {
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installButton.hidden = false;
    installButton.textContent = "＋ Install App";
  });
  installButton.addEventListener("click", async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installButton.hidden = true;
    } else {
      setStatus("To install: open Chrome menu ⋮ and choose Install app or Add to Home screen.");
      installButton.hidden = false;
      installButton.textContent = "How to install";
    }
  });
  window.addEventListener("appinstalled", () => {
    installButton.hidden = true;
    setStatus("SUBAS TEXT AUDIO is installed on this device.");
  });
}

/* Local writing workspace: drafts never leave this device. */
const draftKey = "subas-text-audio-draft-v1";
const draftState = document.getElementById("draftState");
const textFileInput = document.getElementById("textFileInput");
function updateEditorMetrics() {
  const value = script.value.trim();
  const words = value ? value.split(/\s+/u).length : 0;
  $("#wordCount").textContent = words.toLocaleString();
  $("#charCount").textContent = script.value.length.toLocaleString();
  $("#readTime").textContent = words ? Math.max(1, Math.ceil(words / 130)) : 0;
}
function saveLocalDraft(showMessage = true) {
  try {
    localStorage.setItem(draftKey, JSON.stringify({
      text: script.value,
      language: language.value,
      voice: voice.value,
      style: style.value,
      savedAt: new Date().toISOString()
    }));
    if (showMessage) draftState.textContent = "Saved on this device ✓";
    return true;
  } catch {
    draftState.textContent = "Could not save draft";
    return false;
  }
}
function restoreLocalDraft() {
  try {
    const saved = JSON.parse(localStorage.getItem(draftKey) || "null");
    if (!saved || typeof saved.text !== "string") {
      draftState.textContent = "No saved draft yet";
      return;
    }
    script.value = saved.text;
    if ([...language.options].some(option => option.value === saved.language)) {
      language.value = saved.language;
      updateVoices();
    }
    if ([...voice.options].some(option => option.value === saved.voice)) voice.value = saved.voice;
    if ([...style.options].some(option => option.value === saved.style)) style.value = saved.style;
    $("#count").textContent = script.value.length.toLocaleString();
    updateEditorMetrics();
    draftState.textContent = "Draft restored ✓";
    setStatus("Your saved draft has been restored.");
  } catch {
    draftState.textContent = "Could not restore draft";
  }
}
let draftTimer;
script.addEventListener("input", () => {
  updateEditorMetrics();
  draftState.textContent = "Unsaved changes";
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => saveLocalDraft(false), 900);
});
$("#saveDraft").addEventListener("click", () => {
  if (saveLocalDraft()) setStatus("Draft saved privately on this device.");
});
$("#restoreDraft").addEventListener("click", restoreLocalDraft);
$("#importText").addEventListener("click", () => textFileInput.click());
textFileInput.addEventListener("change", async () => {
  const file = textFileInput.files?.[0];
  if (!file) return;
  if (file.size > 1024 * 1024) {
    setStatus("Please choose a text file smaller than 1 MB.");
    textFileInput.value = "";
    return;
  }
  try {
    script.value = await file.text();
    $("#count").textContent = script.value.length.toLocaleString();
    updateEditorMetrics();
    draftState.textContent = "Imported · not saved yet";
    setStatus("Text imported. Review it, then generate your audio.");
  } catch {
    setStatus("Could not read this text file.");
  }
  textFileInput.value = "";
});
$("#exportText").addEventListener("click", () => {
  if (!script.value.trim()) {
    setStatus("Write or import some text before exporting.");
    return;
  }
  const blob = new Blob([script.value], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "subas-audio-script.txt";
  anchor.click();
  URL.revokeObjectURL(url);
  setStatus("Your script has been exported as a TXT file.");
});
script.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    generate.click();
  }
});
updateEditorMetrics();
try {
  if (localStorage.getItem(draftKey)) draftState.textContent = "Saved draft available";
} catch {}
/* Lightweight scroll reveals and a reduced-motion fallback. */
const revealItems = document.querySelectorAll(".hero-copy,.hero-visual,.section-heading,.center-heading,.tts-card,.script-card,.feature-card,.language-item,.faq-grid details");
revealItems.forEach((item, index) => {
  item.classList.add("reveal-on-scroll");
  item.style.setProperty("--reveal-delay", (index % 4) * 65 + "ms");
});
if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const revealObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08 });
  revealItems.forEach(item => revealObserver.observe(item));
} else {
  revealItems.forEach(item => item.classList.add("is-visible"));
}

/* Private on-device audio library powered by IndexedDB. No audio is uploaded here. */
const AUDIO_DB_NAME = "subas-text-audio-library";
const AUDIO_STORE = "clips";
let audioDbPromise;
function openAudioLibrary() {
  if (!("indexedDB" in window)) return Promise.reject(new Error("Local audio storage is not supported in this browser."));
  if (audioDbPromise) return audioDbPromise;
  audioDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(AUDIO_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE)) {
        const store = db.createObjectStore(AUDIO_STORE, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open local audio storage."));
  });
  return audioDbPromise;
}
function audioTransaction(mode, action) {
  return openAudioLibrary().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE, mode);
    const store = tx.objectStore(AUDIO_STORE);
    let request;
    try { request = action(store); } catch (error) { reject(error); return; }
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error || request?.error || new Error("Audio library operation failed."));
    tx.onabort = () => reject(tx.error || new Error("Audio library operation was cancelled."));
  }));
}
async function saveAudioToLibrary(blob, sourceText) {
  const item = {
    id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)),
    blob,
    title: sourceText.trim().replace(/\\s+/gu, " ").slice(0, 64) || "Untitled voiceover",
    excerpt: sourceText.trim().slice(0, 180),
    language: language.options[language.selectedIndex]?.text || language.value,
    voice: voice.options[voice.selectedIndex]?.text || voice.value,
    style: style.options[style.selectedIndex]?.text || style.value,
    createdAt: Date.now()
  };
  await audioTransaction("readwrite", store => store.add(item));
  $("#libraryStatus").textContent = "New WAV saved privately on this device ✓";
  await renderAudioLibrary();
}
function formatSavedDate(timestamp) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp));
}
async function renderAudioLibrary() {
  const list = $("#audioLibraryList");
  if (!list) return;
  try {
    const items = (await audioTransaction("readonly", store => store.getAll())).sort((x, y) => y.createdAt - x.createdAt);
    $("#libraryCount").textContent = items.length + (items.length === 1 ? " saved" : " saved");
    list.replaceChildren();
    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "library-empty";
      const icon = document.createElement("span"); icon.textContent = "♫";
      const title = document.createElement("b"); title.textContent = "Your audio library is waiting";
      const note = document.createElement("small"); note.textContent = "Generate an audio track and it will appear here for quick replay and download.";
      empty.append(icon, title, note); list.append(empty); return;
    }
    items.forEach(item => {
      const card = document.createElement("article"); card.className = "library-item";
      const top = document.createElement("div"); top.className = "library-item-top";
      const info = document.createElement("div"); info.className = "library-item-info";
      const title = document.createElement("h3"); title.textContent = item.title;
      const meta = document.createElement("p"); meta.textContent = [item.language, item.voice, formatSavedDate(item.createdAt)].join(" · ");
      info.append(title, meta);
      const tag = document.createElement("span"); tag.className = "library-tag"; tag.textContent = "WAV";
      top.append(info, tag);
      const audio = document.createElement("audio"); audio.controls = true; audio.preload = "none"; audio.src = URL.createObjectURL(item.blob);
      const actions = document.createElement("div"); actions.className = "library-actions";
      const download = document.createElement("button"); download.type = "button"; download.className = "utility-btn"; download.textContent = "↓ Download";
      download.addEventListener("click", () => {
        const url = URL.createObjectURL(item.blob);
        const anchor = document.createElement("a"); anchor.href = url; anchor.download = "subas-audio-" + item.id.slice(0, 8) + ".wav"; anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1200);
      });
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "utility-btn danger-btn"; remove.textContent = "Delete";
      remove.addEventListener("click", async () => {
        await audioTransaction("readwrite", store => store.delete(item.id));
        audio.pause(); URL.revokeObjectURL(audio.src);
        $("#libraryStatus").textContent = "Audio removed from this device.";
        renderAudioLibrary();
      });
      actions.append(download, remove);
      card.append(top, audio, actions); list.append(card);
    });
  } catch (error) {
    console.warn("Audio library unavailable:", error);
    $("#libraryStatus").textContent = "Local audio library is unavailable in this browser.";
    $("#libraryCount").textContent = "Unavailable";
  }
}
$("#clearLibrary")?.addEventListener("click", async () => {
  if (!confirm("Delete every saved audio file from this device? This cannot be undone.")) return;
  await audioTransaction("readwrite", store => store.clear());
  $("#libraryStatus").textContent = "Your on-device audio library has been cleared.";
  renderAudioLibrary();
});
renderAudioLibrary();
/* Playback-aware waveform: animate only while the generated/preview audio is playing. */
player.addEventListener("play", () => $("#resultCard").classList.add("is-playing"));
player.addEventListener("pause", () => $("#resultCard").classList.remove("is-playing"));
player.addEventListener("ended", () => $("#resultCard").classList.remove("is-playing"));


/* Quick language sample chips and visualizer playback controls */
document.querySelectorAll("[data-studio-sample]").forEach((button) => {
  button.addEventListener("click", () => {
    const key = button.dataset.studioSample;
    const samples = {
      ne: "नमस्कार। यो नेपाली आवाज परीक्षणका लागि तयार गरिएको नमुना पाठ हो। आफ्नो समाचार, रिपोर्ट वा डकुमेन्ट्रीको स्क्रिप्ट यहाँ राख्नुहोस्।",
      hi: "नमस्कार। यह हिंदी आवाज़ की जाँच के लिए तैयार किया गया नमूना पाठ है। अपना समाचार, रिपोर्ट या डॉक्यूमेंट्री स्क्रिप्ट यहाँ लिखें।",
      en: "Welcome to Subas Text to Audio. This sample helps you preview your selected voice before generating your audio."
    };
    const editor = document.querySelector("#script");
    if (!editor) return;
    editor.value = key === "clear" ? "" : samples[key] || "";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    if (key !== "clear") {
      const lang = document.querySelector("#language");
      if (lang) lang.value = key === "ne" ? "ne-NP" : key === "hi" ? "hi-IN" : "en-US";
      lang?.dispatchEvent(new Event("change", { bubbles: true }));
    }
    editor.focus();
  });
});
const studioPreview = document.querySelector("#studioPreview");
const studioPlay = document.querySelector("#studioPlay");
const studioStop = document.querySelector("#studioStop");
const studioStatus = document.querySelector("#studioVisualStatus");
const previewButton = document.querySelector("#preview");
const stopButton = document.querySelector("#stop");
function studioPreviewVoice() {
  if (previewButton && !previewButton.disabled) {
    previewButton.click();
    if (studioStatus) studioStatus.textContent = "Voice preview requested";
  } else if (studioStatus) studioStatus.textContent = "पहिले Audio settings मा उपलब्ध Voice छान्नुहोस्।";
}
function studioStopVoice() {
  if (stopButton && !stopButton.disabled) {
    stopButton.click();
    if (studioStatus) studioStatus.textContent = "Playback stopped";
  }
}
studioPreview?.addEventListener("click", studioPreviewVoice);
studioPlay?.addEventListener("click", studioPreviewVoice);
studioStop?.addEventListener("click", studioStopVoice);
