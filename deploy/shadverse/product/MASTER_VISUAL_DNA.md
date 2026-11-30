# SHADVERSE master visual DNA

The signed-in main assistant is the canonical composition. The Creator approved that composition, the Tehran environment and the visual identity at `81ce536cddf22e43386e819b9d3df5528a8facb5`. The final refinement is recorded in the [luxury review](review/final-luxury/README.md). The original concept comparison remains under [Phase XVI](review/phase-xvi/).

## Shared components

| Component | Source | Contract |
| --- | --- | --- |
| Light, tint and material | `web/crystal.css` | The tinted face, beveled rim and recessed field have independent paint layers. The masked spectral rim leaves the center translucent. Use layered reflections and supported backdrop blur for selected glass surfaces. |
| Headquarters | `web/art/assistant/tehran.webp` | One original, optimized Tehran environment. Apply a route-specific viewing position and dimming so foreground text remains readable. |
| Identity | `web/art/assistant/robot.webp` and `web/identity/assistant-head.js` | The main and voice screens use the same luminous WebGL relief and moving point buffer. Guest and Gate show a quiet projection of the same identity. |
| Navigation and iconography | `web/assistant-hud.js` and `web/app.js` | Custom SVG marks use a recessed stroke, a colored bevel and a fine specular stroke. Interaction highlights preserve the glyph shape and respect reduced motion. Navigation and dock actions share the existing authorization paths. |
| Fields, dialogs and status | `web/crystal.css` | Use native inputs, selects, progress and dialog behavior. Keep focus, validation and text visible. Read availability and status from the application state. |
| Media and instruments | `web/crystal.css` | Keep the native player controls and canvas measurements within recessed optical surfaces. The video, image and audio forms retain the worker’s existing limits. |
| Persian typography | `web/style.css` | Use Vazirmatn for Persian, Space Grotesk for Latin headings, and direction isolation for names, paths and mixed text. |

## Page compositions

- The assistant preserves the reference’s central portrait, audio controls, paired status and greeting panels, and command dock. Chat and conversation history remain a dedicated secondary area with their original composer and context.
- Persian Gate places the form beside the quiet projection on wide screens, with the form and safe-area controls reflowing on handheld layouts. Guest discovery and contextual authentication retain independent entry flows.
- Voice uses the same identity and audio engine in a focused voice console. Vision reserves the main area for camera, screen or uploaded media and its permission controls.
- Workspace keeps its independent tab navigation, project board, document viewer, memory, skills and reminders. Long evidence and file content remain readable at narrow widths.
- Creative Studio has distinct panels for provider admission, the local editing bench and the private output queue. Research and meetings keep their source and workflow controls near the active content.
- Creator administration retains its section index and real reports, account and model states. The settings view retains live browser instruments and capability checks. Plan cards represent existing entitlement data.

## Rendering and limitations

The approved robot and environment WebPs retain their original bytes. The renderer protects the eyes, nose bridge and lips with local motion restraints. Depth-based lighting strengthens facial definition and the eye highlight follows the existing cyan pixels. The voice envelope drives inward listening and outward speaking movement, while the thinking state circulates light near the established contours.

WebGL keeps its 17,500-point wide and 10,500-point compact limits. Active drawing targets 30 and 24 updates per second respectively, with DPR capped at 1.5. The Canvas 2D fallback keeps up to 3,100 independently moving points. Offscreen and hidden portraits suspend drawing. Reduced motion holds a static image for the current state.

The face is a shallow, frontal optical relief. Its lighting and glass refraction are screen-space approximations. Native blur and spectral masks fall back to simpler borders and reflections where unsupported. The [performance report](review/final-luxury/performance.md) records draw rates, frame-time variation, CPU and memory on this host.

The reference comparison uses the exact local reference selected by the Creator. The inline concept attachment did not expose a downloadable file to the workspace. Git contains the implemented browser capture and the comparison viewer, and the viewer reads the selected reference locally. No personal avatar, face data or account credentials were used for the artwork or the browser evidence.

## Local review

Build the product and run `node tests/master-visual.mjs review/final-luxury --details` from this directory with Node.js 24, Chromium, Playwright and FFmpeg available. Set `JARVIS_OCR_TESSDATA` to a reviewed Tesseract directory with at least English available for the document review. The script starts an isolated loopback instance, creates synthetic accounts and records, and keeps external provider routes closed. Device widths describe browser emulation. Production, physical-device voice and provider inference require separate acceptance.

See the [review index](review/final-luxury/README.md) for screenshots, recordings and validation results.
