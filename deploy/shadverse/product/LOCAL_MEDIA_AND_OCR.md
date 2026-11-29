# Optional private media and OCR workers

Conventional editing uses system FFmpeg. Tesseract recognizes printed text. These are local transformations on uploaded files. Generative image, video and audio capabilities are still provider-disabled. The Creator Studio presents only encoders that are present. The document panel presents only languages and PDF support discovered at startup.

## Local capabilities and limits

| Operation | Scope |
| --- | --- |
| Image | PNG, JPEG and WebP intake. Preserve aspect ratio on resize or crop from center. Output PNG, JPEG or WebP up to 640 × 640. |
| Video | MP4 or WebM intake. Trim up to 12 seconds. Optionally compose two clips from the same owned project side by side. Burn one timed Unicode cue using an available Arabic shaping font. Export MP4 or WebM. |
| Audio | WAV, Opus and MP3 intake. Trim up to 20 seconds, adjust volume from zero to twice the input level, convert to 16 kHz mono WAV or Opus. |
| Asset custody | Upload through Workspace → Files, then choose an owned asset in Studio. Input files share the existing one-MiB and owner storage quotas. The Studio queue uses the existing owner job history, download authorization, digest, cancellation and retry controls. Completed assets remain limited to two MiB. |
| OCR | Explicit command from the private file panel. English and Persian are selected separately. One image or up to three scanned PDF pages, with bounded raster dimensions and extract size. Shows source labels and mean Tesseract word scores. This score is a recognition signal, not a measured probability of correctness. |
| Search and export | OCR results can be filtered and exported as UTF-8. Up to 16,000 characters per document/language are indexed privately. Workspace search returns the matched document and never OCR text from another owner. Moving the document changes its search scope. Deleting the file removes its index. Extracted text follows private SQLite backup custody. |

Input sizes and short clips are intentional for the current host profile. A timed cue is burned into the exported pixels. Editable multi-cue subtitle tracks, arbitrary composition, long media, font selection and batch processing remain open. The spreadsheet, report and original file paths still work when OCR is disabled.

## Dependencies and licenses

Configure only on an approved private runtime. No dependencies or weights are installed or downloaded by JARVIS. Set `JARVIS_MEDIA_LOCAL=1` to probe the installed FFmpeg. Set `JARVIS_OCR_TESSDATA` to an absolute, operator-controlled directory with approved trained data. Both settings default off. Neither worker is enabled for commercial customer runtimes. The existing optional document writer is separately enabled with `JARVIS_DOCUMENT_PYTHON`.

- Linux, `/usr/bin/python3`, `/usr/bin/prlimit` from util-linux, and `libseccomp.so.2` are required for both new workers. Only fixed binaries may be launched. No shell is invoked.
- FFmpeg must support the selected codecs. The tested Debian build used FFmpeg 7.1.5 with GPL enabled, including libx264. Ubuntu 24.04 packaging may differ. Probe its exact FFmpeg, codec licensing and applicable redistribution or patent terms independently. Caption support uses the Noto Sans Arabic font at `/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf` under SIL OFL 1.1 and FFmpeg's shaping-enabled drawtext filter. [FFmpeg license](https://ffmpeg.org/legal.html) · [Noto Sans Arabic](https://github.com/notofonts/arabic)
- Tesseract and the tested `tessdata_fast` files are Apache 2.0. Verify model provenance and hashes before installing. Poppler's `pdftoppm` is GPL and is needed only for PDF rasterization. [Tesseract and model license](https://github.com/tesseract-ocr/tessdata_fast/blob/87416418657359cb625c412a48b6e1d6d41c29bd/LICENSE) · [Poppler](https://poppler.freedesktop.org/)
- Tested Tesseract data revision `87416418657359cb625c412a48b6e1d6d41c29bd`. SHA-256 `7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2` for `eng.traineddata` and `db1c0a91208aff00d3cf1ed2c1d23f76419afd5f024688b4f71adc3f2ce4a505` for `fas.traineddata`.

## Capacity and protection

The core Node and SQLite product runs with both optional workers off. There is one active Studio worker, with at most 24 pending/running jobs in its process and 12 retained jobs per owner. FFmpeg reports processed seconds for active video and audio when available. One OCR operation runs at a time. OCR time is capped at 24 seconds. Native subprocesses receive one thread where supported, a 12-second wall deadline, eight seconds of soft CPU time, a 768-MiB virtual address limit, an eight-MiB file limit and a sanitized environment. Use private temp storage. Per-job scratch is removed after completion, cancellation or handled failure. Restore resets in-progress jobs through the existing product procedures. Configure a service-owned transient directory and clean abandoned scratch after a hard server crash.

The sandbox denies process socket creation and connection, including access to localhost, and the test suite exercises this with a synthetic HTTP/WAV fixture. This is a network restriction, not complete filesystem isolation. Keep the operator-reviewed optional processors under a non-root principal with filesystem policy, restricted scratch and no shared Gateway authority. A native parsing defect should never expose an upstream credential. On Ubuntu 24.04, verify the exact binaries, syscall policy, configured service limits and headroom on the approved isolated candidate before activation.

On the local Linux test host pinned to two CPU cores, the synthetic API's image, combined video and audio outputs each completed in about 0.12 seconds. Persian image OCR took about 0.06 seconds and the single-page English PDF about 0.33 seconds. Peak child RSS for the harness including headless Chromium was about 144 MiB. This is a peak for a child process, not total service memory. The full harness used 7.36 CPU seconds. This does not measure concurrent worst-case documents, swap pressure or the Ubuntu target. On a 2-vCPU, 3.8-GiB RAM host with 2 GiB swap, qualify the core first. Then admit one optional worker at a time with resource and latency telemetry. Keep large model workloads off that host.

The HTTP fixture and a real Chromium session checked private ingestion, Studio controls, Persian OCR, downloads, workspace indexing and removal. FFprobe and decoded samples confirmed the dimensions, H.264 composition, cue appearance, audio duration and gain. Additional direct adapter checks decoded aspect-preserving PNG and JPEG outputs and a VP9 WebM export. Independent Office readers opened the generated DOCX and XLSX. [Fixtures and product outputs](review/phase-xiv/README.md)

## Generative adapter decision

The Studio's provider-independent generator contract continues to require a pinned model and revision, exact allowed output, commercial licensing, zero external price, quota, retention review and no paid fallback. Conventional FFmpeg work uses a separate asset-based path. Small CPU diffusion/ONNX image models and local neural audio candidates were considered but no model and weights combination had both resource evidence on the target and a reviewed commercial license. Free video generation was likewise not admitted. No weights or generation engine were installed. The previous candidate review found that SDXL needs separate capacity and an exact weights review, Wan2.1 T2V-1.3B lists roughly 8.19 GB of VRAM, Piper is speech-only with voice-specific terms, and AudioCraft's official weights are noncommercial. A later candidate needs CPU/RAM, license, quality and cancellation evidence with a synthetic prompt in an isolated runtime. [Provider candidate evidence](STUDIO_PROVIDERS.md)
