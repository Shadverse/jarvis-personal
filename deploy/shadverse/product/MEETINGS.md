# Private meeting records

Meetings uses owned Workspace projects. The Creator and active Pro or Ultra customers can create a meeting with one of four mode labels, a participant count and a retention period of 7, 30 or 90 days. All modes support private manual entry and optional foreground microphone recording. Camera and participation channels remain disabled.

To start manual entry the account must attest that all participants have consented to private note-taking and retention. Receipt is timestamped. Pause blocks new entries, resume continues the same record, and stop closes it. Use Withdraw consent if a participant withdraws permission. It closes the meeting and rejects new audio chunks. Deleting or expiring a record removes its notes and exports. Meetings persist between service restarts until their retention deadline.

Transcript segments are entered explicitly with a relative timestamp, a participant number and a speaker uncertainty flag. The product does not identify speakers or transcribe audio. Summaries, decisions and action items are manually provided. Closed records can export JSON with the exact entries. The approved optional document worker can render genuine PDF or DOCX minutes from the summaries, decisions and action items. JSON remains available on isolated tenant instances where the document worker is disabled. No content goes to an inference provider.

For each action item, approve task creation after closing the meeting. The approval publishes exactly one task in the owned project from the reviewed title. Assignee and date remain in the minutes. An approved task is an independent Workspace record, so deleting the meeting does not delete that task.

Local tests cover consent, pause/resume, participant uncertainty, timestamps, project and account isolation, immediate plan downgrade, exact single task publication and actual DOCX formatting. Physical device acceptance, selected camera frames, private/public advice and participation, approved knowledge retrieval and Persian multi-speaker transcription remain separate work.


## Foreground audio

Open a meeting with recorded manual consent. Confirm that all participants separately agreed to recording and retention, then choose Start audio recording. The server verifies the meeting's current project ownership, session, entitlement and consent before the browser requests any permission. Chromium-compatible MediaRecorder must support WebM/Opus. Other combinations show an unavailable state. Capture requests audio only. It sends chunks to the same private JARVIS instance and never sends media to a transcription or external provider.

Pause flushes pending audio and disables the input track. Resume reuses the same foreground recording. Stop flushes and releases the microphone. Cancel releases it and discards that recording. Navigation, sign-out, hiding the tab and permission loss stop locally. If a permission prompt resolves after leaving, its tracks are released immediately. A network interruption may leave a partial recording containing the accepted prefix. Download it as WebM. Do not rely on continuous capture from a backgrounded tab or mobile screen lock.

An active capture has a 30-second server lease, a 15-minute maximum wall-clock window, at most 512 ordered chunks of 256 KiB, and at most 8 MiB per take. Creator and Ultra owners can retain at most 32 MiB across 18 takes and four per meeting. Pro is limited to 16 MiB. Free has no meeting capture. Every chunk is reauthorized and stored with its sequence, relative time and arrival time. A stopped or interrupted take supports private download and a JSON chunk manifest through the same endpoint. Records and audio are removed on meeting deletion or retention expiry. Previously made backups have their own retention.

Chromium with a synthetic microphone exercised genuine WebM/Opus recording, permission denial, pause, resume, stop, cancel, navigation and sign-out. The Creator Guardian can pause recording admission and invalidate existing takes on its product instance. The browser detects remote permission changes on its next upload or three-second pulse. Physical microphone and supported mobile behavior remain live acceptance tasks.

## Search, sources and outputs

Search matches titles and exact recorded text within the signed-in owner's meetings. The API also supports an owned project filter. Manual summaries, decisions, and action items can reference up to eight transcript segments in the same meeting. Exact text, relative time, anonymous speaker index, uncertainty flag, and these references are kept in the JSON export. PDF and DOCX minutes include sequence and elapsed-time citations when supplied.

After creating a reviewed task from a closed meeting, explicitly choose a follow-up time to set its existing private task reminder. Closed summaries and decisions can be linked as project knowledge. This adds an expiring reference to the meeting itself. The Creator's existing project context preview can retrieve it, but Send still requires reviewed source selection. Deleting or expiring the meeting removes this reference and raw audio. Previously approved tasks and their reminders are independent project records.

## Permissioned processing review

A private review selects exact source references for transcription, diarization, vision, summarization, action extraction, participation, advice, or moderation. Select a stopped take for audio stages, transcript segments for text stages, or a validated owned Workspace image up to 512 KiB for the vision stage. Images are reviewed by reference. This workflow never starts a camera. Speaker labels in the review retain their manual uncertainty.

Audience and mode are checked server-side. Public participation and moderation require an open meeting and an appropriate mode. Private advice requires the configured Bootstrap Creator in advisor mode. That Creator can explicitly preview approved project knowledge from Bootstrap, subject to its existing scope and revision rules. Tenant instances cannot access that realm.

Reviews expire after two minutes, can be canceled, and are single-use and session-bound. The product rechecks the exact sources, consent, audience, and eligible context when processing is requested. Changed, missing, or unapproved scopes fail. A valid request reports that no approved provider is configured. There is no queued inference, automated transcript, external call, or participant message. Live AI and actual Persian diarization continue to require their own implementation and provider acceptance.

## Offline audio validation

Set `JARVIS_MEETING_AUDIO_PYTHON` to an operator-reviewed absolute Linux Python path to enable the local validator. It requires system libopus and libseccomp. Missing dependencies or an unverified confinement probe leave validation unavailable. The child reads standard input, uses native Opus decoding, and discards decoded samples. It runs with a default-deny syscall filter, bounded memory and CPU, no file opens or network sockets, and a seven-second parent deadline. The report contains counts, duration, and a SHA-256 of the original bytes.

The WebM subset accepts one Opus track at 48 kHz and one or two channels, without lacing. It validates container bounds, clusters, packet ordering and durations. Timestamp starts must increase. Up to 10 ms of decoded-frame overlap accommodates measured Chromium pause/resume jitter. Gaps over 80 ms start a new counted segment. A stopped take must finish at valid boundaries. An interrupted take can return a recoverable decoded prefix. Consent, retention, session and plan remain live requirements.

## Adapter admission contract

A request for transcription or diarization consumes one reviewed, stopped take and runs isolated validation again. Invalid or unavailable validation blocks preparation. A complete result binds the original SHA-256 and verified duration to the contract. Recoverable prefixes are review-only. Cancel, navigation, consent withdrawal, loss of session, and the Guardian pause stop local validation. No inference or upload occurs.

Version 1 contracts bind exact reviewed source revisions, Persian locale and the expected audience. Audio responses must use ordered time ranges within the verified duration and anonymous speaker labels with an explicit uncertainty flag. Text, visual, moderation and participation outputs require links to reviewed sources and must match the authorized audience. Response fixtures test the contract and are never shown as generated meeting content. No provider is registered.


## Transcript correction and project knowledge

Correct an entry in its transcript row. Its timestamp and citation identifier stay stable. The revision check rejects competing edits based on an older transcript. Linked summaries, decisions and actions require renewed source review. To include a reviewed summary or decision in project context, link it again and review the resulting context before submitting it to JARVIS. A task already published to a project can be edited in Workspace.

The contract supports summary, decision and action suggestions as separate review stages. Owned image sources are limited to personal files and the meeting's own project. Audio output binds speaker labels to the declared participant count. The automatic stages retain blocked provider status until an isolated, licensed zero-cost runtime is approved and accepted live.
