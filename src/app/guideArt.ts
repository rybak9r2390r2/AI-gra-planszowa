// Własne rysunki Przewodnika (SVG w kodzie: działają offline, bez cudzych grafik).
const INK = "#2b1d16";

const ICONS: Record<string, string> = {
  fort: `<path d="M8 54V24h8v6h6v-6h8v6h4v-6h8v6h6v-6h8v30z" fill="#a99880"/><path d="M26 54V43a6 6 0 0 1 12 0v11z" fill="#5a3a22"/><path d="M32 24V9l13 5-13 5" fill="#d9482b"/>`,
  castle: `<path d="M12 56l4-32h5v5h6v-5h10v5h6v-5h5l4 32z" fill="#eec07a"/><path d="M27 56V46a5 5 0 0 1 10 0v10z" fill="#b57b3b"/><path d="M32 24V8l14 5-14 5" fill="#ff6b57"/>`,
  tower: `<path d="M20 50V18h24v32z" fill="#8d6a48"/><path d="M16 18v-9h6v4h7V9h6v4h7V9h6v9z" fill="#6d4e33"/><path d="M27 27h10v10H27z" fill="#2f2019"/><circle cx="21" cy="53" r="6" fill="#4a3423"/><circle cx="43" cy="53" r="6" fill="#4a3423"/>`,
  catapult: `<path d="M9 44h44v6H9z" fill="#7a5533"/><path d="M27 44l8-22 7 22z" fill="#94693f"/><path d="M14 40L46 16" stroke="#5b3d25" stroke-width="5"/><circle cx="49" cy="14" r="8" fill="#e2632e"/><path d="M46 11q3-4 6 0" stroke="#ffd166" stroke-width="3" fill="none"/><circle cx="17" cy="52" r="6" fill="#4a3423"/><circle cx="45" cy="52" r="6" fill="#4a3423"/>`,
  orc: `<path d="M12 28L3 20l13 1zM52 28l9-8-13 1z" fill="#5f8a3c"/><path d="M14 30c0-14 8-20 18-20s18 6 18 20c0 16-8 25-18 25S14 46 14 30z" fill="#75a549"/><path d="M20 27l9 4M44 27l-9 4" stroke-width="3"/><circle cx="25" cy="34" r="3" fill="#ffd166"/><circle cx="39" cy="34" r="3" fill="#ffd166"/><path d="M23 45h18" stroke-width="3"/><path d="M25 45l3-7 3 7zM33 45l3-7 3 7z" fill="#fff6e0"/>`,
  goblin: `<path d="M17 32L2 22l16 1zM47 32l15-10-16 1z" fill="#8bbf4d"/><path d="M17 31c0-12 6-18 15-18s15 6 15 18-7 21-15 21-15-9-15-21z" fill="#a4d65e"/><circle cx="26" cy="31" r="5" fill="#fff6e0"/><circle cx="38" cy="31" r="5" fill="#fff6e0"/><circle cx="27" cy="32" r="1.5" fill="${INK}"/><circle cx="37" cy="32" r="1.5" fill="${INK}"/><path d="M25 42q7 6 14 0" fill="none"/>`,
  troll: `<path d="M10 56c0-15 7-19 22-19s22 4 22 19z" fill="#8fa3a6"/><path d="M18 26c0-12 6-17 14-17s14 5 14 17-6 17-14 17-14-5-14-17z" fill="#b4c6c7"/><circle cx="27" cy="25" r="2.500" fill="#c33"/><circle cx="37" cy="25" r="2.500" fill="#c33"/><path d="M25 35h14" stroke-width="3"/><path d="M27 35v-5M37 35v-5" stroke="#fff6e0" stroke-width="4"/>`,
  march: `<path d="M32 6l19 21H40v13H24V27H13z" fill="#e2632e"/><path d="M24 46h16v5H24zM24 55h16v4H24z" fill="#ffb347"/>`,
  axe: `<path d="M30 10h5v48h-5z" fill="#8a5a33"/><path d="M29 12C16 8 9 14 8 27c7-3 14-3 21 2zM36 12c13-4 20 2 21 15-7-3-14-3-21 2z" fill="#c3cbd2"/>`,
  pick: `<path d="M29 14h6v45h-6z" fill="#8a5a33"/><path d="M6 25C18 6 46 6 58 25 45 17 19 17 6 25z" fill="#9aa7b2"/><path d="M42 57l5-9 9 2 3 7z" fill="#6f6a66"/>`,
  tunnel: `<path d="M5 56V34C5 18 17 8 32 8s27 10 27 26v22z" fill="#8c7d6e"/><path d="M17 56V37c0-10 6-16 15-16s15 6 15 16v19z" fill="#1d1512"/><path d="M18 56l5-9 9 3 6-5 8 11z" fill="#6f6a66"/>`,
  cards: `<g transform="rotate(-14 24 34)"><rect x="12" y="15" width="25" height="37" rx="4" fill="#c33f2d"/></g><g transform="rotate(9 40 34)"><rect x="27" y="13" width="25" height="37" rx="4" fill="#fff1cf"/><path d="M39 22l6 9-6 9-6-9z" fill="#e2632e"/></g>`,
  board: `<rect x="6" y="14" width="52" height="36" rx="5" fill="#8a5a33"/><path d="M11 19h12v26H11z" fill="#c33f2d"/><path d="M26 19h12v26H26z" fill="#a8adb3"/><path d="M41 19h12v26H41z" fill="#f2b84b"/>`,
  coin: `<path d="M8 42l8-12 14-2 6 10-6 12-16 2z" fill="#f2b84b"/><path d="M32 28l8-11 13 2 4 11-8 10-13-1z" fill="#ffd166"/><path d="M41 23l7 1" stroke="#fff6e0" stroke-width="3"/>`,
  boot: `<path d="M20 8h17v27l16 7c4 2 5 6 4 12H20z" fill="#8a5a33"/><path d="M20 50h37v6H20z" fill="#4a3423"/><path d="M20 16h17" stroke="#ffd166" stroke-width="4"/>`,
  wood: `<path d="M8 38h38v14H8z" fill="#a66d3b"/><circle cx="47" cy="45" r="7" fill="#e3b77d"/><path d="M14 20h34v14H14z" fill="#8a5a33"/><circle cx="49" cy="27" r="7" fill="#e3b77d"/>`,
  bow: `<path d="M9 24c10-15 36-15 46 0-14-6-32-6-46 0z" fill="#8a5a33"/><path d="M11 24l21 12 21-12" fill="none" stroke-width="2"/><path d="M29 12h6v46h-6z" fill="#a66d3b"/><path d="M32 3l6 10H26z" fill="#c3cbd2"/>`,
  dice: `<g transform="rotate(-10 23 36)"><rect x="8" y="22" width="28" height="28" rx="6" fill="#fff"/><path d="M22 28l3 6 6 1-4 5 1 6-6-3-6 3 1-6-4-5 6-1z" fill="#e94f4a"/></g><g transform="rotate(12 45 23)"><rect x="33" y="10" width="25" height="25" rx="6" fill="#fff"/><circle cx="45.500" cy="22.500" r="6" fill="#f6b93b"/></g>`,
  shell: `<path d="M32 54C16 48 7 34 9 22c5-3 9-2 12 0 1-7 5-11 11-11s10 4 11 11c3-2 7-3 12 0 2 12-7 26-23 32z" fill="#ff8a70"/><path d="M32 50V16M27 47L18 25M37 47l9-22" stroke="#fff1e0" stroke-width="3"/>`,
  cart: `<path d="M8 20h44l-6 22H15z" fill="#4caf6d"/><path d="M52 21l8-9" stroke-width="4"/><circle cx="22" cy="48" r="8" fill="#ffd166"/><circle cx="42" cy="48" r="8" fill="#ffd166"/><path d="M24 20l7-10 9 3 2 7z" fill="#ff8a70"/>`,
  beetle: `<path d="M12 26l9 5M11 39h9M14 52l8-7M52 26l-9 5M53 39h-9M50 52l-8-7" fill="none" stroke-width="3"/><circle cx="32" cy="18" r="8" fill="#223a7a"/><path d="M19 38c0-11 5-16 13-16s13 5 13 16-5 18-13 18-13-7-13-18z" fill="#3f6fe0"/><path d="M32 23v33" /><circle cx="26" cy="37" r="2.500" fill="#a9c4ff"/><circle cx="38" cy="37" r="2.500" fill="#a9c4ff"/>`,
  village: `<path d="M11 30h42v25H11z" fill="#fff1e0"/><path d="M6 30l7-17h38l7 17z" fill="#e94f4a"/><path d="M20 13l-3 17h9l1-17zM37 13l1 17h9l-3-17z" fill="#fff"/><path d="M37 38h10v17H37z" fill="#2f8fd0"/><path d="M17 37h14v10H17z" fill="#9adcf0"/>`,
  flag: `<path d="M14 8h5v50h-5z" fill="#8a5a33"/><path d="M19 11h34l-8 11 8 11H19z" fill="#ff6b57"/><path d="M31 15l2 5 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1z" fill="#ffd166"/>`,
  crown: `<path d="M8 48L6 20l14 11L32 11l12 20 14-11-2 28z" fill="#ffd166"/><circle cx="32" cy="39" r="5" fill="#e94f4a"/><path d="M8 52h48" stroke="#e0a22d" stroke-width="5"/>`,
  drop: `<path d="M32 6c11 15 18 24 18 34a18 18 0 0 1-36 0C14 30 21 21 32 6z" fill="#4fd1d9"/><path d="M23 41a10 10 0 0 0 9 9" stroke="#e9ffff" stroke-width="4" fill="none"/>`,
  leaf: `<path d="M32 6l6 11 10-5-2 13 12 3-9 9 4 9-14 0-4 6h-6l-4-6-14 0 4-9-9-9 12-3-2-13 10 5z" fill="#f08a2c"/><path d="M32 18v41M32 36l-9-8M32 36l9-8" fill="none"/>`,
  temple: `<circle cx="32" cy="32" r="26" fill="#6b4630"/><circle cx="32" cy="32" r="19" fill="#2e8fa8"/><path d="M32 32c0-5 8-4 8 2s-8 10-14 5-4-17 5-19 18 5 17 14" stroke="#c9f7ff" stroke-width="4" fill="none"/>`,
  mushroom: `<path d="M24 34h16c-1 8 1 14 4 20H20c3-6 5-12 4-20z" fill="#fff1dc"/><path d="M6 36C6 18 18 8 32 8s26 10 26 28c-10 5-42 5-52 0z" fill="#e0483e"/><circle cx="22" cy="23" r="4" fill="#fff"/><circle cx="37" cy="17" r="4" fill="#fff"/><circle cx="45" cy="28" r="4" fill="#fff"/><circle cx="28" cy="45" r="1.800" fill="${INK}"/><circle cx="36" cy="45" r="1.800" fill="${INK}"/>`,
  ghost: `<path d="M23 34h18l5 22-7-4-7 5-7-5-7 4z" fill="#dff2ff"/><path d="M7 35C7 18 18 9 32 9s25 9 25 26c-10 5-40 5-50 0z" fill="#6fa3d8"/><circle cx="27" cy="43" r="3" fill="${INK}"/><circle cx="37" cy="43" r="3" fill="${INK}"/>`,
  swap: `<path d="M8 25h30v-9l18 14-18 13v-9H8z" fill="#b06fd0"/><path d="M56 45H30v-6L14 49l16 10v-6h26z" fill="#f2b84b"/>`,
  bolt: `<path d="M37 5L13 36h15l-5 23 27-34H34z" fill="#ffd166"/>`,
  train: `<path d="M8 34h34V14h14v32H8z" fill="#d9482b"/><path d="M46 19h7v10h-7z" fill="#bfe8f5"/><path d="M14 34V22h8v12z" fill="#4a3423"/><circle cx="19" cy="13" r="5" fill="#e8eef2"/><circle cx="18" cy="50" r="7" fill="#ffd166"/><circle cx="34" cy="50" r="7" fill="#ffd166"/><circle cx="50" cy="50" r="7" fill="#ffd166"/>`,
  track: `<path d="M14 58L26 6M50 58L38 6" stroke-width="5" stroke="#6b7785"/><path d="M21 14h22M18 26h28M15 38h34M11 51h42" stroke="#8a5a33" stroke-width="5"/>`,
  ticket: `<path d="M6 18h52v9a6 6 0 0 0 0 11v9H6v-9a6 6 0 0 0 0-11z" fill="#ffd166"/><path d="M42 19v27" stroke-dasharray="4 5"/><path d="M14 28h20M14 37h13" stroke-width="4" stroke="#b5532f"/>`,
  station: `<path d="M8 30h48v26H8z" fill="#f3e2c0"/><path d="M4 30l28-20 28 20z" fill="#c33f2d"/><circle cx="32" cy="23" r="5" fill="#fff"/><path d="M27 56V42a5 5 0 0 1 10 0v14z" fill="#5a3a22"/><path d="M13 37h8v9h-8zM43 37h8v9h-8z" fill="#9adcf0"/>`,
  ferry: `<path d="M6 38h52l-8 14H14z" fill="#d9482b"/><path d="M16 26h30v12H16z" fill="#fff6e2"/><path d="M34 12h9v14h-9z" fill="#ffd166"/><path d="M4 57q7-6 14 0t14 0 14 0 14 0" stroke="#2f8fd0" stroke-width="4" fill="none"/>`,
  star: `<path d="M32 5l8 18 19 2-14 13 4 20-17-10-17 10 4-20L5 25l19-2z" fill="#ffd166"/>`,
  pot: `<path d="M10 28h44v16c0 8-6 13-14 13H24c-8 0-14-5-14-13z" fill="#6b7785"/><path d="M6 28h52" stroke-width="6" stroke="#46525e"/><path d="M22 20q-5-6 0-12M34 20q-5-6 0-12M45 20q-5-6 0-12" stroke="#e8823a" stroke-width="4" fill="none"/>`,
  hat: `<path d="M17 34C5 32 6 16 19 17c3-13 23-13 26 0 13-1 14 15 2 17v20H17z" fill="#fff"/><path d="M17 46h30v9H17z" fill="#e8823a"/><path d="M26 36v7M38 36v7" />`,
  bag: `<path d="M22 20C10 30 8 40 9 48c1 6 6 9 23 9s22-3 23-9c1-8-1-18-13-28z" fill="#d9a35f"/><path d="M20 20h24l6-12-9 4-9-6-9 6-9-4z" fill="#b57b3b"/><path d="M20 21h24" stroke="#e94f4a" stroke-width="5"/><path d="M32 32l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="#fff1cf"/>`,
  dish: `<ellipse cx="32" cy="48" rx="28" ry="8" fill="#fff"/><path d="M11 45a21 21 0 0 1 42 0z" fill="#c3cbd2"/><circle cx="32" cy="20" r="4" fill="#ffd166"/><path d="M19 39q3-8 10-10" stroke="#fff" stroke-width="4" fill="none"/>`,
  bell: `<path d="M8 48a24 24 0 0 1 48 0z" fill="#ffd166"/><path d="M5 50h54v7H5z" fill="#8a5a33"/><circle cx="32" cy="19" r="5" fill="#e8823a"/><path d="M17 42q3-9 11-11" stroke="#fff6e0" stroke-width="4" fill="none"/>`,
  fridge: `<rect x="15" y="5" width="34" height="52" rx="5" fill="#bfe8f5"/><path d="M15 24h34"/><path d="M22 12v7M22 30v12" stroke-width="4"/>`,
  burger: `<path d="M9 28c1-13 10-19 23-19s22 6 23 19z" fill="#e8a04a"/><path d="M7 31q6 7 12 0 6 7 13 0 6 7 13 0 6 7 12 0v5H7z" fill="#7cc04b"/><path d="M8 38h48v7H8z" fill="#7a4327"/><path d="M9 47h46c0 6-4 9-9 9H18c-5 0-9-3-9-9z" fill="#e8a04a"/><path d="M22 18h1M32 15h1M42 19h1" stroke="#fff6e0" stroke-width="4"/>`,
  bird: `<path d="M58 21l-11-3c-3-6-10-9-16-6-7 3-8 9-11 15C16 35 9 41 3 45l15 1c5 6 13 8 20 5 9-4 12-13 11-23z" fill="#5aa9d6"/><path d="M22 30c7 3 14 1 19-4 1 10-7 18-19 17z" fill="#2c6d9c"/><path d="M47 18l11 3-10 5z" fill="#f2b233"/><circle cx="40" cy="19" r="2.6" fill="#1b1410"/><path d="M28 53v7M35 52v8"/>`,
  egg: `<path d="M32 6c11 0 19 17 19 30a19 19 0 0 1-38 0C13 23 21 6 32 6z" fill="#e9dcc3"/><path d="M24 26h1M38 22h1M30 40h1M41 38h1M23 42h1" stroke="#a88f6c" stroke-width="4"/>`,
  flower: `<g fill="#f06aa6"><circle cx="32" cy="15" r="10"/><circle cx="48" cy="27" r="10"/><circle cx="42" cy="46" r="10"/><circle cx="22" cy="46" r="10"/><circle cx="16" cy="27" r="10"/></g><circle cx="32" cy="32" r="9" fill="#ffd166"/>`,
  h_wing: `<path d="M32 3l29 29-29 29L3 32z" fill="#7a3fa8"/><path d="M17 36c2-11 12-17 28-17-2 4-5 6-9 7 2 1 4 1 6 1-3 4-6 6-10 6 1 1 3 2 4 2-5 7-14 8-19 1z" fill="#fff"/>`,
  h_wood: `<path d="M32 3l29 29-29 29L3 32z" fill="#2f8f3f"/><path d="M29 48V36h6v12z" fill="#fff"/><circle cx="32" cy="22" r="9" fill="#fff"/><circle cx="23" cy="30" r="8" fill="#fff"/><circle cx="41" cy="30" r="8" fill="#fff"/>`,
  h_grass: `<path d="M32 3l29 29-29 29L3 32z" fill="#e8a51c"/><path d="M31 47C30 34 31 24 34 15c3 11 3 21 2 32zM27 47C25 38 21 31 15 27c1 9 4 16 8 20zM40 47c1-9 5-16 10-20 0 9-3 16-7 20z" fill="#fff"/>`,
  h_water: `<path d="M32 3l29 29-29 29L3 32z" fill="#2a86cf"/><path d="M15 26q6-6 11 0t12 0 11 0M12 34q7-6 13 0t13 0 13 0M17 42q5-6 10 0t10 0 10 0" stroke="#fff" stroke-width="4" fill="none"/>`,
  p_none: `<circle cx="32" cy="32" r="26" fill="#efe6d2"/><path d="M22 32h20" stroke-width="5"/>`,
  p_white: `<circle cx="32" cy="32" r="26" fill="#ffffff"/><path d="M36 17L22 35h9l-3 13 14-18h-9z" fill="#6a5434"/>`,
  p_brown: `<circle cx="32" cy="32" r="26" fill="#8a5630"/><path d="M36 17L22 35h9l-3 13 14-18h-9z" fill="#fff"/>`,
  p_pink: `<circle cx="32" cy="32" r="26" fill="#ef7fb0"/><path d="M36 17L22 35h9l-3 13 14-18h-9z" fill="#fff"/>`,
  p_teal: `<circle cx="32" cy="32" r="26" fill="#36b3a4"/><path d="M36 17L22 35h9l-3 13 14-18h-9z" fill="#fff"/>`,
  p_yellow: `<circle cx="32" cy="32" r="26" fill="#f3c433"/><path d="M36 17L22 35h9l-3 13 14-18h-9z" fill="#6a5434"/>`,
  die: `<path d="M32 6l22 11v27L32 58 10 44V17z" fill="#f3e8cf"/><path d="M10 17l22 12 22-12M32 29v29" fill="none"/><circle cx="32" cy="17" r="4" fill="#c33f6b"/><path d="M15 33q5-3 11 5-7 3-11-5z" fill="#3f8fc4"/><path d="M39 45q3-9 9-10 0 8-9 10z" fill="#d9952f"/>`,
  card1: `<rect x="14" y="5" width="36" height="54" rx="6" fill="#f7efdc"/><rect x="20" y="11" width="24" height="42" rx="3" fill="#3fa7a0"/><path d="M26 17q12 7 6 15t6 15M38 17q-12 7-6 15t-6 15" stroke="#e6fbf7" stroke-width="3.5" fill="none"/>`,
  otter: `<circle cx="17" cy="18" r="6" fill="#9a6643"/><circle cx="47" cy="18" r="6" fill="#9a6643"/><path d="M12 32c0-13 8-20 20-20s20 7 20 20-8 22-20 22-20-9-20-22z" fill="#b57b52"/><ellipse cx="32" cy="40" rx="12" ry="9" fill="#f3d9b8"/><circle cx="24" cy="28" r="2.800" fill="${INK}"/><circle cx="40" cy="28" r="2.800" fill="${INK}"/><path d="M28 35h8l-4 4z" fill="${INK}"/><path d="M27 44q5 4 10 0" fill="none"/>`,
};

