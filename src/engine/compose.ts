import { cloneJson } from "./clone.ts";
import { applyFlowPatch } from "./sanitizeFlow.ts";
import { applyGuidePatch } from "./sanitizeGuide.ts";
import type { GameManifest, RulePatch } from "./types.ts";

/**
 * Nakłada nakładki (warianty, dodatki, tryb solo) na manifest gry bazowej.
 * Kolejność wg priorytetu (malejąco ważne później). Nie modyfikuje argumentów.
 * Błędy konfiguracji (zły target, kolizja exclusive_group, nieznany wiersz) rzucają wyjątek.
 */
export function composeManifest(base: GameManifest, patches: RulePatch[]): GameManifest {
  const result: GameManifest = cloneJson(base);

  const seenGroups = new Map<string, string>();
  for (const patch of patches) {
    if (patch.target_game_id !== base.meta.game_id) {
      throw new Error(`Nakładka ${patch.patch_id} dotyczy gry ${patch.target_game_id}, a nie ${base.meta.game_id}.`);
    }
    if (patch.exclusive_group) {
      const other = seenGroups.get(patch.exclusive_group);
      if (other) {
        throw new Error(
          `Nakładki ${other} i ${patch.patch_id} wykluczają się (grupa ${patch.exclusive_group}).`,
        );
      }
      seenGroups.set(patch.exclusive_group, patch.patch_id);
    }
  }

  const ordered = patches
    .map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.priority - b.p.priority || a.i - b.i)
    .map((x) => x.p);

  for (const patch of ordered) {
    const ops = patch.operations;
    const indexOf = (id: string) => {
      const idx = result.rows.findIndex((r) => r.id === id);
      if (idx < 0) throw new Error(`Nakładka ${patch.patch_id}: brak wiersza „${id}”.`);
      return idx;
    };

    for (const id of ops.remove_row ?? []) result.rows.splice(indexOf(id), 1);

    for (const { row_id, row } of ops.replace_row ?? []) {
      result.rows[indexOf(row_id)] = cloneJson(row);
    }

    for (const { after_row_id, row } of ops.add_rows ?? []) {
      if (result.rows.some((r) => r.id === row.id)) {
        throw new Error(`Nakładka ${patch.patch_id}: wiersz „${row.id}” już istnieje.`);
      }
      const at = after_row_id === null ? result.rows.length : indexOf(after_row_id) + 1;
      result.rows.splice(at, 0, cloneJson(row));
    }

    if (ops.modify_rules) Object.assign(result.rules, cloneJson(ops.modify_rules));

    if (ops.modify_meta) {
      const { players, ...rest } = ops.modify_meta;
      Object.assign(result.meta, cloneJson(rest));
      if (players) Object.assign(result.meta.players, players);
    }

    if (ops.solo_config) result.solo_config = cloneJson(ops.solo_config);

    if (ops.flow) result.flow = applyFlowPatch(result.flow, ops.flow, patch.patch_id);

    if (ops.guide) {
      const guide = applyGuidePatch(result.guide, ops.guide);
      if (guide) result.guide = guide;
    }
  }
  return result;
}
