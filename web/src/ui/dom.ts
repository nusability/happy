export const coin = '<svg class="coin" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.5"/><path d="M5.5 13l-1-6 3.2 2.4L10 5.5l2.3 3.9L15.5 7l-1 6z"/></svg>';

/** Runs `apply` only when a value differs from last time, so a per-frame update costs no layout. */
export class Watcher {
  private readonly last = new Map<string, unknown>();

  on<T>(key: string, value: T, apply: (value: T) => void): void {
    if (this.last.has(key) && this.last.get(key) === value) return;
    this.last.set(key, value);
    apply(value);
  }

  clear(): void { this.last.clear(); }
}

/** Acts on touch-down, not on release. A click with no pointer behind it is the keyboard's. */
export function press(button: HTMLElement, action: () => void): void {
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (button.getAttribute('aria-disabled') === 'true') return;
    button.classList.remove('pressed');
    void button.offsetWidth;
    button.classList.add('pressed');
    action();
  });
  button.addEventListener('click', (e) => { if (e.detail === 0) action(); });
}
