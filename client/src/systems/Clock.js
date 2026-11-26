import { settings } from './Settings.js';

export const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const SEASONS = ['Primavera', 'Verano', 'Otoño', 'Invierno'];

/** Reloj del mundo: minutos de juego que avanzan según la duración del día configurada. */
export class Clock {
  constructor(day = 1, minutes = 8 * 60) {
    this.day = day;
    this.minutes = minutes;
    this.paused = false;
    this.speedOverride = null;
  }

  /** minutos de juego por segundo real */
  get rate() {
    if (this.speedOverride !== null) return this.speedOverride;
    return 1440 / (Math.max(2, settings.get('dayMinutes')) * 60);
  }

  update(dt) {
    if (this.paused) return;
    this.minutes += dt * this.rate;
    while (this.minutes >= 1440) {
      this.minutes -= 1440;
      this.day++;
    }
  }

  /** Salta `min` minutos de juego (viajes en transporte). */
  advance(min) {
    this.minutes += Math.max(0, min);
    while (this.minutes >= 1440) {
      this.minutes -= 1440;
      this.day++;
    }
  }

  /** Minutos absolutos desde el inicio (día * 1440 + minutos). */
  get abs() {
    return this.day * 1440 + this.minutes;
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