export const ICON_NAMES = Object.keys(ICONS);

/** Ikona w jednym stylu: płaski kolor i ciemny kontur. */
export function icon(name: string, cls = "g-icon"): HTMLElement {
  const el = document.createElement("span");
  el.className = cls;
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `<svg viewBox="0 0 64 64" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round">${ICONS[name] ?? ""}</svg>`;
  return el;
}

const merlons = (x: number, y: number, count: number, w = 9) => Array.from({ length: count }, (_, i) => `<path d="M${x + i * w * 1.7} ${y}h${w}v9h-${w}z"/>`).join("");
const pennants = (y: number, colors: string[]) => Array.from({ length: 14 }, (_, i) => `<path d="M${i * 31 - 8} ${y + 10 * Math.sin((i / 13) * Math.PI)}l22 3-13 19z" fill="${colors[i % colors.length]}"/>`).join("");

const shroom = (x: number, y: number, k: number, cap: string) =>
  `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-7 0c3-10 3-20 1-28H6c-2 8-2 18 1 28z" fill="#fff1dc"/><path d="M-28-24C-28-44-14-54 0-54s28 10 28 30c-12 5-44 5-56 0z" fill="${cap}"/><g fill="#fff" opacity=".9"><circle cx="-12" cy="-36" r="4"/><circle cx="4" cy="-44" r="4"/><circle cx="14" cy="-31" r="4"/></g><circle cx="-3" cy="-14" r="1.800" fill="#3b2430"/><circle cx="4" cy="-14" r="1.800" fill="#3b2430"/></g>`;
