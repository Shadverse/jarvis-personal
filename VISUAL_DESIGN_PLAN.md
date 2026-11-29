# SHADVERSE Cinematic Glass UI

The Creator approved the visual direction during F04. Implementation belongs to F07 and F08. The visual release requires separate Creator acceptance.

## Design direction

- Use premium cinematic glass with a near-black base, deep purple surfaces and ice-blue accents.
- Place Persian-first navigation on the right. Use legible Persian typography, correct RTL reading order and readable bidirectional content.
- Start with mobile layouts. Keep primary controls reachable, readable and keyboard accessible across viewport sizes.
- Use lightweight motion and respect reduced-motion preferences. Keep the robotic particle identity and SHADVERSE branding consistent across surfaces.
- Preserve working workspace routes, access controls and entitlement messaging when implementing visual changes.

## Candidate references

| Candidate | Intended use |
| --- | --- |
| ORBIT OS | Main spatial workspace |
| GLIMMER | Glass navigation, login and floating cards |
| NEXUS | Creator administration |
| ARWES | Futuristic motion and cinematic HUD |
| AETHER | Voice environment and particle effects |

Each reference is a design candidate. Before copying code or assets in F07 or F08, record its exact repository and revision, verify the relevant license, inspect actual screenshots or a working demo, assess maintenance and compatibility, and document attribution. Prefer eligible components that fit the existing application framework. Keep the existing framework and lightweight rendering path.

## F07 and F08 source review

| Reference | Evidence and decision |
| --- | --- |
| ORBIT OS | The approved label did not include a unique upstream repository. Repository lookup was unavailable through the environment proxy. The spatial layout and orbit artwork are authored in the existing vanilla application. |
| GLIMMER | No exact licensed navigation or card source could be verified from the supplied label. The existing shared glass primitives were refined in CSS. |
| NEXUS | No exact repository, asset license or demo could be tied to the supplied label. The Creator Command Center retains existing product controls and uses the shared glass system. |
| ARWES | Verified the [upstream repository and preview](https://github.com/arwes/arwes/tree/53a0daf723c9825f9a4e699817e3e7b5cbc19eed) and [MIT license](https://github.com/arwes/arwes/blob/53a0daf723c9825f9a4e699817e3e7b5cbc19eed/LICENSE). The README describes the framework and links its demonstration. The interactive demo was unavailable through the proxy. The product uses its own CSS lighting and HUD to avoid importing the framework or adding a dependency. |
| AETHER | The supplied label could not be matched to a verified repository and license. Voice uses the existing WebGL2, Canvas 2D and local Web Audio pipeline. |

The robot uses the existing Mint Humanoid Robot head samples under CC0 1.0. The checked-in sampler pins the original asset by digest, and the original live asset page was unavailable in this environment. The runtime uses a deterministic subset of the existing packed samples, applies point lighting and independent GPU motion, and uses the existing BSD-2-Clause Pipecat-derived envelope. Typography uses the existing SIL OFL 1.1 Vazirmatn and Space Grotesk files. The orbit artwork, shared surface layers and lighting are SHADVERSE-authored. [Runtime notices](deploy/shadverse/product/web/identity/VOICE-NOTICES.txt)
