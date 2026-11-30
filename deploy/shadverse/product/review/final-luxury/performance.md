# Final luxury performance evidence

The approved baseline and candidate used the same loopback review route, Chromium 156.0.8078.79 and ANGLE Vulkan SwiftShader on this Linux host. Each profile was sampled in three consecutive windows of at least 2.5 seconds. The desktop profile used a 1440 × 900 viewport at DPR 1 without throttling. The mobile profile used 390 × 844 at DPR 2 with 4× renderer CPU throttling. Both capped portrait raster DPR at 1.5.

| Median across three windows | Desktop baseline | Desktop candidate | Mobile baseline | Mobile candidate |
| --- | ---: | ---: | ---: | ---: |
| Portrait draws/s | 1.59 | 1.43 | 7.45 | 9.20 |
| 95th-percentile browser callback interval | 2,350 ms | 2,533 ms | 200 ms | 200 ms |
| Browser CPU seconds per elapsed second, across processes | 2.09 | 2.06 | 2.01 | 2.03 |
| Summed Chromium process RSS | 759 MiB | 749 MiB | 706 MiB | 702 MiB |
| Points per draw | 17,500 | 17,500 | 10,500 | 10,500 |

Candidate desktop draw rate varied from about 1.4 to 13.8/s across the three windows, so this host does not establish smooth desktop motion or a desktop speedup. The compact viewport submitted more draws in this run. These measurements count JavaScript submissions and browser callbacks. They do not count frames presented by a physical display. Summed RSS may count memory shared between browser processes.

Both profiles stopped producing portrait draws offscreen and resumed when visible. Forced Canvas 2D used 3,100 points and held steady under reduced motion. The approved robot and Tehran assets are unchanged at 235,944 and 135,958 bytes. Drawing avoids redundant canvas resizes and unchanged audio-style writes and uses bounded mobile and desktop cadence.

Audio amplitude comes from the existing Web Audio microphone test and preview sample. Browser speech recognition and synthesis use the product's state cues. Browser synthesis does not expose waveform amplitude to this renderer. The optical material uses layered CSS, masks and localized SVG displacement with fallback edges. The face remains a frontal relief. Physical Safari, hardware GPU cadence, thermal or battery performance, and private staging acceptance remain pending.

[Baseline measurements](baseline-performance.json) · [Candidate measurements](candidate-performance.json)
