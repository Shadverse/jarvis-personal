# Creator Nabeghe economy chat release

Release `jarvis-nabeghe-local-chat-1610784042e6` builds source revision `1610784042e673d5b10ca0268ed008136dd614ea`. The deployment archive SHA-256 is `8092beb38292371e27907d9fe94e265f681ed3644e89714047bf135ba77cddb4`.

Both archives reproduced byte for byte. Fifteen targeted regression tests passed locally. Three chat tests also passed against the extracted runtime with a loopback provider fixture, and the extracted runtime passed source, private ingress and SQLite backup and rollback checks. The local ledger caps allocations at 100,000 IRR. Nabeghe billing is unknown and may exceed the local allocation. No new live inference or server deployment was performed.

[Deployment archive](nabeghe-local-chat-deploy.tar.gz) · [Source archive](jarvis-source.tar.gz) · [Checksums](SHA256SUMS) · [Operator runbook](../../NABEGHE_LOCAL_CHAT.md)
