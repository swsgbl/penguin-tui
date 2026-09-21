/**
 * TUI `/model` argument resolution: pick one configured model by 1-based list number,
 * `provider/id` pair, or a model-id fragment. Pure logic — no terminal I/O — so it is
 * fully unit-testable.
 */

/** The model fields `/model` needs (a structural subset of core's ModelEntry). */
export interface PickerModelEntry {
  provider: string;
  model_id: string;
}

export type ModelPick =
  { ok: true; entry: PickerModelEntry } | { ok: false; reason: "none" | "ambiguous" };

/**
 * Resolve a `/model` argument, most specific first:
 *
 * 1. a number picks the list position the user saw (`/model 2`);
 * 2. `provider/id` narrows to that provider, id as a substring (`/model zhipu/glm`);
 * 3. a bare exact model_id (`/model glm-5.2`) — gateways resell the same upstream id
 *    under several providers, so an exact id is only unambiguous within one provider;
 * 4. a bare fragment (`/model glm`) as a substring over all ids.
 *
 * Anything matching zero entries reports "none"; two or more report "ambiguous".
 */
export function pickModel(entries: readonly PickerModelEntry[], arg: string): ModelPick {
  if (/^\d+$/.test(arg)) {
    const entry = entries[Number(arg) - 1];
    return entry ? { ok: true, entry } : { ok: false, reason: "none" };
  }
  const slash = arg.indexOf("/");
  if (slash > 0 && slash < arg.length - 1) {
    const provider = arg.slice(0, slash).toLowerCase();
    const needle = arg.slice(slash + 1).toLowerCase();
    // Exact model_id within the provider wins before substring (gateways resell the
    // same upstream id under suffixed variants — deepseek-v4-flash vs -flash-2).
    const exactHits = entries.filter(
      (e) => e.provider.toLowerCase() === provider && e.model_id.toLowerCase() === needle,
    );
    if (exactHits.length > 0) return uniqueOrReport(exactHits);
    return uniqueOrReport(
      entries.filter(
        (e) => e.provider.toLowerCase() === provider && e.model_id.toLowerCase().includes(needle),
      ),
    );
  }
  const lower = arg.toLowerCase();
  const exact = entries.filter((e) => e.model_id.toLowerCase() === lower);
  if (exact.length > 0) return uniqueOrReport(exact);
  return uniqueOrReport(entries.filter((e) => e.model_id.toLowerCase().includes(lower)));
}

function uniqueOrReport(hits: readonly PickerModelEntry[]): ModelPick {
  if (hits.length === 0) return { ok: false, reason: "none" };
  if (hits.length > 1) return { ok: false, reason: "ambiguous" };
  return { ok: true, entry: hits[0]! };
}