const dew = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#8ff0f2"/><circle cx="${x - r / 3}" cy="${y - r / 3}" r="${r / 3}" fill="#fff"/>`;

const SCENES = {
  forest: `<defs><linearGradient id="g-sky-forest" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6f9be0"/><stop offset=".55" stop-color="#f3a5cf"/><stop offset="1" stop-color="#ffe3c2"/></linearGradient></defs>
<path fill="url(#g-sky-forest)" d="M0 0h400v220H0z"/><circle cx="200" cy="112" r="40" fill="#fff6dc" opacity=".8"/>
<g fill="#fff" opacity=".55"><ellipse cx="70" cy="60" rx="46" ry="12"/><ellipse cx="330" cy="82" rx="50" ry="11"/><ellipse cx="236" cy="38" rx="34" ry="8"/></g>
<path d="M0 142l52-46 44 34 48-44 52 50 60-54 50 44 46-28 48 36v86H0z" fill="#a58bd0"/><path d="M0 166q70-34 150-10t250-14v78H0z" fill="#6fae62"/>
${shroom(92, 184, 1.35, "#e0483e")}${shroom(302, 182, 1.5, "#a65cc4")}${shroom(248, 184, 0.7, "#f08a2c")}${shroom(148, 186, 0.6, "#f2b84b")}${shroom(360, 188, 0.75, "#e0483e")}${shroom(36, 190, 0.8, "#5f8fd8")}
<path d="M0 184q100-16 200-2t200-6v44H0z" fill="#2f7048"/>
${dew(198, 168, 10)}${dew(176, 178, 6)}${dew(222, 178, 7)}${dew(62, 110, 4)}${dew(268, 96, 5)}${dew(344, 122, 4)}${dew(128, 92, 4)}`,
  train: `<defs><linearGradient id="g-sky-train" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2d5d8f"/><stop offset=".6" stop-color="#f2b880"/><stop offset="1" stop-color="#ffe5b8"/></linearGradient></defs>
<path fill="url(#g-sky-train)" d="M0 0h400v220H0z"/><circle cx="92" cy="96" r="28" fill="#fff0c8"/>
<path d="M0 150l70-70 46 48 56-76 70 82 48-50 60 58 50-36v114H0z" fill="#6f7fa6"/><path d="M172 52l-20 27 14-5 7 9 9-8 13 3zM70 80l-16 16 13-3 9 6 6-6z" fill="#fff"/>
<path d="M0 168q90-34 190-12t210-14v78H0z" fill="#5d8f5a"/><path d="M0 184q120-14 400 0v36H0z" fill="#3f6f49"/>
<path d="M0 183h400" stroke="#4a3423" stroke-width="4"/><path d="M4 188h392" stroke="#8a5a33" stroke-width="7" stroke-dasharray="7 9"/>
<g fill="#fff" opacity=".85"><circle cx="262" cy="96" r="9"/><circle cx="246" cy="84" r="13"/><circle cx="222" cy="74" r="17"/><circle cx="192" cy="68" r="12"/></g>
<path d="M208 138h66v36h-66z" fill="#c63a2b"/><path d="M202 118h28v56h-28z" fill="#a52d22"/><path d="M198 112h36v7h-36z" fill="#3b2a22"/><path d="M207 124h17v16h-17z" fill="#ffe9a8"/><path d="M256 114h12v24h-12z" fill="#3b2a22"/><path d="M252 109h20v7h-20z" fill="#e0a22d"/><path d="M274 144h8v24h-8z" fill="#e0a22d"/><path d="M274 172l22 10h-22z" fill="#3b2a22"/>
<path d="M128 130h66v44h-66z" fill="#2f6f8f"/><path d="M124 124h74v7h-74z" fill="#24506a"/><path d="M136 138h13v14h-13zM155 138h13v14h-13zM174 138h13v14h-13z" fill="#ffe9a8"/>
<path d="M50 130h66v44H50z" fill="#d9952f"/><path d="M46 124h74v7H46z" fill="#a86d1d"/><path d="M58 138h13v14H58zM77 138h13v14H77zM96 138h13v14H96z" fill="#fff6dc"/><path d="M116 168h12v4h-12zM194 168h10v4h-10z" fill="#3b2a22"/>
<g fill="#3b2a22"><circle cx="66" cy="176" r="7"/><circle cx="100" cy="176" r="7"/><circle cx="144" cy="176" r="7"/><circle cx="178" cy="176" r="7"/><circle cx="216" cy="175" r="9"/><circle cx="240" cy="176" r="7"/><circle cx="260" cy="176" r="7"/></g>
<g fill="#2f5a3c"><path d="M330 176l16-46 16 46zM356 182l14-38 14 38zM18 182l12-34 12 34z"/></g>`,
  kitchen: `<defs><linearGradient id="g-sky-kitchen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a2a63"/><stop offset=".6" stop-color="#e07a72"/><stop offset="1" stop-color="#ffd9a0"/></linearGradient></defs>
<path fill="url(#g-sky-kitchen)" d="M0 0h400v220H0z"/><circle cx="200" cy="104" r="30" fill="#fff0c8"/>
<path d="M0 118h400v102H0z" fill="#2b6f7f"/><path d="M168 126h64M176 136h48M184 146h32" stroke="#ffe5b0" stroke-width="4" opacity=".7"/>
<path d="M20 74h66v92H20z" fill="#e8a04a"/><path d="M12 76l41-30 41 30z" fill="#a83c3c"/><path d="M92 92h52v74H92z" fill="#5fae9f"/><path d="M86 94l32-24 32 24z" fill="#2d6e63"/>
<path d="M314 70h66v96h-66z" fill="#c9648c"/><path d="M306 72l41-30 41 30z" fill="#5c3a78"/><path d="M256 92h52v74h-52z" fill="#f0d08a"/><path d="M250 94l32-24 32 24z" fill="#c0612f"/>
<g fill="#fff0b0"><path d="M30 88h14v16H30zM60 88h14v16H60zM102 104h12v14h-12zM122 104h12v14h-12zM324 86h14v16h-14zM354 86h14v16h-14zM266 104h12v14h-12zM286 104h12v14h-12z"/></g>
<path d="M18 126h70v10l-9 8-9-8-8 8-9-8-9 8-9-8-9 8-9-8z" fill="#fff"/><path d="M312 126h70v10l-9 8-9-8-8 8-9-8-9 8-9-8-9 8-9-8z" fill="#fff"/>
<path d="M0 164h400v56H0z" fill="#7a4d35"/><path d="M0 164h400v7H0z" fill="#9c6646"/>
<path d="M162 142h76v28c0 14-12 22-26 22h-24c-14 0-26-8-26-22z" fill="#4b5966"/><path d="M154 138h92v9h-92z" fill="#38434e"/><ellipse cx="200" cy="138" rx="38" ry="6" fill="#ff9a4a"/>
<path d="M180 126q-9-12 0-22M200 124q-9-12 0-24M220 126q-9-12 0-22" stroke="#fff" stroke-width="5" fill="none" opacity=".75"/>
<path d="M0 26q100 30 200 6t200-8" stroke="#2a1c40" stroke-width="2" fill="none"/><g fill="#ffd166"><circle cx="40" cy="38" r="6"/><circle cx="92" cy="45" r="6"/><circle cx="146" cy="43" r="6"/><circle cx="200" cy="34" r="6"/><circle cx="254" cy="26" r="6"/><circle cx="308" cy="24" r="6"/><circle cx="362" cy="25" r="6"/></g>`,
  birds: `<defs><linearGradient id="g-sky-birds" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a98be0"/><stop offset=".45" stop-color="#8fc3ea"/><stop offset="1" stop-color="#ffe0c2"/></linearGradient></defs>
<path fill="url(#g-sky-birds)" d="M0 0h400v220H0z"/><g fill="#fff" opacity=".45"><ellipse cx="70" cy="52" rx="60" ry="14"/><ellipse cx="318" cy="84" rx="70" ry="13"/><ellipse cx="180" cy="26" rx="50" ry="9"/></g>
<path d="M0 132l54-40 52 34 60-52 66 56 54-30 60 36 54-24v108H0z" fill="#7fa8b8" opacity=".8"/>
<path d="M0 150q60-22 132-8t130 2 138-10v86H0z" fill="#3f7d4f"/><g fill="#2c6140"><path d="M10 156l15-48 15 48zM36 160l18-60 18 60zM68 158l13-42 13 42zM98 158l10-32 10 32z"/></g>
<path d="M120 172q90-26 280-14v62H90z" fill="#d9a93a"/><path d="M150 176l4-16 4 16zM190 174l4-18 4 18zM236 172l4-16 4 16zM290 172l4-18 4 18zM340 172l4-16 4 16z" fill="#f2cf6a"/>
<path d="M0 196q110-20 210-4t190-6v34H0z" fill="#2f86b5"/><path d="M30 204q20-6 40 0M150 206q20-6 40 0M280 202q20-6 40 0" stroke="#bfe8f5" stroke-width="3" fill="none"/>
<g><path d="M204 84c-26-26-64-34-104-24 14 2 22 6 28 12-12-2-22-1-32 3 14 1 24 5 32 11 22 14 48 14 76 8z" fill="#8a4b2a"/><path d="M212 84c22-32 56-46 98-42-13 4-20 9-25 16 12-3 21-3 31 0-13 2-23 8-30 15-19 17-44 22-72 19z" fill="#a35c33"/><path d="M190 82c10-8 26-8 38 0 12 3 20 8 28 18-14 2-26 2-36-1-14 4-26 0-30-17z" fill="#c67a45"/><path d="M190 82c-8-1-14 3-20 10 7 0 13 1 18 5 6-3 8-9 2-15z" fill="#fff"/><path d="M170 92l-9 5 11 1z" fill="#f2b233"/><circle cx="180" cy="89" r="2.4" fill="#1b1410"/></g>`,
  birds_las: `<defs><linearGradient id="g-sky-las" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe6d2"/><stop offset="1" stop-color="#6fa58a"/></linearGradient></defs>
<path fill="url(#g-sky-las)" d="M0 0h400v220H0z"/><path d="M0 60l40-26 34 20 30-34 44 30 40-26 48 30 40-30 44 28 40-18 40 24v162H0z" fill="#8fb8a4"/>
<g fill="#4c8a6c"><path d="M-10 190l34-130 34 130zM60 190l28-110 28 110zM128 190l32-124 32 124zM208 190l26-104 26 104zM262 190l34-132 34 132zM336 190l30-116 30 116z"/></g>
<g fill="#2b6448"><path d="M24 220l34-120 34 120zM104 220l28-96 28 96zM176 220l36-126 36 126zM246 220l26-92 26 92zM304 220l36-124 36 124zM-26 220l28-100 28 100zM372 220l28-104 28 104z"/></g>
<path d="M0 200q100-18 200-4t200-6v40H0z" fill="#1d4a36"/><g><path d="M300 34h34v30h-34z" fill="#a8713c"/><path d="M292 36l25-20 25 20z" fill="#c4502e"/><circle cx="317" cy="48" r="7" fill="#3b2416"/><path d="M296 64h42v5h-42z" fill="#7a4d28"/><path d="M317 69v22" stroke="#7a4d28" stroke-width="5"/></g>`,
  birds_laka: `<defs><linearGradient id="g-sky-laka" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8cc7ec"/><stop offset="1" stop-color="#fdf0c8"/></linearGradient></defs>
<path fill="url(#g-sky-laka)" d="M0 0h400v220H0z"/><circle cx="318" cy="54" r="26" fill="#fff6d6"/><g fill="#fff" opacity=".75"><ellipse cx="90" cy="50" rx="50" ry="12"/><ellipse cx="124" cy="42" rx="30" ry="10"/><ellipse cx="230" cy="76" rx="40" ry="9"/></g>
<path d="M0 132q80-40 180-14t220-20v122H0z" fill="#a9c065"/><path d="M0 160q110-34 220-8t180-12v80H0z" fill="#dcb145"/><path d="M0 190q90-20 200-6t200-8v44H0z" fill="#b98722"/>
<g stroke="#8a6414" stroke-width="3" fill="none" stroke-linecap="round"><path d="M30 196q0-22-6-34M40 198q2-20 10-32M110 192q0-22-6-34M120 194q2-20 10-32M196 196q0-22-6-34M206 198q2-20 10-32M286 192q0-22-6-34M296 194q2-20 10-32M364 194q0-22-6-34M374 196q2-20 10-32"/></g>
<g fill="#e4574f"><circle cx="70" cy="176" r="5"/><circle cx="160" cy="170" r="5"/><circle cx="250" cy="178" r="5"/><circle cx="332" cy="170" r="5"/></g><g fill="#fff"><circle cx="86" cy="186" r="4"/><circle cx="232" cy="164" r="4"/><circle cx="350" cy="184" r="4"/></g>`,
  birds_woda: `<defs><linearGradient id="g-sky-woda" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fb4e6"/><stop offset="1" stop-color="#e9f3f2"/></linearGradient></defs>
<path fill="url(#g-sky-woda)" d="M0 0h400v220H0z"/><path d="M0 104l60-30 50 20 70-40 60 36 60-26 100 38v118H0z" fill="#8fb1c4"/><path d="M0 122q100-12 200-4t200-6v108H0z" fill="#3f93c4"/>
<g stroke="#cfeaf6" stroke-width="3" fill="none" stroke-linecap="round"><path d="M40 146q14-6 28 0t28 0M180 138q14-6 28 0t28 0M296 152q14-6 28 0t28 0M110 172q14-6 28 0t28 0M240 180q14-6 28 0t28 0"/></g>
<path d="M0 204q90-20 170-2t230-10v28H0z" fill="#2b6a57"/>
<g stroke="#3c6b34" stroke-width="4" fill="none" stroke-linecap="round"><path d="M34 214V132M48 214V146M22 214V152M350 214V128M366 214V144M336 214V150M380 214V156"/></g><g fill="#7a4a24"><rect x="29" y="120" width="10" height="28" rx="5"/><rect x="43" y="134" width="10" height="26" rx="5"/><rect x="345" y="116" width="10" height="28" rx="5"/><rect x="361" y="132" width="10" height="26" rx="5"/></g>`,
  siege: `<defs><linearGradient id="g-sky-siege" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b1a3a"/><stop offset=".45" stop-color="#b5432e"/><stop offset="1" stop-color="#ffb555"/></linearGradient></defs>
<path fill="url(#g-sky-siege)" d="M0 0h400v220H0z"/><circle cx="305" cy="112" r="34" fill="#ffe2a0"/>
<path d="M0 150l58-62 38 36 52-70 60 74 44-40 52 52 46-34 50 44v70H0z" fill="#8c3b3a"/><path d="M148 54l-19 26 14-4 8 10 9-9 13 5z" fill="#ffd9b0"/>
<path d="M0 178l70-38 80 26 90-30 80 32 80-24v76H0z" fill="#5a2733"/>
<g fill="#2c1720"><path d="M96 104h34v90H96zM270 104h34v90h-34zM122 130h156v64H122z"/>${merlons(94, 95, 3)}${merlons(268, 95, 3)}${merlons(134, 121, 9)}</g>
<path d="M184 194v-28a16 16 0 0 1 32 0v28z" fill="#ffb555"/><path d="M106 122h9v14h-9zM281 122h9v14h-9z" fill="#ffcf70"/>
<path d="M113 95V62l28 9-28 10M287 95V62l28 9-28 10" fill="#e8572f"/>
<path d="M0 192q100-14 200 0t200-4v32H0z" fill="#1c0f16"/>
<g fill="#ffd166"><circle cx="60" cy="60" r="2"/><circle cx="215" cy="42" r="2.500"/><circle cx="352" cy="66" r="2"/><circle cx="232" cy="92" r="1.500"/><circle cx="34" cy="116" r="2"/></g>`,
  beach: `<defs><linearGradient id="g-sky-beach" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1fa7c9"/><stop offset=".7" stop-color="#9be3e6"/></linearGradient></defs>
<path fill="url(#g-sky-beach)" d="M0 0h400v220H0z"/><circle cx="330" cy="52" r="26" fill="#ffe27a"/>
<g fill="#fff" opacity=".9"><ellipse cx="78" cy="72" rx="34" ry="11"/><ellipse cx="96" cy="64" rx="22" ry="12"/><ellipse cx="238" cy="58" rx="28" ry="9"/></g>
<path d="M0 122h400v50H0z" fill="#168aad"/><path d="M0 134q25-9 50 0t50 0 50 0 50 0 50 0 50 0 50 0 50 0" fill="none" stroke="#d6fbff" stroke-width="3"/>
<path d="M0 160q110-26 210-6t190-10v76H0z" fill="#ffd98e"/>
<g fill="#eab565"><path d="M140 180l5-72h32l4 72zM222 180l4-72h32l5 72zM172 180v-46h58v46z"/>${merlons(143, 100, 3, 8)}${merlons(224, 100, 3, 8)}${merlons(177, 126, 4, 8)}</g>
<path d="M190 180v-18a11 11 0 0 1 22 0v18z" fill="#a8682f"/><path d="M161 100V70l26 8-26 9" fill="#ff6b57"/><path d="M243 100V70l26 8-26 9" fill="#2f6fd0"/>
<g transform="translate(320 176)"><path d="M-22 0q22-26 44 0-22 17-44 0z" fill="#e8413c"/><path d="M-8-13v-9M8-13v-9M-22-2l-13-10M22-2l13-10" stroke="#b92c2a" stroke-width="4"/><circle cx="-8" cy="-24" r="4" fill="#fff"/><circle cx="8" cy="-24" r="4" fill="#fff"/><path d="M-11-29l3-9 8 6 8-6 3 9" fill="#ffd166"/></g>
<path d="M58 184l10-26 26 26z" fill="#e8413c"/><path d="M76 184v-34" stroke="#8a5a33" stroke-width="4"/><path d="M42 156q34-40 68 0z" fill="#fff"/><path d="M58 145q18-20 18 11H42q4-6 16-11zM94 145q-10-10-18-9l10 20h24q-6-7-16-11z" fill="#ff6b57"/>
${pennants(4, ["#ff6b57", "#ffd166", "#2f6fd0", "#4caf6d"])}`,
};

export function scene(theme: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "g-scene";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `<svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMax slice">${(SCENES as Record<string, string>)[theme] ?? ""}</svg>`;
  return el;
}

export const SCENE_NAMES: readonly string[] = Object.keys(SCENES);
