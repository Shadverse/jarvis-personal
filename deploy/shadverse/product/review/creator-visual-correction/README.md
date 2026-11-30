# Creator visual correction

Compared against the rejected branch revision `a0939c9777991e136b5c360f541f21fb728c32ed`. All captures come from the actual local product in Chromium with isolated synthetic accounts and amounts, Persian RTL and reduced motion. Dimensions are browser viewport dimensions at DPR 1. The corrected screens were captured from the implementation worktree before Git stamped the review commit.

| Width | Viewport |
| --- | --- |
| 320 | 320 × 700 |
| 375 | 375 × 812 |
| 390 | 390 × 844 |
| 430 | 430 × 932 |
| 768 | 768 × 1024 |
| 1440 | 1440 × 900 |

## Downloads

- [Mobile screenshots and comparisons](mobile-captures.zip)
- [Tablet and desktop screenshots and comparisons](tablet-desktop-captures.zip)

Each archive has a width directory with `before` and `after` captures at native viewport resolution in WebP, as well as four paired contact sheets. The original browser PNG files for the key screens are below.

| Screen | 390 px before | 390 px after | 1440 px before | 1440 px after |
| --- | --- | --- | --- | --- |
| Persian Gate | [PNG](390-before-login.png) | [PNG](390-after-login.png) | [PNG](1440-before-login.png) | [PNG](1440-after-login.png) |
| Shared navigation | [PNG](390-before-navigation.png) | [PNG](390-after-navigation.png) | [PNG](1440-before-navigation.png) | [PNG](1440-after-navigation.png) |
| Business Intelligence | [PNG](390-before-business.png) | [PNG](390-after-business.png) | [PNG](1440-before-business.png) | [PNG](1440-after-business.png) |

At 320 px, the file-import panel previously widened the mobile viewport and clipped the submit button. [Before](320-before-business-import.png) · [After](320-after-business-import.png)

| Pairs | Mobile | Desktop |
| --- | --- | --- |
| Entry, recovery, home and navigation | [390 px](390-comparison-1.jpg) | [1440 px](1440-comparison-1.jpg) |
| Composer, voice, Business workflows and projects | [390 px](390-comparison-2.jpg) | [1440 px](1440-comparison-2.jpg) |
| History, files, gallery, memory, skills, Vision and research | [390 px](390-comparison-3.jpg) | [1440 px](1440-comparison-3.jpg) |
| Studio, meetings, plans, monitor, Guide and administration | [390 px](390-comparison-4.jpg) | [1440 px](1440-comparison-4.jpg) |

### Populated screens

| Screen | 320 px before | 320 px after | 1440 px before | 1440 px after |
| --- | --- | --- | --- | --- |
| Chat with eight saved exchanges | [PNG](320-before-populated-chat.png) | [PNG](320-after-populated-chat.png) | [PNG](1440-before-populated-chat.png) | [PNG](1440-after-populated-chat.png) |
| Creator account actions | [PNG](320-before-admin-users.png) | [PNG](320-after-admin-users.png) | [PNG](1440-before-admin-users.png) | [PNG](1440-after-admin-users.png) |

## Changes reviewed

- The Persian Gate puts sign-in first with the existing particle identity, a translucent crystal panel and shared contextual sign-in materials. Activation and recovery use the same form treatment.
- The shared authenticated navigation keeps route order and role filtering. The desktop rail stays in view during document scrolling and its remaining links become reachable at the end of the document. The mobile drawer is the scroll surface while open and returns focus to its trigger.
- Chat, reporting and workspace content share the document scroll. At narrow widths the layout wraps controls, moves board lanes into the document flow and reflows the Creator account table.
- The Business Intelligence page puts voice and text commands alongside the existing identity on mobile. Quick financial actions open the existing entry form at the button group and focus the amount field. Optional date and ledger detail are disclosed in place. The renderer, financial endpoints and access checks are reused.

Acceptance is pending Creator review. The captures and results cover local Chromium and synthetic product data. They do not establish physical iPhone/Safari keyboard behavior, live provider availability or Google OAuth.

The previous [interaction inventory](../product-unification/ACCEPTANCE.md) still describes the unchanged routes, actions and integration access boundaries. Browser-native file controls follow the browser locale.

## Creator acceptance gates

| Gate | Evidence |
| --- | --- |
| Master Visual DNA | Compare the six-width Gate, assistant and interior pairs. The central JARVIS canvas uses the existing renderer and artwork. |
| Easy to Use | Open Quick Entry, follow the Reports and Sources shortcuts, then compare the formerly clipped import action and the shorter entry form. |
| Persian Gate | Compare the Persian login, contextual sign-in, activation and recovery screens. The Workspace browser fixture also exercises switching Persian and English at narrow widths. |
| Responsive Layout | The layout report records viewport and document widths, visible out-of-bounds controls and genuine nested scroll surfaces, including a populated conversation. |
| Unified Navigation | Compare the desktop rail and mobile drawer. The browser harness checks the same ordered menu actions on every authenticated route. The existing entitlement and role checks govern which links are visible. |

Run the layout review locally from the product directory with `node build.mjs` and
`node tests/layout-review.mjs <capture-directory> --strict`. Add
`--geometry-only` to check a populated conversation without recording images.

## Local verification

The product build passed. The strict geometry run checked 27 screens and interaction states per viewport, for 162 checks. It found no horizontal overflow, clipped visible form controls or independently scrolling content panes. The open navigation drawer scrolls on narrow viewports. The optional geometry mode loads a persisted, synthetic conversation to exercise the formerly nested scroll.

The targeted regression run passed 13 reported cases covering Persian Gate, authentication, session safeguards, local financial reporting and Persian voice routing. Its workspace case exceeded the 22-second test timeout in the initial run and in a targeted rerun. The same test body passed in 23.8 seconds in a diagnostic run with a 70-second timeout. The final serial retry passed the two Business cases and the Workspace case. Workspace finished in 15.5 seconds under its original 22-second limit. That rerun also verified that a cleared transaction date opens its disclosure for correction.
