/** Głęboka kopia danych JSON (manifesty, nakładki, wpisy). Bez zależności od DOM/Node. */
export function cloneJson<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}
