# JARVIS Guide Center · GC-01

Open `/guide` or select «مرکز راهنما» in the existing navigation. Persian is the default. The language switch changes labels and reading direction. Search checks both Persian and English, including common Arabic spellings of Persian letters. The command filter shows examples for speech and text. Sample commands stay in the guide until the user acts in the product.

Quick Start has three optional steps and can be reopened. Each capability includes instructions, prerequisites and current access status. Guest Try opens Persian Gate with the chosen capability named in the dialog. After sign-in the user returns to that tutorial with their actual access. Open Capability takes them to the existing screen without starting capture, creating a record or running a job. Ask JARVIS opens a question in the text composer when a managed Persian route is configured for the signed-in Creator. It preserves an existing draft until the user explicitly chooses to replace it. The user reviews and sends the question.

## Sources of truth

- [capabilities.mjs](capabilities.mjs) defines the bilingual catalog, examples, destinations and applicability. Guest discovery and the Guide use this registry.
- [server.mjs](server.mjs) projects statuses from the runtime, account and provider gates through same-origin, no-store `GET /api/guide`. Product routes continue to enforce access. A configured route still has pending live acceptance.
- [entitlements.mjs](entitlements.mjs) supplies the Free, Pro and Ultra limit comparison on both the Guide and Subscription pages. Purchases and customer AI remain disabled.
- Signed-in Creator accounts eligible for the existing Skills Engine inventory can search installed skill names and versions within the Guide. Inventory requests use the existing fixed read-only endpoint and show the returned eligibility state. Refresh requests current inventory. Installation metadata grants no execution.
- The build records its source commit. The Update Center exposes a prepared release version to the Creator only when that metadata exists in SQLite. Build source and prepared release are shown separately. The current What's New entry describes GC-01.1. Update it together with the catalog version when Guide behavior changes. [Offline Update Center](RELEASE_CENTER.md)

Before adding a capability, connect its catalog entry to the existing admission check and use the narrowest supported status. Place prerequisites, a short example and any required consent in both languages. Add live acceptance evidence to the queue when it is available. [Live acceptance queue](../../../LIVE_ACCEPTANCE_QUEUE.md)

Research history is discoverable separately from live web search. An authorized Creator can access their saved citations while a research provider is paused. Vision separates local capture from configured analysis and reports unavailable capture support in the browser. [Functional recovery](FUNCTIONAL_RECOVERY.md)
