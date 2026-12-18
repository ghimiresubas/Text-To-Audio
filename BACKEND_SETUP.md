# TEXT TO AUDIO — Backend foundation

## Current state
- The existing browser-based SanoTTS engine and website UI are unchanged.
- `/api/tts` is a serverless POST endpoint scaffold with input validation and no-store/security headers.
- The endpoint intentionally returns `503 TTS_PROVIDER_NOT_CONFIGURED` until a compatible provider is selected and its terms are checked.
- No Google AI Studio/Gemini request is made. The existing `GEMINIAPIKEY` environment variable is not read, exposed, or modified.

## Request shape
```json
{
  "text": "नमस्कार।",
  "language": "ne-NP"
}
```

Supported language codes: `ne-NP`, `en-US`, `hi-IN`.

## Before enabling a provider
1. Confirm that the provider permits the account holder's age and intended use.
2. Review the provider's current API documentation, privacy terms, pricing and free-tier limits.
3. Implement its exact request/response contract server-side in `api/tts.js`.
4. Store credentials only as Vercel server-side environment variables. Never put them in `app.js`, HTML, or browser-visible configuration.
5. Test the endpoint and generated audio before connecting the frontend.

Until those steps are completed, use the existing browser-based voice generation on the website. This scaffold is not itself a natural-voice generator.
