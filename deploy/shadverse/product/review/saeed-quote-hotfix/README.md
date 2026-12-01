# Saeed transcription quote hotfix

The two-file hotfix is built from `f8911f1d47c50f5deb45e511ac0e8f8bf0461ad6` for deployed source `ed635c067010533919c1b5633523f424ecb25e81`. It reuses the already confirmed STT, TTS and Saeed voice IDs. It queries only the free quote endpoints and modifies the deployed voice module only if the live quote confirms that a supported format change is necessary. A failed local health check restores the former module and settings.

Four duplex tests and four operator activation scenarios passed with fixtures. The live 422 response body and actual amounts remain unknown to this environment. No server activation was performed.

[Download hotfix](saeed-quote-hotfix.tar.gz) · [SHA-256](SHA256SUMS) · [Operator notes](../../DUPLEX_VOICE.md#saeed-quote-validation-hotfix)
