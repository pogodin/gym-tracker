// UUID v7 (time-sortable, generated offline) and a hybrid logical clock for last-writer-wins sync.

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

export function uuidv7(now: number = Date.now()): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  let ts = now;
  for (let i = 5; i >= 0; i--) {
    b[i] = ts % 256;
    ts = Math.floor(ts / 256);
  }
  b[6] = (b[6] & 0x0f) | 0x70; // version 7
  b[8] = (b[8] & 0x3f) | 0x80; // variant
  const h = hex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Hybrid logical clock. Strings compare lexicographically in causal order:
 * 13-digit ms, 6-digit counter, device id.
 */
export class Hlc {
  private last = 0;
  private counter = 0;
  private readonly deviceId: string;
  private readonly clock: () => number;
  constructor(deviceId: string, clock: () => number = Date.now) {
    this.deviceId = deviceId;
    this.clock = clock;
  }

  now(): string {
    const t = this.clock();
    if (t > this.last) {
      this.last = t;
      this.counter = 0;
    } else {
      this.counter++;
    }
    return Hlc.format(this.last, this.counter, this.deviceId);
  }

  /** Advance past a timestamp received from another device. */
  observe(remote: string): void {
    const [ms, counter] = remote.split('-');
    const t = Number(ms);
    const c = Number(counter);
    if (t > this.last || (t === this.last && c > this.counter)) {
      this.last = t;
      this.counter = c;
    }
  }

  static format(ms: number, counter: number, deviceId: string): string {
    return `${String(ms).padStart(13, '0')}-${String(counter).padStart(6, '0')}-${deviceId}`;
  }
}
