# TEXT TO AUDIO — Project notes

## Main application
- The production homepage is `index.html`.
- The primary Text-to-Speech interface is powered by `app.js` and the server-side `/api/tts` endpoint.
- Gemini is the default provider. Its API key is read only by the server from `GEMINIAPIKEY` or `GEMINI_API_KEY`.
- Optional speech providers are isolated behind `/api/tts-provider`; they appear in the interface only when their server-side credentials are configured.
- Voice availability and provider limits depend on the connected provider account.

## Security
- Keep all provider credentials in Vercel server-side Environment Variables.
- Never put API keys in browser code, HTML, public JSON, or Git commits.
- The voice catalogue endpoint reports configuration status and available voice labels, never provider secrets.

## Supported languages
The main studio offers Nepali (`ne-NP`), English (`en-US`) and Hindi (`hi-IN`). Provider support varies by language.
