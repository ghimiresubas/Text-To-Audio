// Research-backed script generation. API key remains server-side.
const MODEL = "gemini-3.8-flash";
const requests = new Map();
const allowedLengths = new Set(["auto", "5", "10", "15", "20", "30"]);
const allowedLanguages = new Set(["Nepali", "English", "Hindi"]);
const allowedStyles = new Set([
  "natural conversational explainer",
  "professional television news report",
  "in-depth investigative documentary",
  "balanced analytical feature",
  "YouTube presenter narration",
  "story-led documentary narration"
]);

function extractText(data) {
  if (typeof data?.output_text === "string" && data.output_text.trim()) return data.output_text.trim();
  const parts = [];
  for (const step of data?.steps || []) {
    if (step?.type !== "model_output" || !Array.isArray(step.content)) continue;
    for (const block of step.content) {
      if (block?.type === "text" && typeof block.text === "string") parts.push(block.text);
    }
  }
  return parts.join("\n\n").trim();
}
function extractCitations(data) {
  const citations = [];
  for (const step of data?.steps || []) {
    if (step?.type !== "model_output") continue;
    for (const block of step.content || []) {
      for (const annotation of block?.annotations || []) {
        if (annotation?.type === "url_citation" && /^https?:\/\//i.test(annotation.url || "")) {
          citations.push({
            title: String(annotation.title || "Source").slice(0, 240),
            url: annotation.url
          });
        }
      }
    }
  }
  return citations;
}
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "POST method मात्र प्रयोग गर्नुहोस्।" });
  }
  const key = process.env.GEMINIAPIKEY || process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: "Script Generator का लागि Gemini API key Vercel server environment मा उपलब्ध छैन।" });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const topic = typeof body.topic === "string" ? body.topic.trim() : "";
  const context = typeof body.context === "string" ? body.context.trim() : "";
  const language = allowedLanguages.has(body.language) ? body.language : "Nepali";
  const length = allowedLengths.has(String(body.length)) ? String(body.length) : "auto";
  const style = allowedStyles.has(body.style) ? body.style : "natural conversational explainer";
  if (!topic) return res.status(400).json({ error: "विषय वा शीर्षक लेख्नुहोस्।" });
  if (topic.length > 300 || context.length > 2500) return res.status(413).json({ error: "विषय ३०० र थप निर्देशन २,५०० अक्षरभित्र राख्नुहोस्।" });

  const ip = String(req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
  const now = Date.now();
  const recent = (requests.get(ip) || []).filter((time) => now - time < 60000);
  if (recent.length >= 3) return res.status(429).json({ error: "धेरै अनुरोध भयो। एक मिनेटपछि फेरि प्रयास गर्नुहोस्।" });
  recent.push(now);
  requests.set(ip, recent);

  const lengthInstruction = length === "auto"
    ? "Choose a substantial length appropriate to the topic; do not force a short answer. Aim for a complete, detailed script."
    : "Target approximately " + length + " minutes of spoken narration. Use roughly 120–140 Nepali words per minute, or a natural equivalent for the chosen language. Do not pad with repetition.";
  const prompt = `You are an experienced journalist, researcher and broadcast scriptwriter. Create a complete, detailed, factual script in ${language}.
TOPIC: ${topic}
ADDITIONAL DIRECTION FROM THE USER: ${context || "None supplied."}
STYLE: ${style}
LENGTH: ${lengthInstruction}
CURRENT DATE: ${new Date().toISOString().slice(0, 10)}

RESEARCH AND ACCURACY RULES:
- Use Google Search to research the topic, prioritizing primary sources, official documents, credible news organizations, academic research and direct statements.
- Verify important names, dates, figures, locations and quotations against reliable sources. Prefer multiple independent sources for disputed or high-impact claims.
- Never invent facts, statistics, quotes, events, sources or URLs. If a detail cannot be verified, say so clearly or omit it.
- Clearly distinguish confirmed facts, allegations, analysis, estimates and opinion. Include relevant context and different perspectives; do not present speculation as fact.
- For recent or changing events, use current information and make the "as of" date clear.
- Make the narration sound like a knowledgeable person explaining the subject naturally to a viewer, not like a generic AI list. Use smooth transitions, a strong but accurate opening, detailed body sections, and a meaningful conclusion.
- Explain technical terms simply. Include causes, background, consequences, examples and why the topic matters where relevant.
- Do not repeat the same point to inflate length. Avoid fabricated dramatic claims and clickbait.
- Put the complete narration first, with a suitable title and clear section headings. End with a concise "स्रोत तथा थप अध्ययन" section listing the most useful source names and URLs found. Inline citations should be used where supported.
- If reliable research is insufficient, state the limitations in the script instead of pretending the topic is fully verified.
Return the script only; do not describe these instructions.`;

  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(90000),
      body: JSON.stringify({
        model: MODEL,
        input: prompt,
        tools: [{ type: "google_search" }],
        store: false
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = data?.error?.message || "Gemini research request failed.";
      return res.status(response.status === 429 ? 429 : 502).json({
        error: "AI सेवा उपलब्ध भएन: " + String(message).slice(0, 300)
      });
    }
    const script = extractText(data);
    if (!script) return res.status(502).json({ error: "AI ले स्क्रिप्ट फर्काएन। फेरि प्रयास गर्नुहोस्।" });
    return res.status(200).json({ script, citations: extractCitations(data) });
  } catch (error) {
    console.error("Script generation failed:", error);
    return res.status(502).json({ error: "अनुसन्धान सेवा जोडिन सकेन। इन्टरनेट वा API सेटिङ जाँच गर्नुहोस्।" });
  }
};
