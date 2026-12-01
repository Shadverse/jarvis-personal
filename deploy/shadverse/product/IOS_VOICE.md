# iPhone and cross-browser Persian voice

This package upgrades the deployed source `1610784042e673d5b10ca0268ed008136dd614ea`. It reuses the installed Creator service, approved artwork and current model selection. It preserves the configured Nabeghe key, emergency stop, SQLite budget, memory, conversations and tenant boundaries.

## Install

Verify the outer archive's SHA-256 from the release manifest. From the extracted bundle on the authorized Ubuntu host, run:

```bash
sudo bash ./install.sh "$PWD" --ios-voice
```

The installer requires the exact deployed revision. It backs up SQLite, swaps only JARVIS code, restarts `jarvis-gc01.service` and checks the exact new source via its existing local ingress. It restores the prior code if that check fails. It preserves the existing activation files and makes no speech or model request.

## Use on an iPhone

1. Open JARVIS over HTTPS in Safari or launch its installed home-screen app. Keep it in the foreground. Sign in, choose the desired route in the main chat or voice screen and tap the microphone.
2. Allow microphone access when prompted. The tap opens microphone permission immediately. JARVIS releases that stream before the browser recognizer takes over. The voice session requires both browser permission and authenticated server admission. If Safari blocks capture, check this site's **Microphone** permission and reopen the app.
3. When the browser offers verified on-device Persian recognition, JARVIS prefers it. Safari and other browsers may instead offer their own speech service. JARVIS asks separately before using that service, because it may send audio to the browser or device vendor. If the interface is unavailable, the service fails, or permission is denied, use the displayed text field with Persian keyboard dictation where the device supports it. The field also accepts typing. Review the text and submit. JARVIS receives a transcript and does not upload raw audio.
4. A selected paid route requires the existing confirmation after each transcript, including continuous voice. Declining preserves the transcript for review and sends no model request. The server applies the same authentication, session, Guardian, budget and replay checks as for paid text.
5. The reply appears in history. Playback uses a Persian local voice installed on the device. If autoplay is blocked, tap **پخش پاسخ فارسی**. If the device offers no local Persian voice, read the text reply. Android and desktop use the same capability checks. Actual recognition, OS keyboard dictation and installed voices vary by device, browser and OS language support.

No external speech provider or paid speech service was added. Physical iPhone Safari, standalone PWA and Android microphone and speaker behavior still require device acceptance. Browser regressions use synthetic API and speech fixtures.

## Rollback

Take the previous directory printed by the installer and set `previous` to that exact path. Set `live` to the same path without the `.previous-…` suffix. Keep current private data and the paid authorization and accounting files.

```bash
sudo systemctl stop jarvis-gc01.service &&
sudo mv -T -- "$live" "$live.ios-voice-disabled" &&
sudo mv -T -- "$previous" "$live" &&
sudo systemctl start jarvis-gc01.service &&
sudo systemctl is-active --quiet jarvis-gc01.service
```
