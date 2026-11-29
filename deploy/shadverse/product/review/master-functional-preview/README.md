# Creator visual review

Actual Chromium captures of the local JARVIS build at `b9699643420e7363fa55d72e82d09facb4764b51`. A disposable account and synthetic Persian conversation were used. The existing glass interface, RTL styles and generic particle renderer are unchanged. Creator visual approval remains pending.

| Product view | Browser capture |
| --- | --- |
| Persian Gate, 1440 × 900 | [Persian Gate](persian-gate.webp) |
| Assistant, 1440 × 900 | [Desktop assistant](desktop-assistant.webp) |
| Voice, 1440 × 900 | [Desktop voice](desktop-voice.webp) |
| Assistant, 390 × 844 | [Mobile assistant](mobile-assistant.webp) |
| Open navigation, 390 × 844 | [Mobile navigation](mobile-navigation.webp) |

The existing visual harness passed at 1440, 768, 390, 375 and 320 CSS pixels. It verified RTL layout and the WebGL particle animation's idle, listening, thinking and speaking state controls. It also verified amplitude from the bundled audio sample and the Canvas 2D fallback. Physical hardware and live inference acceptance remain open.

Reproduce from the product directory with `node build.mjs` and `node tests/cinematic-review.mjs /absolute/local/review-directory`.
