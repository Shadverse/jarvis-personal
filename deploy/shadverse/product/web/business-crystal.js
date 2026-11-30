const solids = {
  bars: '<path d="M8 22l5-3 4 2v13l-5 3-4-2zM19 15l5-3 4 2v14l-5 3-4-2zM30 8l5-3 4 2v15l-5 3-4-2z"/><path class="bevel" d="M8 22l4 2 5-3m-5 3v13m7-22 4 2 5-3m-5 3v14m7-23 4 2 5-3m-5 3v15"/>',
  coins: '<path d="M21 11c0-5 19-5 19 0v14c0 5-19 5-19 0z"/><ellipse class="top" cx="30.5" cy="11" rx="9.5" ry="3.7"/><path class="bevel" d="M21 16c0 5 19 5 19 0m-19 5c0 5 19 5 19 0"/><path d="M7 22c0-5 19-5 19 0v13c0 5-19 5-19 0z"/><ellipse class="top" cx="16.5" cy="22" rx="9.5" ry="3.7"/><path class="bevel" d="M7 27c0 5 19 5 19 0M7 32c0 5 19 5 19 0"/>',
  wallet: '<path class="top" d="M8 15 11 10 32 5l4 9v20l-5 4H8l-3-5V17z"/><path d="M5 17l4-3h29v22H8l-3-4z"/><path class="top" d="M28 20h13v10H28l-3-3v-4z"/><circle cx="30" cy="25" r="1.3" fill="#fff" stroke="none"/><path class="bevel" d="M7 34V18h29"/>',
  projects: '<path d="m5 28 19-12 19 9v4L25 40 5 32z"/><path class="top" d="m5 24 19-12 19 9v4L25 36 5 28z"/><path d="M5 17 24 5l19 9v4L25 29 5 21z"/><path class="top" d="M5 17 24 5l19 9-18 11z"/><path class="bevel" d="M25 25v4m0 7v4"/>',
  tasks: '<path d="M8 12 36 6l5 5v21L14 40l-6-6z"/><path class="top" d="M8 12 36 6v23L8 35z"/><path class="bevel" d="M36 29l5 3M8 35l6 5"/><path class="light" d="m15 22 6 5 10-13"/>',
  link: '<path class="light" d="m22 10 5-4a8 8 0 0 1 10 12l-8 7a8 8 0 0 1-11-1m8 12-5 4A8 8 0 0 1 11 28l8-7a8 8 0 0 1 11 1"/><path class="bevel" d="m22 10 5-4a8 8 0 0 1 10 12l-8 7m-3 11-5 4A8 8 0 0 1 11 28l8-7"/>',
  papers: '<path d="m16 6 18 3 6 8v19L16 41z"/><path class="top" d="m8 11 18-4 7 7v21L8 41z"/><path class="bevel" d="M26 7v9l7-2M13 21l15-4m-15 9 15-4m-15 9 11-3"/>',
  balance: '<path d="m6 17 5-6 29-5 3 4v23l-5 4-32 5z"/><path class="top" d="m6 17 32-7v24L6 41z"/><path class="bevel" d="m9 23 25-6M10 32l8-2m3-1 4-1m13 6 5-1"/>',
  alerts: '<path d="M9 31c5-4 4-11 5-16 2-10 17-12 19 0 1 5 1 11 6 14l-2 6-28 2z"/><path class="top" d="M9 31c5-4 4-11 5-16 2-10 17-12 19 0 1 5 1 11 6 14z"/><path class="light" d="M21 39c2 3 6 2 7-1M23 6V4"/>',
};

export const businessCrystal = () => `<svg class="business-crystal-defs" aria-hidden="true" width="0" height="0"><defs>
  <linearGradient id="business-crystal-base" x2=".82" y2="1"><stop stop-color="#f5e2ff"/><stop offset=".24" stop-color="#b88aff"/><stop offset=".34" stop-color="#764bc750"/><stop offset=".68" stop-color="#292b7a70"/><stop offset=".91" stop-color="#39d5ff"/><stop offset="1" stop-color="#d9ffff"/></linearGradient>
  <linearGradient id="business-crystal-top" x2="1" y2=".76"><stop stop-color="#faf0ff"/><stop offset=".22" stop-color="#6444bb75"/><stop offset=".55" stop-color="#7d8df149"/><stop offset=".82" stop-color="#49dafaab"/><stop offset="1" stop-color="#d9fdff"/></linearGradient>
  ${Object.entries(solids).map(([key, drawing]) => '<symbol id="business-solid-' + key + '" viewBox="0 0 48 48">' + drawing + '</symbol>').join("")}
  </defs></svg>`;

export const businessIcon = (name) => `<svg class="business-crystal-icon" aria-hidden="true" viewBox="0 0 48 48"><use href="#business-solid-${name}"/></svg>`;
