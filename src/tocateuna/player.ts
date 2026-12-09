/**
 * Reproductor de cortes con Web Audio: decodifica el archivo una vez y cada corte
 * se toca con AudioBufferSourceNode.start(0, inicio, duración), que corta con
 * precisión de muestra (un <audio> con setTimeout se pasa por decenas de ms).
 */
type Ctx = AudioContext;

export class Cortes {
  private ctx: Ctx | null = null;
  private buf: AudioBuffer | null = null;
  private src: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private t0 = 0;
  private dur = 0;
  private loading: Promise<void> | null = null;
  private url = '';

  private context(): Ctx {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
    }
    return this.ctx;
  }

  /** Descarga y decodifica. Si falla, se puede volver a llamar (reintento). */
  load(url: string): Promise<void> {
    if (this.buf && this.url === url) return Promise.resolve();
    if (this.loading && this.url === url) return this.loading;
    this.url = url;
    this.buf = null;
    this.loading = (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`audio ${res.status}`);
      const data = await res.arrayBuffer();
      const ctx = this.context();
      const buf = await new Promise<AudioBuffer>((ok, bad) => {
        // Safari antiguo solo acepta la versión con callbacks
        const p = ctx.decodeAudioData(data, ok, bad);
        if (p && typeof (p as Promise<AudioBuffer>).then === 'function') (p as Promise<AudioBuffer>).then(ok, bad);
      });
      // Si mientras tanto se pidió otra canción, este audio ya no corresponde
      if (this.url === url) this.buf = buf;
    })().catch((e) => {
      this.loading = null;
      throw e;
    });
    return this.loading;
  }

  get ready() {
    return !!this.buf;
  }

  /** Toca `segundos` desde `inicio`. Detiene lo que estuviera sonando. */
  async play(inicio: number, segundos: number, onEnd: () => void): Promise<void> {
    if (!this.buf) throw new Error('audio no cargado');
    const ctx = this.context();
    if (ctx.state === 'suspended') await ctx.resume();
    this.stop();
    const src = ctx.createBufferSource();
    src.buffer = this.buf;
    // Rampa de 8 ms al final para que el corte no haga "clic"
    const gain = ctx.createGain();
    const now = ctx.currentTime + 0.02;
    const dur = Math.min(segundos, this.buf.duration - inicio);
    gain.gain.setValueAtTime(1, now);
    gain.gain.setValueAtTime(1, now + Math.max(0, dur - 0.008));
    gain.gain.linearRampToValueAtTime(0, now + dur);
    src.connect(gain).connect(ctx.destination);
    src.onended = () => {
      if (this.src !== src) return; // ya lo reemplazó otro corte
      this.src = null;
      onEnd();
    };
    src.start(now, inicio, dur);
    this.src = src;
    this.gain = gain;
    this.t0 = now;
    this.dur = dur;
  }

  /** Segundos sonados del corte actual (0 si no suena nada). */
  elapsed(): number {
    if (!this.src || !this.ctx) return 0;
    return Math.max(0, Math.min(this.dur, this.ctx.currentTime - this.t0));
  }

  get playing() {
    return !!this.src;
  }

  stop() {
    const s = this.src;
    this.src = null;
    if (s) {
      s.onended = null;
      try {
        s.stop();
      } catch {
        /* ya había terminado */
      }
      s.disconnect();
    }
    this.gain?.disconnect();
    this.gain = null;
  }
}
