# F07 and F08 visual review

[Open the contact sheet](contact-sheet.webp). These are actual Chromium captures from the local application using a temporary synthetic Creator account, synthetic projects and a synthetic vision frame. The individual WebP images retain each capture’s dimensions. The plans capture covers the full page. No real account, personal portrait or production environment was used.

| File | Screen | Capture dimensions |
| --- | --- | --- |
| [01-guest.webp](01-guest.webp) | Guest homepage | 1440 × 900 |
| [02-persian-gate.webp](02-persian-gate.webp) | Persian Gate | 1440 × 900 |
| [03-assistant.webp](03-assistant.webp) | Main assistant | 1440 × 900 |
| [04-voice.webp](04-voice.webp) | Robotic voice identity | 1440 × 900 |
| [05-vision.webp](05-vision.webp) | Vision with synthetic frame | 1440 × 900 |
| [06-workspace.webp](06-workspace.webp) | Workspace | 1440 × 900 |
| [07-creator.webp](07-creator.webp) | Creator Command Center | 1440 × 900 |
| [08-plans.webp](08-plans.webp) | Free / Pro / Ultra | 1440 × 1360 |
| [09-mobile-assistant.webp](09-mobile-assistant.webp) | Mobile assistant | 390 × 844 |
| [10-mobile-login.webp](10-mobile-login.webp) | Mobile Persian Gate | 390 × 844 |
| [11-mobile-navigation.webp](11-mobile-navigation.webp) | Mobile navigation | 390 × 844 |

To generate original PNGs from the local product, build the bundle and run:

```sh
node deploy/shadverse/product/build.mjs
node deploy/shadverse/product/tests/cinematic-review.mjs /absolute/private/review-output
```

These images are delivered for Creator review. Physical device, visual and live inference acceptance are pending.
