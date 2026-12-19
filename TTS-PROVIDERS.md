# Optional TTS provider configuration

Gemini remains the default engine and continues to use the existing `GEMINIAPIKEY` or `GEMINI_API_KEY` variable and the existing 15 Gemini voices. The additional providers are isolated behind `/api/tts-provider`; the existing `/api/tts` Gemini endpoint is unchanged.

Add only the credentials for providers you intend to use in **Vercel → Project → Settings → Environment Variables**. Select Production and Preview as appropriate, then redeploy after saving. Never place these values in browser code or commit them to GitHub.

| Provider | Required Vercel variables | Optional voice/model variables |
|---|---|---|
| Google Cloud TTS | `GOOGLE_CLOUD_TTS_API_KEY` | `GOOGLE_CLOUD_TTS_VOICE` |
| Microsoft Azure TTS | `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` | `AZURE_SPEECH_VOICE` |
| Amazon Polly | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | `AWS_REGION` (defaults to `ap-south-1`), `AWS_POLLY_VOICE_ID` |
| ElevenLabs | `ELEVENLABS_API_KEY` | `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL_ID` |
| Cartesia | `CARTESIA_API_KEY` | `CARTESIA_VOICE_ID`, `CARTESIA_MODEL_ID`, `CARTESIA_API_VERSION` |
| Deepgram Aura | `DEEPGRAM_API_KEY` | `DEEPGRAM_MODEL` |

## Language and voice notes

- Gemini keeps its existing 15 voices and remains selected by default.
- Google Cloud uses the selected locale and can use a voice name configured in `GOOGLE_CLOUD_TTS_VOICE`.
- Azure uses locale defaults: Nepali `ne-NP-HemkalaNeural`, Hindi `hi-IN-SwaraNeural`, English `en-US-JennyNeural`. Set `AZURE_SPEECH_VOICE` to override.
- Amazon Polly is enabled for Hindi and English in this adapter. Nepali is rejected with a clear message because a Nepali Polly voice is not available here.
- ElevenLabs uses `eleven_multilingual_v2` unless overridden. Set the voice ID from your own ElevenLabs account.
- Cartesia uses Sonic 3.6 and a documented sample voice ID unless overridden. Confirm the selected model supports your target language in your Cartesia account.
- Deepgram Aura is enabled for English and Hindi. Nepali requests are rejected with a clear message.

All additional providers are expected to return WAV audio to the existing player. Provider credentials are checked server-side and are never included in the public voice-catalog response. API quotas, billing and provider language availability remain subject to each provider's current account terms.

## Safe rollout

1. Deploy this branch as a Vercel Preview.
2. Test Gemini first to confirm the existing path still works.
3. Add one provider's credentials to Vercel Preview only.
4. Test each provider and language with short, non-sensitive sample text.
5. Promote to Production only after preview tests pass.

The current repository homepage does not contain a Script Generator interface or API route. This change does not delete or modify any script-generation files; it also does not recreate a Script Generator that is absent from the current main-branch snapshot.
