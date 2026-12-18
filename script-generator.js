const $ = (id) => document.getElementById(id);
const topic = $("scriptTopic");
const context = $("scriptContext");
const generateButton = $("generateScript");
const status = $("scriptGenStatus");
const result = $("scriptGenResult");
const output = $("scriptGenText");
const sourcePanel = $("scriptGenSources");
const sourceList = $("scriptGenSourceList");
let currentScript = "";
let controller = null;

function setStatus(message, error = false) {
  status.textContent = message;
  status.classList.toggle("is-error", error);
}
function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function renderSources(citations) {
  sourceList.replaceChildren();
  const unique = new Map();
  (Array.isArray(citations) ? citations : []).forEach((item) => {
    if (!item || typeof item.url !== "string" || !/^https?:\/\//i.test(item.url)) return;
    unique.set(item.url, { title: item.title || item.url, url: item.url });
  });
  [...unique.values()].forEach((item) => {
    const li = document.createElement("li");
    const link = document.createElement("a");
    link.href = item.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = item.title;
    li.append(link);
    sourceList.append(li);
  });
  sourcePanel.hidden = sourceList.children.length === 0;
}
async function generateScript() {
  const subject = topic.value.trim();
  if (!subject) {
    setStatus("पहिले विषय वा शीर्षक लेख्नुहोस्।", true);
    topic.focus();
    return;
  }
  if (controller) controller.abort();
  controller = new AbortController();
  generateButton.disabled = true;
  generateButton.textContent = "Researching and writing…";
  result.hidden = true;
  setStatus("विषयमा वेब खोजी हुँदैछ। तथ्य जाँचेर विस्तृत स्क्रिप्ट तयार हुँदैछ…");
  try {
    const response = await fetch("/api/script", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        topic: subject,
        context: context.value.trim(),
        language: $("scriptLanguage").value,
        length: $("scriptLength").value,
        style: $("scriptStyle").value
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "स्क्रिप्ट तयार हुन सकेन। फेरि प्रयास गर्नुहोस्।");
    if (!data.script || typeof data.script !== "string") throw new Error("AI बाट खाली जवाफ आयो। फेरि प्रयास गर्नुहोस्।");
    currentScript = data.script;
    output.textContent = currentScript;
    $("scriptGenTitle").textContent = subject;
    $("scriptGenMeta").textContent = $("scriptLanguage").value + " · " +
      ($("scriptLength").value === "auto" ? "विषयअनुसार लम्बाइ" : "करिब " + $("scriptLength").value + " मिनेट");
    renderSources(data.citations);
    result.hidden = false;
    setStatus("स्क्रिप्ट तयार भयो। स्रोतहरू पनि तल हेर्नुहोस्।");
    result.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    if (error.name === "AbortError") return;
    setStatus(error.message || "नेटवर्क समस्या भयो।", true);
  } finally {
    controller = null;
    generateButton.disabled = false;
    generateButton.innerHTML = "✦ Generate full script <span>↗</span>";
  }
}
generateButton.addEventListener("click", generateScript);
$("copyScript").addEventListener("click", async () => {
  if (!currentScript) return;
  try {
    await navigator.clipboard.writeText(currentScript);
    $("copyScript").textContent = "Copied ✓";
    setTimeout(() => $("copyScript").textContent = "Copy script", 1600);
  } catch {
    setStatus("Copy गर्न सकिएन। स्क्रिप्ट चयन गरेर Copy गर्नुहोस्।", true);
  }
});
$("sendToAudio").addEventListener("click", () => {
  const audioInput = document.getElementById("script");
  if (!audioInput || !currentScript) {
    setStatus("Audio editor फेला परेन।", true);
    return;
  }
  audioInput.value = currentScript;
  audioInput.dispatchEvent(new Event("input", { bubbles: true }));
  document.getElementById("studio")?.scrollIntoView({ behavior: "smooth", block: "start" });
  audioInput.focus({ preventScroll: true });
});
topic.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) generateScript();
});
