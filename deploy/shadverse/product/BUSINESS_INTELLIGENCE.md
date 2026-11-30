# Private Business Intelligence Center

Business Intelligence is an authenticated, owner-scoped workspace for independent organizations. It records the user's business and personal data. Creator administration continues to report platform operations, usage and entitlements through its existing interfaces.

## Local features

- Create up to 12 organizations per account. Each organization has one currency and can link one separately authorized, owner-matched Workspace project. Project task totals are current counts. Historical comparison applies to ledger and activity metrics.
- Enter income, expense, receivables, payables and daily work minutes. Open balances are measured at the end of each reporting window. Marking an item settled changes its open balance. A separate income or expense row records the corresponding cash movement.
- Review rolling UTC day, 7-day week, 30-day month or 365-day year against the preceding equal-length window. Cash net is income minus expenses. No tax, accrual or exchange-rate calculations are implied.
- Pin financial, project and activity widgets, define KPI floors or ceilings and review threshold flags. The deterministic expense-change signal requires at least a 50% increase versus a nonzero prior window. Its recommendation points to the underlying expense entries.
- Save snapshots and schedule local snapshots at the chosen cadence. The scheduler observes active entitlement, suspension and the existing workflow pause. Schedules resume on service startup and skip a replay of all missed periods. History retains up to 40 snapshots per organization and up to 120 visible detail rows in each. The workspace displays up to 100 recent rows from the live period and exports the live period's full rows.
- An authenticated assistant can open this view for a request such as «گزارش مالی هفتگی من». This command uses local lookup. Explicit actions can save a summary as a private, initially excluded memory note or list current, approved personal skills. No skill dispatch or model inference occurs as part of a business report.

## Local source intake and reporting interface

CSV and optional XLSX files use columns `date,kind,amount,title`. Dates use `YYYY-MM-DD`. Kinds are `income`, `expense`, `receivable`, `payable` and `activity`. Currency values use exact whole minor units after validation. Activity rows take positive integer minutes. Source labels cover spreadsheet, email, social, accounting, CRM, business application, REST and webhook exports. Each intake accepts an explicitly authorized file of at most 270,000 bytes and 240 rows. Failed validation rolls back the complete import. An organization will not count the same file digest twice. A successful intake records its source label, row count and UTC timestamp.

CSV is available without the optional worker. XLSX intake and PDF summary or XLSX detail export depend on the existing local document processor and its detected formats. Excel output writes text as text; CSV output escapes formula-like content. Authentication and ownership checks apply to report exports and snapshots.

The versioned `deterministic_ledger_v1` report is a provider-independent fact structure including period, totals, source rows, flags and references to the linked project. It can be reviewed before designing a later, explicitly admitted AI path. OAuth, remote credentials, external sync, inbound webhook receivers and cross-user organization sharing remain closed. The source timestamp means local import time.

## Security and private staging gate

The existing authentication and CSRF checks apply. Writes bind the actor from the current session. The worker processes parameterized, bounded operations against the existing protected SQLite database. Business data participates in its existing backup and restore. No network integration or payment code was activated in this change.

Follow the [private staging runbook](PRIVATE_STAGING.md), [release operator handoff](RELEASE_CANDIDATE.md), [device checklist](BUSINESS_RELEASE_READINESS.md) and [controlled provider policy](LIVE_ACTIVATION.md). Obtain separate authorization before connecting any source, activating an approved provider route or changing infrastructure.
