# Multi-provider voice and automation foundation

## Safe rollout
This feature is being introduced on the `feature/multi-provider-voice-automation` branch. It does not replace the current production TTS route or change existing pages.

## Provider responsibilities
- Gemini TTS: primary speech synthesis provider (existing `/api/tts`).
- ElevenLabs: optional secondary provider. It must be configured with a server-side `ELEVENLABS_API_KEY` and explicit voice-ID mappings before it can be enabled.
- Composio: automation/integration layer only. It is not a TTS engine. Add `COMPOSIO_API_KEY` only after a Composio workflow is selected and its connection/auth flow is implemented.

## New endpoint
`GET /api/voice-catalog` returns non-secret provider configuration status, voice IDs and language catalogue. It never returns API keys.

## Environment variables
- `GEMINI_API_KEY` (or existing `GEMINIAPIKEY`): existing Gemini TTS credential.
- `ELEVENLABS_API_KEY`: optional; not yet used by the current TTS route.
- `COMPOSIO_API_KEY`: optional; not yet used by a workflow.

Do not add secret values to GitHub, browser JavaScript, HTML, or public JSON. Configure secrets only in the Vercel project's server-side Environment Variables.

## Current limitations
- The existing `/api/tts` endpoint still enables only Nepali, Hindi and English.
- The UI's 15 displayed Gemini voice options do not all pass the current backend allow-list. This mismatch must be fixed in a separately tested change before enabling all 15.
- Additional languages are marked planned, not available, until actual provider support and pronunciation quality are tested.
- The existing WAV chunk assembler assumes compatible PCM WAV chunks. A secondary provider must return a normalized WAV/PCM stream or use a separately tested transcoding step before it can be selected by the current UI.
- Composio integration requires a selected workflow and OAuth/app connection. Merely adding an API key does not connect a user's Google Drive, GitHub or other account.

## Validation checklist
1. Confirm `/api/voice-catalog` responds with JSON and no secrets.
2. Test current `/api/tts` with short Nepali, Hindi and English samples.
3. Test all advertised voice IDs against the live provider before enabling them in the UI.
4. Validate WAV headers, sample rate, channel count, byte rate, data chunk length and final duration after multi-chunk assembly.
5. Add the secondary provider only after its audio output is normalized and end-to-end playback/download passes.
6. Add Composio workflows only after OAuth permissions and user consent are reviewed.
