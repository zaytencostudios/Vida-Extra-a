import { h, icon, uiRoot, modal } from './dom.js';
import { MINIMAP_COLORS } from '../art/groundArt.js';
import { settings, keyLabel } from '../systems/Settings.js';
import { WEATHER } from '../systems/Weather.js';
import { cloud, STATUS_LABEL } from '../systems/Cloud.js';
import { music } from '../systems/Music.js';

const WEATHER_ICON = { despejado: 'sun', nublado: 'cloud', lluvia: 'rain', tormenta: 'storm', niebla: 'fog' };
const BUILDING_COLORS = {
  house: '#b0755b',
  apartment: '#a8826a',
  office: '#5f7d99',
  school: '#c49a6c',
  hospital: '#e9eef0',
  gym: '#4a505c',
  supermarket: '#2a9d8f',
  mall: '#d8c9b2',
  cinema: '#5b3f6e',
  cafe: '#c4553b',
  restaurant: '#e76f51',
  clothing: '#2b2d42',
  bakery: '#e9c46a',
  hotel: '#b08d57',
  bank: '#d8d2c4',
  police: '#1d3557',
  library: '#c98c6b',
  market: '#e9c46a',
  pharmacy: '#2a9d8f',
};

/** Imagen base del mapa en proyección isométrica (k píxeles por baldosa en X). */
export function renderMapImage(map, k) {
  const W = map.size * 2 * k;
  const H = map.size * k;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.setTransform(k, k / 2, -k, k / 2, W / 2, 0);
  for (let y = 0; y < map.size; y++)
    for (let x = 0; x < map.size; x++) {
      ctx.fillStyle = MINIMAP_COLORS[map.ground[map.idx(x, y)]] || '#6c9a4a';
      ctx.fillRect(x, y, 1.04, 1.04);
    }
  for (const o of map.objects) {
    if (o.cat === 'building') {
      ctx.fillStyle = BUILDING_COLORS[o.type] || '#999';
      ctx.fillRect(o.x, o.y, o.w, o.d);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 0.15;
      ctx.strokeRect(o.x, o.y, o.w, o.d);
    } else if (o.cat === 'tree') {
      ctx.fillStyle = '#3d6b34';
      ctx.fillRect(o.x + 0.1, o.y + 0.1, 0.8, 0.8);
    }
  }
  return c;
}

export function gridToMap(x, y, k, size) {
  return { x: (x - y) * k + size * k, y: ((x + y) * k) / 2 };
}

export class Hud {
  constructor(scene, { map, playerName, onAction, online = false }) {
    this.online = online;
    this.scene = scene;
    this.map = map;
    this.onAction = onAction;
    this.mapImg = renderMapImage(map, 3);
    this.build(playerName);
  }

