# SHADVERSE JARVIS | Voice screen review

Phase XV uses the existing generic CC0 robot position and normal buffer with geometry-based shading and procedural brow, cheek and jaw traces. The Gate and assistant draw a static projection. Voice retains reactive motion, density adaptation, reduced motion and Canvas fallback. [Current screenshots and recordings](review/phase-xv/README.md)


The signed-in voice screen and its local review route render the same robotic
particle head. Microphone input is analysed in the browser. The English sample is confined to visual review. The signed-in product uses on-device Persian speech where supported, with streaming text, local synthesis and text fallback. Physical device and live inference acceptance are pending. [F02 browser workflow](VOICE_VISION_DEVICES.md)

## F08 browser review

The robot uses the CC0 cropped head samples with a deterministic build subset. Existing WebGL2 point sprites use different displacement for listening, thinking and speaking. The shared Web Audio analyser drives compression or expansion from local input and playback. Individual shell points drift and side sparks move independently. The 2D fallback uses the same cloud and the reduced-motion setting suppresses continuous drift.

See the [F07/F08 review captures](review/f07-f08/README.md) and its verification metadata. Renderer, narrow viewport and audio checks use a local Chromium fixture. The review audio sample demonstrates browser signal response. Physical device performance, microphones, live inference and Creator visual acceptance remain pending.

Run `node deploy/shadverse/product/build.mjs` with the existing build
dependencies, then follow the repository's [local preview instructions](README.md).
Open «دستیار صوتی» from the product or open the generated `dist/review.html#voice`.
Microphone access requires browser permission and a secure context.

## Source and licensing

| Component | Source and use | License |
| --- | --- | --- |
| Wave visualizer | [Pipecat UI Audio Visualizer Wave](https://ui.pipecat.ai/docs/visualizers/audio-visualizer-wave), pinned at [d9f94f5](https://github.com/pipecat-ai/pipecat-ui/blob/d9f94f5f9e885e474f29a03619f8dab243382b5b/packages/registry/src/components/audio-visualizer-wave.tsx). The GLSL turbulence and the attack/release envelope were adapted into the existing renderer and browser audio path. | BSD-2-Clause, © Daily 2024–2026 |
| Robot geometry | [Mint Humanoid Robot](https://mint.gg/free-3d-models/humanoid-robot). The existing head samples supply tinted light points. The active renderer uses a deterministic subset of the point buffer. Body textures and materials are excluded. | CC0 1.0 Universal |
| Typography | Self-hosted [Vazirmatn](https://github.com/rastikerdar/vazirmatn) and [Space Grotesk](https://github.com/floriankarsten/space-grotesk), with the existing notices under `web/fonts/`. | SIL OFL 1.1 |
| Playback sample | Existing offline-generated English Flite `kal` sample. Attribution is documented in [the renderer notes](RENDERING.md#dependencies-assets-and-reproduction). | [Flite notices](https://github.com/festvox/flite) |

The app and standalone preview include [the voice asset notices](web/identity/VOICE-NOTICES.txt).
The [sampler](art-tools/sample-robot.py) pins the reviewed GLB by SHA-256 and
reproduces the cropped buffers using NumPy and Pillow.

SHADVERSE ©
