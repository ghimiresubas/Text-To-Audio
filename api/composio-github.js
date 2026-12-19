const { isAdminRequest, sameOrigin } = require("../lib/admin-session");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "POST method मात्र प्रयोग गर्नुहोस्।" });
  }
  if (!sameOrigin(req) || !isAdminRequest(req)) {
    return res.status(401).json({ error: "Admin login आवश्यक छ।" });
  }

  const apiKey = process.env.COMPOSIO_API_KEY;
  if (!apiKey) return res.status(503).json({ error: "COMPOSIO_API_KEY Vercel environment मा भेटिएन।" });

  const forwardedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  const configuredHost = process.env.APP_BASE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || forwardedHost;
  const baseUrl = /^https:\/\//i.test(configuredHost) ? configuredHost : "https://" + configuredHost;
  let callbackUrl;
  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== "https:") throw new Error("HTTPS required");
    callbackUrl = new URL("/admin.html?github=connected", parsed.origin).toString();
  } catch (_) {
    return res.status(503).json({ error: "APP_BASE_URL वा Vercel production URL सेटिङ जाँच गर्नुहोस्।" });
  }

  try {
    const headers = { "Content-Type": "application/json", "x-api-key": apiKey };
    const sessionResponse = await fetch("https://backend.composio.dev/api/v3/tool_router/session", {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        user_id: "subas-text-audio-owner",
        toolkits: { enabled: ["github"] },
        manage_connections: { enable: true, callback_url: callbackUrl }
      })
    });
    const sessionData = await sessionResponse.json().catch(() => ({}));
    if (!sessionResponse.ok || !sessionData.session_id) {
      console.error("Composio session creation failed:", sessionResponse.status);
      return res.status(502).json({ error: "Composio session बनाउन सकेन। API key permission र Composio project जाँच गर्नुहोस्।" });
    }

    const linkResponse = await fetch(
      "https://backend.composio.dev/api/v3/tool_router/session/" + encodeURIComponent(sessionData.session_id) + "/link",
      {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ toolkit: "github", alias: "SUBAS TEXT AUDIO GitHub", callback_url: callbackUrl })
      }
    );
    const linkData = await linkResponse.json().catch(() => ({}));
    if (!linkResponse.ok || !linkData.redirect_url) {
      console.error("Composio GitHub link creation failed:", linkResponse.status);
      return res.status(502).json({ error: "GitHub Connect Link बनाउन सकेन। Composio मा GitHub toolkit/auth config जाँच गर्नुहोस्।" });
    }

    return res.status(200).json({ redirectUrl: linkData.redirect_url });
  } catch (error) {
    console.error("Composio GitHub connection error:", error);
    return res.status(502).json({ error: "Composio सेवासँग सम्पर्क हुन सकेन।" });
  }
};
