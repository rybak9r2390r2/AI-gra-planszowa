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

export function scene(theme: keyof typeof SCENES): HTMLElement {
  const el = document.createElement("div");
  el.className = "g-scene";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `<svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMax slice">${SCENES[theme]}</svg>`;
  return el;
}
