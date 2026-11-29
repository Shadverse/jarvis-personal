# Creator Reporting browser evidence

These PNGs were captured from the built JARVIS UI in local Chromium with isolated synthetic accounts, conversation rows and simulated model attempts. Browser screenshots contain no provider credentials, personal media or customer data. The evidence covers the Persian report at 1440 × 940 and 390 × 844. The same browser test also checks the 320 × 740 layout, custom dates, CSV download, Persian print layout, the Codex draft and the composer dock.

- [Desktop report](reports-desktop.png)
- [Mobile report](reports-mobile.png)

To reproduce from the product directory after `node build.mjs`, run `JARVIS_REPORT_REVIEW_DIR=/absolute/new/path node --test tests/reports.test.mjs` with local Chromium and Playwright. Live provider, staging and physical-device acceptance are pending.
