// Statystyki historii partii (z tabeli matches). Bez DOM, testowane w Node.
import type { MatchRecord } from "./match.ts";
import { calculate } from "./match.ts";

export interface StatsFilter {
  game_id?: string;
  /** Imię gracza (bez rozróżniania wielkości liter). */
  player?: string;
}

export interface PlayerStats {
  name: string;
  played: number;
  /** Partie z co najmniej dwoma ludźmi (tylko w nich liczą się zwycięstwa). */
  played_multi: number;
  wins: number;
  win_rate: number | null;
  avg: number;
  best: number;
  best_game: string;
}

export interface GameStats {
  game_id: string;
  title: string;
  played: number;
  record: { score: number; player: string; date: string; match_id: string } | null;
  avg_winner: number | null;
}

export interface RecordEntry {
  score: number;
  player: string;
  game: string;
  date: string;
  match_id: string;
}

export interface Stats {
  matches: number;
  players: PlayerStats[];
  games: GameStats[];
  top_scores: RecordEntry[];
  /** Do list wyboru w filtrach (z całej historii, nie tylko z przefiltrowanej). */
  all_games: { game_id: string; title: string }[];
  all_players: string[];
}

const key = (name: string) => name.trim().toLowerCase();
const round1 = (n: number) => Math.round(n * 10) / 10;

export function computeStats(history: MatchRecord[], filter: StatsFilter = {}): Stats {
  const finished = history.filter((m) => m.status === "finished");
  const allGames = new Map<string, string>();
  const allPlayers = new Map<string, string>();
  for (const m of finished) {
    allGames.set(m.game_id, m.game_title);
    for (const p of m.players) if (!allPlayers.has(key(p.name))) allPlayers.set(key(p.name), p.name);
  }
  const wanted = filter.player ? key(filter.player) : null;
  const list = finished.filter((m) => (!filter.game_id || m.game_id === filter.game_id) && (!wanted || m.players.some((p) => key(p.name) === wanted)));

  const players = new Map<string, PlayerStats & { sum: number }>();
  const games = new Map<string, GameStats & { winSum: number; winN: number }>();
  const scores: RecordEntry[] = [];

  for (const m of list) {
    const r = calculate(m);
    const humans = m.players.filter((p) => (p.role ?? "human") === "human");
    const multi = humans.length >= 2;
    const g = games.get(m.game_id) ?? { game_id: m.game_id, title: m.game_title, played: 0, record: null, avg_winner: null, winSum: 0, winN: 0 };
    g.played++;
    const top = r.ranking[0];
    if (top && multi) {
      g.winSum += top.total;
      g.winN++;
    }
    for (const p of humans) {
      const total = r.totals[p.id];
      const place = r.ranking.find((x) => x.player_id === p.id)?.place ?? 0;
      const k = key(p.name);
      const s = players.get(k) ?? { name: p.name, played: 0, played_multi: 0, wins: 0, win_rate: null, avg: 0, best: -Infinity, best_game: "", sum: 0 };
      s.played++;
      s.sum += total;
      if (multi) {
        s.played_multi++;
        if (place === 1) s.wins++;
      }
      if (total > s.best) {
        s.best = total;
        s.best_game = m.game_title;
      }
      players.set(k, s);
      const entry = { score: total, player: p.name, game: m.game_title, date: m.date, match_id: m.match_id };
      scores.push(entry);
      if (!g.record || total > g.record.score) g.record = { score: total, player: p.name, date: m.date, match_id: m.match_id };
    }
    games.set(m.game_id, g);
  }

  const playerList = [...players.values()]
    .filter((s) => !wanted || key(s.name) === wanted)
    .map(({ sum, ...s }) => ({ ...s, avg: round1(sum / s.played), win_rate: s.played_multi ? round1((s.wins / s.played_multi) * 100) : null }))
    .sort((a, b) => b.wins - a.wins || (b.win_rate ?? -1) - (a.win_rate ?? -1) || b.played - a.played || a.name.localeCompare(b.name, "pl"));
  const gameList = [...games.values()]
    .map(({ winSum, winN, ...g }) => ({ ...g, avg_winner: winN ? round1(winSum / winN) : null }))
    .sort((a, b) => b.played - a.played || a.title.localeCompare(b.title, "pl"));
  const top_scores = scores
    .filter((s) => !wanted || key(s.player) === wanted)
    .sort((a, b) => b.score - a.score || a.date.localeCompare(b.date))
    .slice(0, 5);

  return {
    matches: list.length,
    players: playerList,
    games: gameList,
    top_scores,
    all_games: [...allGames.entries()].map(([game_id, title]) => ({ game_id, title })).sort((a, b) => a.title.localeCompare(b.title, "pl")),
    all_players: [...allPlayers.values()].sort((a, b) => a.localeCompare(b, "pl")),
  };
}
