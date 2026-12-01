# Persian continuous voice

This package includes the iPhone microphone fix and upgrades deployed source `1610784042e673d5b10ca0268ed008136dd614ea` directly or the existing iOS voice release `c27eac7ca1f418e0d5914db4892e59e500ac19a5`. It keeps the approved renderer, current chat routes, private memory, history and the current chat key and budget. The natural voice provider is disabled unless the authorized operator enables it following separate Creator approval.

## Install

Verify the outer archive with the manifest SHA-256. From the extracted bundle on the authorized Ubuntu host:

```bash
sudo bash ./install.sh "$PWD" --duplex-voice
```

The installer validates the deployed source, backs up current SQLite state, replaces only the JARVIS code, restarts `jarvis-gc01.service` and verifies the new source through the existing private ingress. If verification fails it restores the prior code. It does not configure or call a model or speech provider. For code rollback after a successful install, use the previous directory printed by the installer and the [existing rollback commands](IOS_VOICE.md#rollback). Keep the current database, paid accountings and private keys.

## What the optional speech path implements

- One explicit, foreground continuous session opens the microphone and the audio context from the same tap. On iOS with the Audio Session API, combined capture and output uses `play-and-record`. An AudioWorklet keeps input active during playback and supplies local voice activity detection. Capture requests browser echo cancellation and keeps pre-roll so the beginning of a word is less likely to be clipped.
- After speech and silence are detected, the recorded turn is sent as mono 16 kHz WAV with `language_code=fa`. Silence stays on the device. Each clip is bounded to 12 seconds. The transcript goes through the selected chat model and the existing per-request paid confirmation. Selected private memory is supplied only once. History is committed before synthesis.
- Only a fresh, single-use, session-bound permit for a just-saved reply allows synthesis. The configured voice returns bounded MP3 to the original browser. A single unlocked audio context decodes each short reply immediately on arrival. The response is buffered before decode. Nabeghe does not document realtime audio streaming through these routes, so this is a turn-based provider pipeline with simultaneous input and barge-in in the browser. Latency and echo rejection on real hardware are still unmeasured.
- The existing face consumes actual mic and playback levels. It moves through idle, listening, thinking and speaking with retained device-motion preferences. Sustained speech while thinking or playing interrupts the current operation and carries the new utterance forward. After playback ends the microphone is already listening again. Leaving the view, backgrounding, logout, Guardian pause, explicit stop and session timeout close or cancel the voice session. Cancellation cannot reverse a request the provider already accepted.
- The explicit **device voice** controls preserve the browser route. When the natural voice is disabled or fails, the provider path does not switch automatically to browser synthesis. Typed replies and keyboard dictation remain available.

## Provider evaluation

| Candidate | Verified from public documentation | Before approval |
| --- | --- | --- |
| Nabeghe STT | `/v1/audio/transcriptions`, `nabeghe/transcribe`, multipart `language_code=fa`, audio quote endpoint | Verify authorized account eligibility, WAV acceptance, response `text`, and the transcription quote schema with the account or provider. Published example uses MP3. |
| Nabeghe TTS | `/v1/audio/speech`, Persian input, voice IDs from `GET /v1/audio/voices`, `audio/mpeg` and audio quote endpoint. Public aliases include `nabeghe/voice-eco`, `nabeghe/voice` and `nabeghe/voice-hd`. | Verify the actual model behind the chosen route, an exact Iranian Persian masculine voice ID, cost, available quota, rights, privacy and handling of audio and text. |
| ElevenLabs | Eleven v3 lists Persian. Scribe lists Persian transcription. | Confirm which Nabeghe route, if any, exposes those exact models. Select an authorized native Iranian Persian masculine voice and compare the phrasing at conversational speed. |
| Gemini | Google documents Iranian Persian TTS and lists masculine voices such as Charon and Orus. | Confirm a Nabeghe mapping and the account-specific voice identifiers. Start the listening comparison with Charon as the professional baseline and evaluate the warmth and pronunciation against the ElevenLabs candidate. |

Official sources [Nabeghe](https://nabegheapi.ir/api-docs) · [ElevenLabs models](https://elevenlabs.io/docs/overview/models) · [ElevenLabs STT](https://elevenlabs.io/docs/overview/capabilities/speech-to-text/) · [Gemini speech generation](https://ai.google.dev/gemini-api/docs/speech-generation) · [Google voice profiles](https://docs.cloud.google.com/text-to-speech/docs/gemini-tts)

No public Nabeghe evidence identifies an ElevenLabs or Gemini mapping for its voice aliases. A warm, professional masculine JARVIS profile therefore remains a listening acceptance decision. Compare non-private samples including Persian names, numbers, dates and mixed Persian/English text. Check the first audible response and interruption on physical iPhone Safari and the installed PWA. No speech charge or direct inference was made to evaluate this release.

## After separate Creator authorization

Use the approved Nabeghe account's read-only catalog and voice list to identify the exact models and masculine voice. Verify the account tariff, retention settings and the quote schemas. This adapter sends transcription quote JSON `{model, duration}` in whole seconds rounded up and synthesis quote JSON `{model, input, voice}`. It accepts a positive integer `estimated_rial` with `ok: true`, within both a per-request and a cumulative local allocation. If the account contract differs, leave closed pending an adapter correction. The local ledger deducts approved quote amounts before dispatch and does not refund uncertain attempts. It is not a provider debit cap. There is no automatic retry or fallback.

After approval, provision the speech key separately in an existing service-owned, mode-0600 file outside Git. Put `voice-duplex.json` in the existing private `JARVIS_STATE` as a service-owned mode-0600 file. This illustrative configuration is deliberately disabled:

```json
{
  "creatorApproved": false,
  "language": "fa",
  "keyFile": "/absolute/private/path/to/nabeghe-speech.key",
  "sttModel": "nabeghe/transcribe",
  "ttsModel": "nabeghe/voice-hd",
  "voice": "REPLACE_WITH_REVIEWED_VOICE_ID",
  "maxRequestRial": 0,
  "maxTotalRial": 0
}
```

Replace the example IDs and limits with the reviewed values, enable only after approval and restart `jarvis-gc01.service`. The current state path can be located with the existing private service configuration. The HTTPS staging ingress must allow approximately 520 KB for the protected transcription endpoint. The bundled Nginx template allows 2 MB. Select the model in the main chat or voice screen and tap **گفت‌وگوی پیوسته با صدای جارویس**. Confirm that voice audio and reply text will be sent to Nabeghe. Each paid chat request still has its own existing confirmation. Stop the natural voice with its button or the microphone button. To revoke availability, use Guardian or remove the approval file and restart the Creator service. Keep the SQLite voice ledger.

Physical-device release acceptance is pending. Local tests use synthetic browser audio and a stubbed provider. They verify endpointing, silence and echo rejection, paid confirmation, playback-state transitions, barge-in, returning to listening, private reply binding and persistent quote reservations.

## Saeed quote validation hotfix

The Creator's authenticated inventory confirmed `nabeghe/transcribe`, `nabeghe/voice` and Saeed `tmjwTYKW6oHk6qNRE4fA` (male, `fa-standard`). The previous transcription quote with `{model, duration}` returned HTTP 422. Nabeghe documents the free quote endpoint and response fields but does not publish the transcription quote request body on its public API documentation page. [Nabeghe API documentation](https://nabegheapi.ir/api-docs)

Extract the dedicated hotfix, verify its published checksum, and run `sudo python3 ./activate.py` from its extracted directory. The tool skips catalog discovery. It reports only bounded, recognized validation field names and error types. Raw response bodies, echoed input, context and credentials are omitted. If a structured response unambiguously identifies a supported missing seconds field or a file, the tool checks that format once on the free quote endpoint. A file check uses synthetic silence. If the evidence is absent or incompatible, copy only the sanitized validation line for the next diagnosis.

The tool changes no files unless both live quote checks pass and the specified local limits cover the quoted rates. If a corrected format is needed, it verifies the basename, deployed base adapter hash and candidate SHA-256, then replaces only `duplex-voice.mjs` and the private voice policy. The deployed base source marker stays the same. A failed private health check restores the prior module and policy. `--check-only` leaves both untouched. Runtime continues to check the real quote before each paid dispatch. If the upstream specifically requires a file quote, runtime sends the approved speech clip to the quote endpoint as well as the actual transcription endpoint. No catalog call, synthesis, transcription or paid validation request is made by the activation tool.
