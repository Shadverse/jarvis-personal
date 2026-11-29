# Verified source integration

[Open the comparison contact sheet](contact-sheet.webp). The four desktop rows use the actual pinned upstream Chromium renders beside JARVIS. The mobile row shows JARVIS at 390 × 844 CSS pixels. JARVIS used a temporary Creator account and synthetic records. The upstream local renders used their built-in fallback fonts because Google Fonts was unavailable.

| Surface | 1440 × 900 | 390 × 844 |
| --- | --- | --- |
| Application shell and navigation | [Shell](desktop-shell.webp) | [Navigation](mobile-navigation.webp) |
| Conversation | [Conversation](desktop-chat.webp) | [Conversation](mobile-chat.webp) |
| Workspace | [Workspace](desktop-workspace.webp) | |
| Creator Command Center | [Creator](desktop-creator.webp) | [Creator](mobile-creator.webp) |

## Source map

### ORBIT OS

Revision [a73210c742efa893d40d802a1eaf6045ff9cc547](https://github.com/Samudra-GITHub/orbit-os/tree/a73210c742efa893d40d802a1eaf6045ff9cc547). Copyright 2026 Orbit OS contributors. [MIT notice](../../web/Orbit-OS-LICENSE.txt)

| Upstream file | Port into JARVIS |
| --- | --- |
| `components/layout/AppShell.tsx` | Persistent rail and main content hierarchy with a 104 px desktop offset |
| `components/layout/Sidebar.tsx` | Floating 72 px icon rail, active treatment, labels and mobile bottom dock with access to the full menu |
| `components/layout/Topbar.tsx` | Sticky 64 px translucent topbar with the existing brand and language controls |
| `components/ai/ChatCanvas.tsx` | Message scroll area, centered empty state, and separated composer |
| `components/ai/ConversationSidebar.tsx` | Conversation sidebar with existing thread actions |
| `components/workspace/WorkspaceLayout.tsx` | Spaces navigation, main project content, and a separate workspace tools panel |
| `components/workspace/KanbanBoard.tsx` | Horizontally scrollable lanes, status counts and task stacks, using the two existing JARVIS task states |
| `styles/globals.css` | Ink and mist tokens, translucent border and the shared glass shadow declarations |

### NEXUS

Revision [54f0dfc325c007a6bcf6df93c507172a8b45cf53](https://github.com/sebastianvasquezechavarria1234/nexus/tree/54f0dfc325c007a6bcf6df93c507172a8b45cf53). Copyright 2026 Sebastian Vasquez. [MIT notice](../../web/Nexus-LICENSE.txt)

| Upstream file | Port into JARVIS |
| --- | --- |
| `src/components/layout/DashboardLayout.tsx` | Dedicated section rail beside the Creator content |
| `src/components/dashboard/StatsCard.tsx` | Dense metric panels displaying measured JARVIS counts |
| `src/components/dashboard/AssetTable.tsx` | Scrollable data-table geometry for existing account and Guardian actions |
| `src/app/globals.css` | The dark surface palette, 24 px glass panels and the masked top-edge light |

The product retains its existing Persian Gate, Vazirmatn, RTL direction and JARVIS icon set. The port uses the existing product actions and data. ARWES and GLIMMER supply no code or assets in this change. Upstream avatars visible in the comparison are part of the reference captures only.

## Verification

The production bundle built successfully. The focused functional suite passed 24 tests. A final authentication and workspace rerun passed all 11 checks. Local Chromium checks covered 320, 375, 390, 768 and 1440 CSS pixels. The visual pass exercised the mobile dock, desktop rail, real task lanes, Creator panels, and the existing WebGL and Canvas paths.

Capture JARVIS with `node deploy/shadverse/product/tests/cinematic-review.mjs /absolute/private/output` after building the product. Creator visual approval and physical-device acceptance are pending.
