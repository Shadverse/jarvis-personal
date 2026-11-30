/* Standalone art layers. Application text and controls stay in the DOM. */
export const robotArtwork = "./art/assistant/robot.webp";
export const environmentArtwork = "./art/assistant/tehran.webp";

const lines = {
  "business-income": "M4 12c0-5 15-5 15 0s-15 5-15 0v12c0 5 15 5 15 0V12M4 18c0 5 15 5 15 0M18 8c3-4 11-3 11 1s-6 5-10 4m10-4v12c0 3-4 5-9 4m9-10c0 3-4 5-9 4",
  "business-expense": "M26 11V7L7 4 4 8v19h24v-8m-2-8H4m25 3H18v7h11zm-6 4h1",
  "business-finance": "M5 27v-8h5v8zM14 27V13h5v14zM23 27V5h5v22z",
  "business-tasks": "M7 4h19v24H7zM11 15l4 5 8-10",
  "business-link": "M14 9l4-4a6 6 0 0 1 9 9l-5 5a6 6 0 0 1-8 0M18 22l-4 5a6 6 0 0 1-9-9l5-5a6 6 0 0 1 8 0",
  "business-alert": "M6 24h20l-3-6v-5a7 7 0 0 0-14 0v5zm8 4a2 2 0 0 0 4 0M16 3v3",

  home: "M3 12 16 3l13 9v15l-3 2h-6v-9h-8v9H6l-3-2z M8 15l8-6 8 6",
  workspace: "M4 5h9v9H4z M19 5h9v9h-9z M4 20h9v8H4z M19 20h9v8h-9z",
  memory: "M15 7C12 1 5 5 6 10c-5 1-5 9-1 10-1 6 6 9 10 5m2-18c3-6 10-2 9 3 5 1 5 9 1 10 1 6-6 9-10 5M16 6v21M6 11l4 3v4M26 11l-4 3v4m-17 2 5 1 2 3m15-4-5 1-2 3",
  skills: "m2 12 14-8 14 8-14 8z M3 18l13 8 13-8 M4 23l12 7 12-7",
  projects: "M3 8V5h9l3 3h13l2 3v15l-3 2H5l-3-3V13l3-2h22",
  studio: "M4 15h24v12l-2 2H6l-2-2z M3 9l23-6 2 7-24 6z M9 8l4 4m4-6 4 4m-7 9 6 3-6 3z",
  image: "M3 6h26v21H3z M4 23l7-8 7 8 4-6 6 7 M22 14a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z",
  video: "M3 8h18v16H3z M21 14l8-5v14l-8-5",
  chat: "M4 6h24v15l-3 3H13l-8 5v-5H4z M10 13h12m-12 5h7",
  plans: "M4 10h24v16H4z M4 15h24M9 21h6m5 0h3M8 10V6h20",
  audio: "M4 14v4m5-8v12m7-17v22m7-17v12m5-8v4",
  documents: "M6 3h13l7 7v19H6z M19 3v8h7M11 16h10m-10 5h10m-10 4h7",
  research: "M3 14a10 10 0 1 0 20 0 10 10 0 0 0-20 0zM21 22l8 7M8 15l4-3 3 2 4-5",
  models: "M7 7h18v18H7z M12 12h8v8h-8z M11 3v4m5-4v4m5-4v4M11 25v4m5-4v4m5-4v4M3 11h4m-4 5h4m-4 5h4m18-10h4m-4 5h4m-4 5h4",
  settings: "m13 3 6 0 1 4 3 2 4-1 3 5-3 3v3l3 3-3 5-4-1-3 2-1 3h-6l-1-3-3-2-4 1-3-5 3-3v-3l-3-3 3-5 4 1 3-2z M12 17a4 4 0 1 0 8 0 4 4 0 0 0-8 0z",
  admin: "M3 9l7 5 6-10 6 10 7-5-4 16H7z M8 28h16",
  tools: "M16 3 29 10v12l-13 7-13-7V10z M3 10l13 8 13-8m-13 8v11",
  speech: "M12 6a4 4 0 0 1 8 0v9a4 4 0 0 1-8 0z M7 13v3a9 9 0 0 0 18 0v-3 M16 25v4m-5 0h10",
};

// The recessed, colored and specular strokes all follow the same glyph.
export const crystalIcon = (name) =>
  `<svg class="xvi-icon" viewBox="0 0 32 32" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="xvi-icon-shadow" d="${lines[name]}"/><path class="xvi-icon-mid" d="${lines[name]}"/><path class="xvi-icon-edge" d="${lines[name]}"/></svg>`;
export const signature = () =>
  '<svg class="xvi-mark" viewBox="0 0 52 48" fill="none" aria-hidden="true"><path d="M3 3h10l13 28L39 3h10L26 45z"/><path d="M8 5l18 35L44 5"/></svg>';

export const crystalWaves = () => '<span class="xvi-wave" aria-hidden="true">' + "<i></i>".repeat(19) + "</span>";
