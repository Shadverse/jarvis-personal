# Private meeting records

Meetings uses owned Workspace projects. The Creator and active Pro or Ultra customers can create a meeting with one of four mode labels, a participant count and a retention period of 7, 30 or 90 days. In this offline slice every mode uses private manual entry. The product requests no microphone or camera permission, starts no recording and opens no participation channel.

To start manual entry the account must attest that all participants have consented to private note-taking and retention. Receipt is timestamped. Pause blocks new entries, resume continues the same record, and stop closes it. Stop if a participant withdraws consent. Deleting or expiring a record removes its notes and exports. Meetings persist between service restarts until their retention deadline.

Transcript segments are entered explicitly with a relative timestamp, a participant number and a speaker uncertainty flag. The product does not identify speakers or transcribe audio. Summaries, decisions and action items are manually provided. Closed records can export JSON with the exact entries. The approved optional document worker can render genuine PDF or DOCX minutes from the summaries, decisions and action items. JSON remains available on isolated tenant instances where the document worker is disabled. No content goes to an inference provider.

For each action item, approve task creation after closing the meeting. The approval publishes exactly one task in the owned project from the reviewed title. Assignee and date remain in the minutes. An approved task is an independent Workspace record, so deleting the meeting does not delete that task.

Local tests cover consent, pause/resume, participant uncertainty, timestamps, project and account isolation, immediate plan downgrade, exact single task publication and actual DOCX formatting. Live capture, selected camera frames, private/public advice and participation, approved knowledge retrieval and Persian multi-speaker transcription remain separate work.
