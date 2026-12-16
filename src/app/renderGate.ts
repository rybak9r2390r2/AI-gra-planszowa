// Bramka renderowania: w trakcie przygotowania ekranu (asynchroniczne odczyty z IndexedDB)
// prośby o odświeżenie są odkładane i wykonywane raz, na końcu, z aktualnym stanem.
// Chroni przed spóźnionym odświeżeniem (np. sygnałem z Service Workera), które przerysowałoby
// ekran w połowie przełączania i zgubiło wpisy. Bez DOM, testowane w Node.
export class RenderGate {
  private depth = 0;
  private pending = false;
  private readonly draw: () => void;

  constructor(draw: () => void) {
    this.draw = draw;
  }

  get busy(): boolean {
    return this.depth > 0;
  }

  /** Prośba o odświeżenie: od razu albo po zakończeniu trwającej nawigacji. */
  request(): void {
    if (this.depth > 0) {
      this.pending = true;
      return;
    }
    this.pending = false;
    this.draw();
  }

  /** Wykonuje fn z zablokowanym renderowaniem; zaległe odświeżenie następuje raz, po zakończeniu. */
  async during<T>(fn: () => Promise<T>): Promise<T> {
    this.depth++;
    try {
      return await fn();
    } finally {
      this.depth--;
      if (this.depth === 0 && this.pending) {
        this.pending = false;
        this.draw();
      }
    }
  }
}