  build(playerName) {
    const tool = (ic, label, action, phase) => {
      const keyCode = settings.get('keys')[action]?.[0];
      return h(
        'button',
        { class: 'tool' + (phase ? ' locked' : ''), 'data-tip': phase ? `${label} · próximamente` : `${label}${keyCode ? ' (' + keyLabel(keyCode) + ')' : ''}`, onclick: () => this.onAction(action) },
        icon(ic, 20),
        phase ? h('span', { class: 'tool-lock' }, icon('lock', 10)) : null
      );
    };

    this.portrait = h('canvas', { width: 56, height: 56, class: 'portrait' });
    this.nameEl = h('div', { class: 'p-name' }, playerName);
    this.placeEl = h('div', { class: 'p-place' }, '');
    this.timeEl = h('div', { class: 'clock-time' }, '08:00');
    this.dayEl = h('div', { class: 'clock-day' }, '');
    this.weatherIcon = h('span', { class: 'wicon' });
    this.weatherEl = h('span', { class: 'wlabel' }, '');
    this.mini = h('canvas', { width: 220, height: 132, class: 'minimap', title: 'Mapa (M)' });
    this.mini.addEventListener('click', () => this.onAction('map'));
    this.prompt = h('div', { class: 'prompt hidden', role: 'button', title: 'Tocar para hacerlo' });
    // el aviso también se puede tocar o pulsar (útil en celulares)
    this.prompt.addEventListener('click', () => this.onAction(this.prompt.dataset.action || 'interact'));
    this.moneyEl = h('div', { class: 'money panel compact', title: 'Tu dinero' }, '§ 0');
    this.fps = h('div', { class: 'fps hidden' });
    this.jobEl = h('div', { class: 'p-job' }, '');
    this.wantedEl = h('div', { class: 'wanted panel compact hidden', title: 'Nivel de búsqueda policial' }, ...Array.from({ length: 5 }, () => h('span', { class: 'st' }, '★')));
    this.progressBar = h('i');
    this.progressText = h('span', {}, '');
    this.progressEl = h('div', { class: 'action-progress panel compact hidden' }, this.progressText, h('div', { class: 'bar' }, this.progressBar));

    this.el = h(
      'div',
      { class: 'hud' },
      h('div', { class: 'hud-tl panel compact' }, this.portrait, h('div', {}, this.nameEl, this.jobEl, this.placeEl, (this.tagEl = h('div', { class: 'p-tag' }, 'Invitado')))),
      h(
        'div',
        { class: 'hud-tr' },
        h('div', { class: 'panel compact clock' }, h('div', {}, this.timeEl, this.dayEl), h('div', { class: 'weather' }, this.weatherIcon, this.weatherEl)),
        this.moneyEl,
        this.wantedEl,
        h('div', { class: 'panel compact mini-wrap' }, this.mini)
      ),
      h(
        'div',
        { class: 'hud-bottom panel compact' },
        tool('bag', 'Inventario', 'inventory'),
        tool('briefcase', 'Trabajo', 'jobs'),
        tool('hammer', 'Construir y propiedades', 'build'),
        tool('heart', 'Relaciones', 'relations'),
        tool('phone', 'Teléfono', 'phone'),
        tool('chat', 'Chat del mundo', 'chat', this.online ? null : 2),
        h('span', { class: 'tool-sep' }),
        tool('map', 'Mapa', 'map'),
        (this.musicBtn = tool(music.muted ? 'mute' : 'music', 'Música: activar o silenciar', 'music')),
        tool('gear', 'Pausa y configuración', 'pause')
      ),
      h(
        'div',
        { class: 'hud-bl' },
        h('button', { class: 'emote', 'data-tip': 'Saludar (1)', onclick: () => this.onAction('emoteWave') }, 'Saludar'),
        h('button', { class: 'emote', 'data-tip': 'Bailar (2)', onclick: () => this.onAction('emoteDance') }, 'Bailar'),
        h('button', { class: 'emote', 'data-tip': 'Hablar (3)', onclick: () => this.onAction('emoteTalk') }, 'Hablar')
      ),
      this.prompt,
      this.progressEl,
      this.fps
    );
    uiRoot().append(this.el);
    this.unsubMusic = music.onChange((muted) => {
      this.musicBtn.innerHTML = '';
      this.musicBtn.append(icon(muted ? 'mute' : 'music', 20));
      this.musicBtn.classList.toggle('off', muted);
    });
    this.musicBtn.classList.toggle('off', music.muted);
  }

