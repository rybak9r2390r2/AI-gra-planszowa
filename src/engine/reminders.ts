/** Kolejka przypomnień. Kolejność ustala moduł gry, gracz potwierdza wynik na stole. */
export type Reminder = { target: number; status: "pending" | "done" | "skip" };
export function reminders(targets: number[]): Reminder[] {
  return [...new Set(targets)].map(target => ({ target, status: "pending" }));
}
export function resolveNext(queue: Reminder[], status: "done" | "skip") {
  const first = queue.findIndex(item => item.status === "pending");
  if (first < 0) throw Error("Brak oczekujących aktywacji");
  return queue.map((item, index) => index === first ? { ...item, status } : item);
}
