import { settings } from './Settings.js';

export const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const SEASONS = ['Primavera', 'Verano', 'Otoño', 'Invierno'];

/**
 * Reloj del mundo: minutos de juego que avanzan según la duración del día configurada.
 *
 * En un mundo en línea (`online = true`) la hora la marca el servidor y es la
 * misma para todos. Las actividades que aceleran el tiempo (dormir, trabajar,
 * la cárcel) no pueden adelantar el reloj de los demás: el tiempo extra se
 * acumula sólo para el jugador en `extra` (lo usan necesidades y actividades
 * a través de `abs`).
 */
export class Clock {
  constructor(day = 1, minutes = 8 * 60) {
    this.day = day;
    this.minutes = minutes;
    this.paused = false;
    this._speed = null;
    this.online = false;
    this.extra = 0;
  }

  get speedOverride() {
    return this._speed;
  }

  set speedOverride(v) {
    this._speed = v;
  }

  /** minutos de juego por segundo real del reloj compartido */
  get baseRate() {
    return 1440 / (Math.max(2, settings.get('dayMinutes')) * 60);
  }

  /** minutos de juego por segundo real */
  get rate() {
    if (this.online) return this.onlineRate ?? 1;
    if (this._speed !== null) return this._speed;
    return this.baseRate;
  }

  update(dt) {
    if (this.paused) return;
    this.minutes += dt * this.rate;
    // en línea, la aceleración de una actividad sólo cuenta para este jugador
    if (this.online && this._speed !== null) this.extra += dt * Math.max(0, this._speed - this.rate);
    while (this.minutes >= 1440) {
      this.minutes -= 1440;
      this.day++;
    }
  }

  /** Salta `min` minutos de juego (viajes en transporte). En línea, sólo para este jugador. */
  advance(min) {
    if (this.online) {
      this.extra += Math.max(0, min);
      return;
    }
    this.minutes += Math.max(0, min);
    while (this.minutes >= 1440) {
      this.minutes -= 1440;
      this.day++;
    }
  }

  /** Ajusta la hora a la del servidor (mundos en línea). */
  sync(day, minutes) {
    const diff = day * 1440 + minutes - (this.day * 1440 + this.minutes);
    // pequeños desfases se corrigen suavemente; los grandes, de golpe
    if (Math.abs(diff) > 3) {
      this.day = day;
      this.minutes = minutes;
    }
  }

  /** Minutos absolutos (día * 1440 + minutos, más el tiempo propio acelerado en línea). */
  get abs() {
    return this.day * 1440 + this.minutes + this.extra;
  }

  get hour() {
    return this.minutes / 60;
  }

  get weekday() {
    return WEEKDAYS[(this.day - 1) % 7];
  }

  get season() {
    return SEASONS[Math.floor((this.day - 1) / 28) % 4];
  }

  timeString() {
    const h = Math.floor(this.minutes / 60);
    const m = Math.floor(this.minutes % 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
}