  setPortrait(textureManager, key) {
    const frame = textureManager.getFrame(key, 'idle_2_0');
    if (!frame) return;
    const ctx = this.portrait.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 56, 56);
    // recorte de cabeza y hombros ampliado ×2
    ctx.drawImage(frame.source.image, frame.cutX + 7, frame.cutY + 8, 18, 18, 1, 1, 54, 54);
  }

  update({ clock, weather, player, district, fps, prompt, markers }) {
    this.timeEl.textContent = clock.timeString();
    this.dayEl.textContent = `${clock.weekday} · día ${clock.day}`;
    const wi = WEATHER_ICON[weather.type] || 'sun';
    const night = clock.hour < 6.5 || clock.hour > 19.8;
    const iconName = wi === 'sun' && night ? 'moon' : wi;
    if (this.weatherIcon.dataset.icon !== iconName) {
      this.weatherIcon.dataset.icon = iconName;
      this.weatherIcon.innerHTML = '';
      this.weatherIcon.append(icon(iconName, 18));
    }
    this.weatherEl.textContent = `${WEATHER[weather.type].label} · ${weather.temperature(clock.hour)}°C`;
    this.placeEl.textContent = district || 'Calles de Villa Aurora';
    this.fps.classList.toggle('hidden', !settings.get('showFps'));
    if (settings.get('showFps')) this.fps.textContent = `${Math.round(fps)} FPS`;
    if (prompt) {
      const action = typeof prompt === 'object' ? prompt.key : 'interact';
      const text = typeof prompt === 'object' ? prompt.text : prompt;
      if (this.prompt.dataset.t !== action + text) {
        this.prompt.dataset.t = action + text;
        this.prompt.dataset.action = action;
        this.prompt.innerHTML = '';
        this.prompt.append(h('span', { class: 'keycap small' }, keyLabel(settings.get('keys')[action]?.[0] || 'KeyE')), ' ', text);
      }
      this.prompt.classList.remove('hidden');
    } else {
      this.prompt.classList.add('hidden');
      this.prompt.dataset.t = '';
    }
    const tag = this.online ? 'Mundo en línea' : cloud.signedIn ? (cloud.status === 'synced' ? 'En la nube' : STATUS_LABEL[cloud.status]) : 'Invitado · guardado local';
    if (this.tagEl.textContent !== tag) this.tagEl.textContent = tag;
    this.tagEl.dataset.s = this.online ? 'synced' : cloud.signedIn ? cloud.status : 'guest';
    this.drawMinimap(player, markers);
  }

  /** Coloca el panel de necesidades (Fase 5) en el HUD. */
  attachNeeds(widget) {
    this.needs = widget;
    this.el.append(widget.el);
  }

  setJob(text, criminal) {
    this.jobEl.textContent = text || '';
    this.jobEl.classList.toggle('criminal', !!criminal);
  }

  setWanted(n) {
    this.wantedEl.classList.toggle('hidden', n <= 0);
    this.wantedEl.classList.toggle('flash', n > 0);
    [...this.wantedEl.children].forEach((c, i) => c.classList.toggle('on', i < n));
  }

  /** Barra de progreso de una acción (null la oculta). */
  setProgress(frac, text) {
    if (frac === null || frac === undefined) {
      this.progressEl.classList.add('hidden');
      return;
    }
    this.progressEl.classList.remove('hidden');
    this.progressBar.style.width = Math.min(100, frac * 100) + '%';
    if (this.progressText.textContent !== text) this.progressText.textContent = text;
  }

  setMoney(v) {
    this.moneyEl.textContent = '§ ' + Math.round(v).toLocaleString('es');
  }

  drawMinimap(player, markers = []) {
    const ctx = this.mini.getContext('2d');
    const k = 3;
    const p = gridToMap(player.x, player.y, k, this.map.size);
    const W = this.mini.width;
    const H = this.mini.height;
    ctx.fillStyle = '#2d3b2a';
    ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.mapImg, Math.round(W / 2 - p.x), Math.round(H / 2 - p.y));
    // ladrones en huida y agentes
    for (const m of markers) {
      const q = gridToMap(m.x, m.y, k, this.map.size);
      const x = W / 2 + q.x - p.x;
      const y = H / 2 + q.y - p.y;
      if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue;
      ctx.fillStyle = '#10152a';
      ctx.beginPath();
      ctx.arc(x, y, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // jugador
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff7a59';
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
  }

  openBigMap(player, onTravel, { title = 'Mapa de Villa Aurora', hint = 'Haz clic en el mapa para caminar hasta ese lugar.' } = {}) {
    const m = modal(title, { wide: true, xwide: true });
    const k = 3;
    const img = renderMapImage(this.map, k);
    const c = h('canvas', { width: img.width, height: img.height, class: 'bigmap' });
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    ctx.font = '600 19px Inter, sans-serif';
    ctx.textAlign = 'center';
    for (const d of this.map.districts) {
      const p = gridToMap(d.x + d.w / 2, d.y + d.h / 2, k, this.map.size);
      ctx.fillStyle = 'rgba(12,16,32,0.72)';
      const w = ctx.measureText(d.name).width + 14;
      ctx.fillRect(p.x - w / 2, p.y - 15, w, 26);
      ctx.fillStyle = '#f5efe2';
      ctx.fillText(d.name, p.x, p.y + 5);
    }
    const pp = gridToMap(player.x, player.y, k, this.map.size);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff7a59';
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    c.addEventListener('click', (e) => {
      const r = c.getBoundingClientRect();
      const mx = ((e.clientX - r.left) / r.width) * c.width - this.map.size * k;
      const my = ((e.clientY - r.top) / r.height) * c.height;
      // inversa de gridToMap
      const gx = (mx / k + (2 * my) / k) / 2;
      const gy = ((2 * my) / k - mx / k) / 2;
      m.close();
      onTravel?.(gx, gy);
    });
    m.body.append(h('div', { class: 'bigmap-wrap' }, c), h('p', { class: 'muted center' }, hint));
    return m;
  }

  destroy() {
    this.unsubMusic?.();
    this.el.remove();
  }
}
