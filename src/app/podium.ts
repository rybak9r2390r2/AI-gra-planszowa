// Karta Podium: model (czysty, testowany w Node) i rysowanie na <canvas> (przeglądarka).
import type { MatchResult } from "../engine/index.ts";
import type { MatchRecord } from "./match.ts";

export interface PodiumModel {
  title: string;
  subtitle: string;
  places: { place: number; name: string; total: number }[];
  others: { place: number; name: string; total: number }[];
  solo: string | null;
  shared_win: boolean;
  footer: string;
}

export function podiumModel(rec: MatchRecord, res: MatchResult): PodiumModel {
  const name = (pid: string) => rec.players.find((p) => p.id === pid)?.name ?? pid;
  const all = res.ranking.map((r) => ({ place: r.place, name: name(r.player_id), total: r.total }));
  const date = new Date(`${rec.date}T12:00:00`).toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric" });
  let solo: string | null = null;
  if (res.solo) {
    solo = res.solo.achieved ? `Ranga: ${res.solo.achieved.label}` : "Poniżej pierwszego progu rangi";
    if (res.solo.beat_personal_best) solo += ` · nowy rekord (poprzedni ${res.solo.personal_best})`;
  }
  return {
    title: rec.game_title,
    subtitle: [date, ...rec.patch_titles].join(" · "),
    places: all.filter((p) => p.place <= 3).slice(0, 6),
    others: all.filter((p) => p.place > 3),
    solo,
    shared_win: all.filter((p) => p.place === 1).length > 1,
    footer: "Uniwersalny Kalkulator Punktów",
  };
}

// ---------- rysowanie ----------

const W = 1080;
const H = 1350;
const COLORS = { bg1: "#14161c", bg2: "#262b38", text: "#eceff4", muted: "#9aa3b2", gold: "#f2b84b", silver: "#c9d1dc", bronze: "#d08a5b", card: "#1e212a" };
const MEDAL = [COLORS.gold, COLORS.silver, COLORS.bronze];

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, size: number, weight = "700"): void {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    s -= 2;
  } while (ctx.measureText(text).width > maxWidth && s > 12);
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > maxWidth) t = t.slice(0, -1);
  return t + "…";
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawPodium(canvas: HTMLCanvasElement, m: PodiumModel): void {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Brak obsługi canvas.");
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, COLORS.bg2);
  g.addColorStop(1, COLORS.bg1);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  ctx.fillStyle = COLORS.gold;
  fitText(ctx, m.title, W - 120, 76);
  ctx.fillText(m.title, W / 2, 140);
  ctx.fillStyle = COLORS.muted;
  fitText(ctx, m.subtitle, W - 120, 34, "500");
  ctx.fillText(m.subtitle, W / 2, 196);

  // Podium: 2. – 1. – 3. miejsce; przy remisach kolejne osoby z tym samym miejscem.
  const cols = m.places.slice(0, 3);
  const order = cols.length === 3 ? [cols[1], cols[0], cols[2]] : cols.length === 2 ? [cols[1], cols[0]] : cols;
  const colW = 300;
  const gap = 30;
  const startX = (W - (order.length * colW + (order.length - 1) * gap)) / 2;
  const baseY = 1000;
  const heights: Record<number, number> = { 1: 420, 2: 320, 3: 250 };
  order.forEach((p, i) => {
    const x = startX + i * (colW + gap);
    const h = heights[p.place] ?? 220;
    const y = baseY - h;
    ctx.fillStyle = COLORS.card;
    roundRect(ctx, x, y, colW, h, 28);
    ctx.fill();
    ctx.fillStyle = MEDAL[p.place - 1] ?? COLORS.muted;
    ctx.fillRect(x + 24, y, colW - 48, 10);
    // Medal: koło z numerem miejsca (bez emoji, żeby wyglądało tak samo na każdym urządzeniu).
    ctx.beginPath();
    ctx.arc(x + colW / 2, y - 70, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.bg1;
    ctx.font = "800 60px system-ui, sans-serif";
    ctx.fillText(String(p.place), x + colW / 2, y - 48);
    ctx.fillStyle = COLORS.text;
    fitText(ctx, p.name, colW - 40, 50);
    ctx.fillText(ellipsize(ctx, p.name, colW - 40), x + colW / 2, y + 90);
    ctx.fillStyle = MEDAL[p.place - 1] ?? COLORS.text;
    ctx.font = "800 72px system-ui, sans-serif";
    ctx.fillText(String(p.total), x + colW / 2, y + 180);
    ctx.fillStyle = COLORS.muted;
    ctx.font = "500 30px system-ui, sans-serif";
    ctx.fillText("pkt", x + colW / 2, y + 220);
  });

  let y = baseY + 70;
  ctx.font = "500 36px system-ui, sans-serif";
  if (m.shared_win) {
    ctx.fillStyle = COLORS.gold;
    ctx.fillText("Wspólne zwycięstwo", W / 2, y);
    y += 56;
  }
  if (m.solo) {
    ctx.fillStyle = COLORS.gold;
    fitText(ctx, m.solo, W - 120, 38, "600");
    ctx.fillText(m.solo, W / 2, y);
    y += 56;
  }
  const rest = [...m.places.slice(3), ...m.others];
  if (rest.length) {
    ctx.fillStyle = COLORS.text;
    ctx.font = "500 32px system-ui, sans-serif";
    const line = rest.map((p) => `${p.place}. ${p.name} ${p.total}`).join("   ·   ");
    fitText(ctx, line, W - 120, 32, "500");
    ctx.fillText(line, W / 2, y);
  }
  ctx.fillStyle = COLORS.muted;
  ctx.font = "500 26px system-ui, sans-serif";
  ctx.fillText(m.footer, W / 2, H - 50);
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Nie udało się utworzyć obrazu."))), "image/png"));
}

export function podiumFileName(rec: MatchRecord): string {
  const slug = rec.game_id.replace(/[^a-z0-9-]+/gi, "-");
  return `podium-${slug}-${rec.date}.png`;
}
