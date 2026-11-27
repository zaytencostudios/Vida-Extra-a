import Phaser from 'phaser';
import { gridToScreen, screenToGrid, dirFromVector, HALF_W, HALF_H, NPC_COUNT, MAP_VERSION } from '@vida/shared';
import { WorldRenderer, DEPTH } from '../world/WorldRenderer.js';
import { Traffic } from '../systems/Traffic.js';
import { Pedestrians } from '../systems/Pedestrians.js';
import { Police } from '../systems/Police.js';
import { Careers } from '../systems/Careers.js';
import { openJobs } from '../ui/CareerUI.js';
import { Life } from '../systems/Life.js';
import { Economy } from '../systems/Economy.js';
import { Family } from '../systems/Family.js';
import { Relations } from '../systems/Relations.js';
import { ChoiceMenu, NeedsWidget, openInventory, openShop } from '../ui/LifeUI.js';
import { openPhone, openRelations, openBusStops } from '../ui/PhoneUI.js';
import { openCharacterEditor } from '../ui/CharacterEditor.js';
import { TouchControls } from '../ui/TouchControls.js';
import { isTouch, TOUCH_NPC_COUNT } from '../systems/Touch.js';
import { music } from '../systems/Music.js';
import { Multiplayer } from '../systems/Multiplayer.js';
import { net } from '../systems/Net.js';
import { CLOTHING } from '../art/wardrobe.js';
import { ownsClothing, grantClothing } from '../systems/SaveSystem.js';
import { hasInterior } from '@vida/shared';
import { ACTIVITIES, FURNITURE_ACTIVITIES, PLACE_ACTIVITIES, PROP_ACTIVITIES, SHOPS, ITEMS, INTERACTIONS, MILESTONES, INVITES, STATUSES, FURNITURE_BY_ID, footprint, milestoneBlocked } from '@vida/shared';
import { CameraController } from '../systems/CameraController.js';
import { Clock } from '../systems/Clock.js';
import { lightingAt, rgbToInt } from '../systems/Lighting.js';
import { Weather } from '../systems/Weather.js';
import { Player } from '../entities/Player.js';
import { input } from '../systems/Input.js';
import { settings } from '../systems/Settings.js';
import { getWorld, updateWorld, loadCharacter } from '../systems/SaveSystem.js';
import { cloud } from '../systems/Cloud.js';
import { artService } from '../art/ArtService.js';
import { appearanceKey, PLAYER_ANIMS } from '../art/characterArt.js';
import { MainMenu } from '../ui/MainMenu.js';
import { Hud } from '../ui/Hud.js';
import { loading } from '../ui/Loading.js';
import { toast } from '../ui/Toast.js';
import { openPause } from '../ui/PauseMenu.js';
import { MENU_ROUTE } from './menuRoute.js';
import { Properties } from '../world/Properties.js';
import { BuildMode } from '../ui/BuildMode.js';
import { openProperties, openLotForSale } from '../ui/PropertiesPanel.js';
import { openSettings } from '../ui/SettingsPanel.js';
import { DialogPanel } from '../ui/DialogPanel.js';
import { Bubbles } from '../systems/Bubbles.js';
import { greetLine, chatLine, jokeReaction, recommendPlace, PLAYER_JOKES, PERSONALITIES, AMBIENT_LINES, levelFor, levelName } from '../systems/NpcSocial.js';

const PHASE_OF = { chat: 2 };
const PHASE_TEXT = {
  chat: 'El chat del mundo llegará con el multijugador.',
};
/** Muebles y aparatos que dejan de funcionar si te cortan la luz. */
const NEEDS_POWER = new Set(['tv', 'computer', 'cook', 'fridge_snack']);


/**
 * Escena del mundo. En modo "menu" muestra la ciudad viva de fondo con una
 * cámara cinematográfica; en modo "play" el jugador explora la ciudad.
 */
export class WorldScene extends Phaser.Scene {
  constructor() {
    super('world');
  }

  init(data) {
    this.mode = data.mode || 'menu';
    this.worldId = data.worldId || null;
    /** Mundo en línea: respuesta del servidor al entrar (null = partida local). */
    this.online = data.online || null;
  }

  create() {
    this.map = this.registry.get('map');
    this.cameras.main.setBackgroundColor('#3f5d36');
    this.world = new WorldRenderer(this, this.map);
    this.traffic = new Traffic(this, this.world, 77, this.registry.get('trafficCars'));
    this.peds = new Pedestrians(this, this.world, this.registry.get('npcKeys'), isTouch() ? TOUCH_NPC_COUNT : NPC_COUNT, 5, this.registry.get('npcAppearances') || []);
    this.bubbles = new Bubbles(this);
    this.police = new Police(this, this.world, this.peds, { policeKeys: this.registry.get('policeKeys'), thiefKeys: this.registry.get('thiefKeys') });
    this.dialog = new DialogPanel();
    this.peds.onAmbient = (npc) => {
      const v = this.cameras.main.worldView;
      const p = gridToScreen(npc.x, npc.y);
      if (v.contains(p.x, p.y)) this.bubbles.say(npc, AMBIENT_LINES[Math.floor(Math.random() * AMBIENT_LINES.length)], 2200);
    };
    this.world.benches = this.map.objects.filter((o) => o.type === 'bench');
    this.world.benchOccupied = (b, who) => {
      const all = [...this.peds.npcs, this.player].filter(Boolean);
      return all.some((c) => c !== who && c.seated === b);
    };
    this.camCtl = new CameraController(this);
    this.unsubs = [];
    this.elapsed = 0;

    if (this.mode === 'menu') this.setupMenu();
    else this.setupPlay();

    this.world.update(0, true);
    this.events.once('shutdown', () => this.cleanup());
    loading.hide();
  }

  // ───────────── Menú ─────────────

  setupMenu() {
    this.clock = new Clock(1, 18 * 60 + 35);
    this.clock.speedOverride = 0.9; // anochecer lento detrás del menú
    this.weather = new Weather(this, 'despejado');
    this.weather.locked = true;
    this.camCtl.locked = true;
    this.camCtl.zoomTarget = 1;
    this.cameras.main.setZoom(1);
    this.routeT = 0;
    const p = gridToScreen(...MENU_ROUTE[0]);
    this.camCtl.cx = p.x;
    this.camCtl.cy = p.y;
    this.menu = new MainMenu({
      onPlay: (id) => this.startWorld(id),
      onOnline: (opts) => this.startOnline(opts),
      onCharacterChanged: (ap) => this.regeneratePlayer(ap).then(() => toast('Personaje guardado', 'ok')),
    });
    this.menu.show();
    this.unsubs.push(input.on('music', () => music.toggleMute()));
  }

  async regeneratePlayer(ap) {
    const key = `chr:pl:${appearanceKey(ap)}`;
    await artService.ensure(key, 'character', { appearance: ap, anims: PLAYER_ANIMS });
    artService.createCharacterAnims(this.anims, key);
    this.registry.set('playerKey', key);
    this.registry.set('playerAppearance', ap);
    return key;
  }

  async startWorld(id) {
    const ap = loadCharacter();
    const key = `chr:pl:${appearanceKey(ap)}`;
    if (key !== this.registry.get('playerKey') || !artService.has(key)) {
      loading.show('Preparando a tu personaje…');
      await this.regeneratePlayer(ap);
    }
    this.cameras.main.fadeOut(350, 10, 14, 30);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.restart({ mode: 'play', worldId: id }));
  }

  updateMenuCamera(dt) {
    this.routeT += dt * 0.035;
    const n = MENU_ROUTE.length;
    const i = Math.floor(this.routeT) % n;
    const t = this.routeT - Math.floor(this.routeT);
    const s = t * t * (3 - 2 * t);
    const a = MENU_ROUTE[i];
    const b = MENU_ROUTE[(i + 1) % n];
    const p = gridToScreen(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s);
    // desplazar a la derecha para dejar sitio al panel del menú
    this.camCtl.cx = p.x - 220;
    this.camCtl.cy = p.y;
  }

  // ───────────── Juego ─────────────

  setupPlay() {
    const save = this.online ? this.onlineSave() : getWorld(this.worldId);
    if (!save) {
      this.scene.restart({ mode: 'menu' });
      return;
    }
    this.save = save;
    this.clock = new Clock(save.time?.day || 1, save.time?.minutes ?? 8 * 60);
    this.weather = new Weather(this, save.weather || 'despejado');
    // Posiciones de un trazado anterior de la ciudad no son válidas: volver al inicio
    const validPos = save.player && save.mapVersion === MAP_VERSION && !this.map.isBlocked(Math.floor(save.player.x), Math.floor(save.player.y));
    const sp = validPos ? save.player : this.map.spawn;
    const ap = this.registry.get('playerAppearance') || loadCharacter();
    this.player = new Player(this, this.world, this.registry.get('playerKey'), sp.x, sp.y, ap, this.traffic);
    if (validPos && save.player?.dir !== undefined) this.player.face(save.player.dir);
    this.camCtl.setTarget(this.player);
    this.playSeconds = save.playSeconds || 0;

    // ── Fase 4: dinero, propiedades y modo construcción
    this.money = save.money ?? save.settings?.money ?? 20000;
    this.properties = new Properties(this, this.world, this.map, save.properties || {});
    this.properties.tilesChanged = (tiles) => this.onTilesChanged(tiles);
    this.player.wallHit = this.properties.hitsWalls;
    this.player.pathfinder.edgeFn = this.properties.edgeBlocked;
    this.peds.pf.edgeFn = this.properties.edgeBlocked;
    this.player.pathfinder.refreshCosts();
    this.peds.pf.refreshCosts();
    this.baseBenches = this.world.benches;
    this.refreshSeats();
    this.unsubs.push(this.properties.onChange(() => this.refreshSeats()));
    this.build = new BuildMode(this);

    this.marker = this.add.graphics().setDepth(DEPTH.MARKER);
    this.markerT = 0;
    this.npcRel = { ...(save.npcRel || {}) };
    this.npcDaily = {};
    // ratón: al pulsar; táctil: al soltar el dedo si no fue un gesto de cámara (arrastrar o pellizcar)
    this.input.on('pointerdown', (p) => {
      if (!p.wasTouch) this.onTap(p);
    });
    this.input.on('pointerup', (p) => {
      if (p.wasTouch && !this.camCtl.wasGesture()) this.onTap(p);
    });
    this.onTap = (p) => {
      if ((!p.wasTouch && !p.leftButtonDown()) || this.paused || this.dialog.isOpen || this.build?.active || this.isBusy() || this.choices?.isOpen) return;
      // ¿toque sobre otro jugador?
      const rp = this.mp?.remoteAt(p.worldX, p.worldY);
      if (rp) {
        if (Math.hypot(rp.x - this.player.x, rp.y - this.player.y) < 2.2) this.mp.openSocial(rp);
        else this.player.goTo(rp.x, rp.y, () => Math.hypot(rp.x - this.player.x, rp.y - this.player.y) < 2.6 && this.mp.openSocial(rp));
        return;
      }
      // ¿clic sobre un vecino?
      const npc = this.npcAt(p.worldX, p.worldY);
      if (npc) {
        if (Math.hypot(npc.x - this.player.x, npc.y - this.player.y) < 1.8) this.talkTo(npc);
        else
          this.player.goTo(npc.x, npc.y, () => {
            if (Math.hypot(npc.x - this.player.x, npc.y - this.player.y) < 2.2) this.talkTo(npc);
          });
        return;
      }
      const g = screenToGrid(p.worldX, p.worldY);
      if (!this.inside && this.tapFurniture(g.x, g.y)) return;
      const target = this.player.goTo(g.x, g.y);
      if (target) {
        this.markerPos = target;
        this.markerT = 1;
        this.camCtl.recenter();
      } else toast('No se puede llegar ahí', 'warn', 1400);
    };

    this.hud = new Hud(this, {
      map: this.map,
      playerName: `${ap.firstName || ''} ${ap.lastName || ''}`.trim(),
      onAction: (a) => this.handleAction(a),
      online: !!this.online,
    });
    this.hud.setPortrait(this.textures, this.registry.get('playerKey'));
    this.hud.setMoney(this.money);

    // ── Trabajos, ladrones y policía
    this.careers = new Careers(this, save);
    this.police.onPlayerCaught = (stars) => this.careers.arrested(stars);
    this.police.onWantedChange = (n, prev) => {
      this.hud.setWanted(n);
      // te buscan: a la calle (salvo mientras dura un asalto dentro)
      if (n > 0 && this.inside && !this.careers.robbery) {
        this.exitInterior();
        toast('¡Sal corriendo, viene la policía!', 'warn', 2600);
      }
      if (this.careers.jailed) return;
      if (n === 0 && prev > 0) toast('La policía ya no te busca', 'ok', 2800);
      else if (n < prev) toast(`Despistaste a algunos agentes (${'★'.repeat(n)})`, 'info', 2400);
    };
    this.police.onTheft = (ev) => {
      if (Math.hypot(ev.thief.x - this.player.x, ev.thief.y - this.player.y) > 24) return;
      const who = ev.victim?.profile ? `¡Le robaron a ${ev.victim.profile.first}!` : '¡Un sospechoso sale corriendo!';
      toast(`${who} Alcanza al ladrón y pulsa E para detenerlo`, 'warn', 3800);
    };
    this.police.onThiefResolved = (ev, how) => {
      if (ev.by?.isPlayer || Math.hypot(ev.thief.x - this.player.x, ev.thief.y - this.player.y) > 24) return;
      toast(how === 'caught' ? 'La policía atrapó al ladrón' : 'El ladrón logró escapar', 'info', 2400);
    };
    this.careers.resume();

    // ── Fases 5, 6 y 7: necesidades, economía y relaciones
    this.life = new Life(this, save);
    this.economy = new Economy(this, save);
    this.relations = new Relations(this, save);
    this.family = new Family(this);
    this.choices = new ChoiceMenu();
    this.needsWidget = new NeedsWidget(() => openInventory(this.life, { onUse: (id) => this.life.use(id), onDrop: (id) => this.life.drop(id) }));
    this.hud.attachNeeds(this.needsWidget);
    if (isTouch()) {
      this.touch = new TouchControls((a) => this.handleAction(a));
      const portrait = () => window.innerHeight > window.innerWidth;
      if (portrait()) setTimeout(() => toast('Consejo: gira el teléfono en horizontal para ver más ciudad', 'info', 4500), 1500);
    }
    this.doors = this.map.objects.filter((o) => o.cat === 'building' && o.door && o.type !== 'house' && o.type !== 'apartment');
    this.useProps = this.map.objects.filter((o) => o.cat === 'prop' && (PROP_ACTIVITIES[o.type] || SHOPS[o.type]));
    this.economy.update();
    if (this.online) {
      this.mp = new Multiplayer(this, this.online);
      this.mp.start();
    }
    for (const a of ['interact', 'inventory', 'jobs', 'phone', 'relations', 'music', 'build', 'map', 'chat', 'pause', 'recenter', 'zoomIn', 'zoomOut', 'emoteWave', 'emoteDance', 'emoteTalk'])
      this.unsubs.push(input.on(a, () => this.handleAction(a)));
    this.unsubs.push(settings.onChange((k) => k === 'shadows' && this.world.setLighting(this.world.tint, this.world.glow, this.world.shadowAlpha)));
    this.autosave = this.time.addEvent({ delay: 30000, loop: true, callback: () => this.saveGame() });
    this.onUnload = () => this.saveGame();
    window.addEventListener('beforeunload', this.onUnload);
    this.cameras.main.fadeIn(500, 10, 14, 30);
    if (!save.player) toast(`¡Bienvenido a Villa Aurora, ${ap.firstName || 'vecino'}!`, 'ok', 3500);
  }

  /** Partida a partir de los datos del servidor (mundo en línea). */
  onlineSave() {
    const o = this.online;
    const me = o.me || {};
    return {
      id: o.world.id,
      name: o.world.name,
      player: me.player || null,
      mapVersion: me.player ? MAP_VERSION : undefined,
      time: { day: o.shared.day, minutes: o.shared.minutes },
      weather: o.shared.weather,
      playSeconds: me.playSeconds || 0,
      npcRel: me.npcRel || {},
      money: me.money ?? 20000,
      properties: o.shared.properties || {},
      career: me.career,
      crime: me.crime,
      needs: me.needs,
      inventory: me.inventory,
      economy: me.economy,
      rels: me.rels,
    };
  }

  /**
   * Conecta con el servidor y entra (o crea y entra) en un mundo en línea.
   * opts: { code, password } | { id } | { create: { name, password, maxPlayers, build } }
   */
  async startOnline(opts) {
    const ap = loadCharacter();
    const key = `chr:pl:${appearanceKey(ap)}`;
    try {
      loading.show('Conectando con el servidor…');
      if (key !== this.registry.get('playerKey') || !artService.has(key)) await this.regeneratePlayer(ap);
      await net.connect({ onWait: (msg) => loading.show(msg) });
      let target = opts;
      if (opts.create) {
        loading.show('Creando el mundo…');
        const r = await net.call('world:create', opts.create);
        if (!r.ok) throw new Error(r.error);
        target = { id: r.id };
      }
      loading.show('Entrando al mundo…');
      const j = await net.call('world:join', { ...target, name: `${ap.firstName || ''} ${ap.lastName || ''}`.trim(), appearance: ap, spawn: this.map.spawn });
      if (!j.ok) throw new Error(j.error);
      loading.hide();
      this.cameras.main.fadeOut(350, 10, 14, 30);
      this.cameras.main.once('camerafadeoutcomplete', () => this.scene.restart({ mode: 'play', online: j }));
      return true;
    } catch (e) {
      loading.hide();
      toast(e.message || 'No se pudo conectar', 'warn', 4500);
      return false;
    }
  }

  /** Vecino bajo el cursor (prueba contra el rectángulo del sprite). */
  npcAt(wx, wy) {
    let best = null;
    let bd = Infinity;
    for (const n of this.peds.npcs) {
      if (!n.visible || !n.profile || n.ai.state === 'inside' || (n.ai.state === 'ext' && !this.isFriendly(n))) continue;
      const b = n.sprite.getBounds();
      // el sprite tiene márgenes transparentes: usar la zona central del personaje
      if (wx < b.centerX - 9 || wx > b.centerX + 9 || wy < b.bottom - 24 || wy > b.bottom) continue;
      const d = Math.abs(b.bottom - wy);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  /** Abre una conversación con un vecino. */
  talkTo(npc) {
    const p = npc.profile;
    if (!p || this.dialog.isOpen) return;
    this.player.stop();
    this.player.setEmoteOff();
    // la pareja en casa o quien te acompaña siguen bajo control de Relations
    const controlled = this.isFriendly(npc);
    if (controlled) {
      npc.stop();
      npc.face(dirFromVector(this.player.x - npc.x, this.player.y - npc.y));
    } else this.peds.engage(npc, this.player);
    this.relations.markSeen(npc);
    if (!this.player.seated) this.player.face(dirFromVector(npc.x - this.player.x, npc.y - this.player.y));
    input.enabled = false;
    this.talkingTo = npc;
    const ctx = () => ({ hour: this.clock.hour, weather: this.weather.type, playerName: this.player.appearance.firstName });
    let points = this.npcRel[p.id] || 0;
    let daily = this.npcDaily[p.id];
    if (!daily || daily.day !== this.clock.day) daily = this.npcDaily[p.id] = { day: this.clock.day, chats: 0, joke: false, greet: false };
    const frame = this.textures.getFrame(npc.sheetKey, 'idle_1_0');
    const add = (delta) => {
      points = this.npcRel[p.id] || 0;
      const before = levelFor(points);
      points = Math.max(0, Math.min(60, points + delta));
      this.npcRel[p.id] = points;
      this.dialog.setPoints(points);
      const after = levelFor(points);
      if (after > before) toast(`${p.first} ahora es tu ${levelName(points, p.gender).toLowerCase()}`, 'ok', 3200);
    };
    const playerTalk = () => {
      if (!this.player.seated) this.player.setEmote('talk');
      this.time.delayedCall(1400, () => this.player.setEmoteOff());
    };
    const menu = () => {
      this.dialog.setOptions([
        {
          label: 'Charlar',
          disabled: daily.chats >= 3,
          hint: daily.chats >= 3 ? 'Ya habéis charlado bastante hoy' : '',
          onClick: () => {
            daily.chats++;
            playerTalk();
            this.dialog.say(chatLine(p, ctx()));
            add(PERSONALITIES[p.personality].chat);
            this.life.needs.social = Math.min(100, this.life.needs.social + 8);
            menu();
          },
        },
        {
          label: 'Preguntar por un lugar',
          onClick: () => {
            const rec = recommendPlace(p, this.map);
            this.dialog.say(rec.text);
            this.dialog.setOptions([
              {
                label: `Llévame a ${rec.name}`,
                primary: true,
                onClick: () => {
                  this.dialog.close();
                  this.player.goTo(rec.door.x, rec.door.y);
                  this.markerPos = { x: rec.door.x, y: rec.door.y };
                  this.markerT = 1;
                },
              },
              { label: 'Gracias, otra cosa…', onClick: menu },
            ]);
          },
        },
        {
          label: 'Contar un chiste',
          disabled: daily.joke,
          hint: daily.joke ? 'Ya le contaste un chiste hoy' : '',
          onClick: () => {
            daily.joke = true;
            playerTalk();
            const joke = PLAYER_JOKES[Math.floor(Math.random() * PLAYER_JOKES.length)];
            this.dialog.say(`Tú: «${joke}»`);
            this.dialog.setOptions([]);
            this.time.delayedCall(1700, () => {
              const r = jokeReaction(p);
              this.dialog.say(r.text);
              this.bubbles.say(npc, r.delta > 0 ? '¡Jajaja!' : '…', 1800);
              add(r.delta);
              menu();
            });
          },
        },
        ...this.relationOptions(npc, menu),
        ...this.crimeOptions(npc, daily, add, menu),
        {
          label: 'Despedirse',
          onClick: () => this.dialog.close(),
        },
      ]);
    };
    this.dialog.open({
      profile: p,
      points,
      portrait: frame ? { image: frame.source.image, x: frame.cutX, y: frame.cutY } : null,
      onClose: () => {
        if (!controlled) this.peds.release(npc);
        input.enabled = true;
        this.talkingTo = null;
        this.player.setEmoteOff();
        this.bubbles.say(npc, levelFor(points) >= 2 ? '¡Nos vemos!' : '¡Adiós!', 1600);
      },
    });
    this.dialog.say(greetLine(p, ctx(), points));
    if (!daily.greet) {
      daily.greet = true;
      add(1);
    }
    menu();
  }

  /** Opciones de diálogo según tu trabajo: carteras (ladrón) o pedir identificación (policía). */
  crimeOptions(npc, daily, add, menu) {
    const job = this.careers?.career.job;
    const p = npc.profile;
    if (job === 'ladron' && !p.thief)
      return [
        {
          label: 'Robarle la cartera',
          disabled: daily.pick,
          hint: daily.pick ? 'Ya lo intentaste hoy' : 'Ilegal',
          onClick: () => {
            daily.pick = true;
            const r = this.careers.pickpocket();
            if (r.ok) {
              this.dialog.say(`(Le quitas la cartera sin que se dé cuenta: § ${r.loot}${r.seen ? '… pero un policía te ha visto' : ''})`);
              menu();
            } else {
              this.dialog.say('¡Eh! ¿Qué haces con mi cartera? ¡Al ladrón!');
              add(-12);
              this.dialog.setOptions([]);
              this.time.delayedCall(1300, () => this.dialog.close());
            }
          },
        },
      ];
    if (this.careers?.job?.police)
      return [
        {
          label: 'Pedir identificación',
          disabled: daily.id,
          hint: daily.id ? 'Ya le pediste la identificación hoy' : '',
          onClick: () => {
            daily.id = true;
            if (p.thief) {
              this.dialog.say('Eh… ¡tengo mucha prisa, agente!');
              this.dialog.setOptions([]);
              this.time.delayedCall(900, () => {
                this.dialog.close();
                this.police.exposeThief(npc);
                toast('¡Es un ladrón buscado! Atrápalo y pulsa E', 'warn', 3500);
              });
            } else {
              this.dialog.say('Claro, agente. Aquí tiene. Todo en orden, ¿verdad?');
              add(1);
              menu();
            }
          },
        },
      ];
    return [];
  }

  /** ¿El jugador está ocupado (trabajando, en la cárcel, en una actividad o viajando)? */
  isBusy() {
    const c = this.careers;
    // preso dentro de la cárcel: puedes caminar e interactuar dentro
    const inJail = c?.jailed && this.inside?.type === 'jail';
    return !!((c?.busy && !inJail) || this.life?.busy || this.economy?.traveling);
  }

  /** Vecinos bajo control de Relations con los que se puede hablar (acompañante, pareja en casa). */
  isFriendly(n) {
    return !!this.relations && (this.relations.companion?.npc === n || this.relations.spouse === n);
  }

  walkTo(x, y) {
    const t = this.player.goTo(x, y);
    if (t) {
      this.markerPos = t;
      this.markerT = 1;
      this.camCtl.recenter();
    } else toast('No se puede llegar ahí caminando', 'warn');
    return t;
  }

  /** Opciones de relación en el diálogo: interactuar, invitar, regalar y pasos de pareja. */
  relationOptions(npc, menu) {
    const R = this.relations;
    const say = (t) => this.dialog.say(t);
    const back = { label: 'Volver', onClick: menu };
    const id = npc.profile.id;
    const rel = R.rel(id);
    const isComp = R.companion?.npc === npc;
    const opts = [
      {
        label: 'Interactuar…',
        onClick: () => {
          const list = Object.entries(INTERACTIONS).map(([k, A]) => ({
            label: A.label + (A.kind === 'romance' ? ' ❤' : ''),
            onClick: () => {
              const r = R.interact(npc, k);
              say(r.line);
              this.bubbles.say(npc, r.ok ? (A.kind === 'romance' ? '❤' : '¡Sí!') : '…', 1500);
              menu();
            },
          }));
          for (const [k, M] of Object.entries(MILESTONES)) {
            if (k === 'break_up' && !STATUSES[rel.s]?.partner) continue;
            if (k !== 'break_up' && M.from !== rel.s) continue;
            const why = milestoneBlocked(k, R.ctx(npc));
            list.push({
              label: M.label + (M.cost ? ` (§ ${M.cost.toLocaleString('es')})` : ''),
              disabled: !!why,
              hint: why || '',
              onClick: () => {
                const r = R.milestone(npc, k);
                say(r.line);
                menu();
              },
            });
          }
          if (rel.s === 'casados') {
            const why = this.family.canHaveBabyWith(npc);
            list.push({
              label: 'Tener un bebé 👶',
              disabled: !!why,
              hint: why || '',
              onClick: () => {
                this.family.babyWithNpc(npc);
                say(why ? '…' : '¡Vamos a ser papás! ❤');
                menu();
              },
            });
          }
          list.push(back);
          this.dialog.setOptions(list);
        },
      },
      {
        label: isComp ? 'Terminar la quedada' : 'Invitar a…',
        onClick: () => {
          if (isComp) {
            R.endCompanion('¡Hasta pronto!');
            say('¡Gracias por el rato! Nos vemos.');
            return menu();
          }
          this.dialog.setOptions([
            ...Object.entries(INVITES).map(([k, I]) => ({
              label: I.label + (I.cost ? ` (§ ${I.cost})` : ''),
              onClick: () => {
                const r = R.invite(npc, k);
                say(r.line);
                if (r.ok) {
                  this.dialog.setOptions([]);
                  this.time.delayedCall(1300, () => this.dialog.close());
                  toast(I.venue ? `${npc.profile.first} te acompaña. Id juntos a la puerta del lugar y pulsa E.` : `${npc.profile.first} pasea contigo un rato.`, 'ok', 4200);
                } else menu();
              },
            })),
            back,
          ]);
        },
      },
      {
        label: 'Regalar…',
        onClick: () => {
          const gifts = this.life.inventory.filter((sl) => ITEMS[sl.id].gift);
          this.dialog.setOptions([
            ...gifts.map((sl) => ({
              label: `${ITEMS[sl.id].name} (×${sl.qty})`,
              onClick: () => {
                say(R.gift(npc, sl.id) || '…');
                menu();
              },
            })),
            ...[100, 500].map((amt) => ({
              label: `Darle § ${amt}`,
              onClick: () => {
                const t = R.giveMoney(npc, amt);
                if (t) say(t);
                menu();
              },
            })),
            ...(gifts.length ? [] : [{ label: 'No tienes regalos (flores, bombones… en tiendas)', disabled: true, onClick: () => {} }]),
            back,
          ]);
        },
      },
    ];
    return opts;
  }

  /** Menú para invitar a un vecino (desde el teléfono: «Quedar»). */
  openInviteMenu(npc, remote = false) {
    this.choices.open(`Quedar con ${npc.profile.first}`, [
      ...Object.entries(INVITES).map(([k, I]) => ({
        label: I.label,
        right: I.cost ? `§ ${I.cost}` : '',
        run: () => {
          const r = this.relations.invite(npc, k, { remote });
          toast(`${npc.profile.first}: «${r.line}»`, r.ok ? 'ok' : 'info', 3800);
        },
      })),
    ]);
  }

  /** Edificio con puerta a menos de r baldosas. */
  doorNear(x, y, r = 2.2) {
    let best = null;
    let bd = r;
    for (const b of this.doors) {
      const d = Math.hypot(b.door.x + 0.5 - x, b.door.y + 0.5 - y);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }

  /** Todo lo que se puede hacer en la puerta de un edificio. */
  doorOptions(b) {
    const opts = [];
    const job = this.careers.doorOption(b);
    if (job) opts.push(job);
    const venue = this.relations.venueAction(b);
    if (venue) opts.push(venue);
    if (b.type === 'clothing') opts.push({ label: 'Comprar ropa', run: () => this.openClothingShop(b.name) });
    else if (SHOPS[b.type]) opts.push({ label: `Comprar en ${SHOPS[b.type].title.toLowerCase()}`, run: () => this.openShopFor(b.type, b.name) });
    for (const id of PLACE_ACTIVITIES[b.type] || []) {
      const A = ACTIVITIES[id];
      opts.push({ label: A.label, right: A.cost ? `§ ${A.cost}` : 'Gratis', run: () => this.life.start(id, { sub: b.name }) });
    }
    if (b.type === 'bank') opts.push({ label: 'Ventanilla: depositar o retirar', run: () => openPhone(this, 'banco') });
    const biz = this.economy.bizList.find((x) => x.id === String(b.id));
    if (biz) {
      const st = this.economy.econ.businesses[biz.id];
      opts.push({ label: st ? `Tu negocio (nivel ${st.level})` : 'Comprar este negocio', right: st ? '' : `§ ${biz.price.toLocaleString('es')}`, run: () => openPhone(this, 'negocios') });
    }
    return opts;
  }

  /** Mueble de tu casa con actividades a menos de 1,6 baldosas (el más cercano). */
  furnitureNear(x, y) {
    return this.furnitureAllNear(x, y)[0] || null;
  }

  /** Todos los muebles de tu casa que puedes usar desde aquí, del más cercano al más lejano. */
  furnitureAllNear(x, y) {
    const lot = this.properties.ownedLotAt(x, y);
    if (!lot) return [];
    const p = this.properties.props[lot.id];
    const px = Math.floor(x);
    const py = Math.floor(y);
    // sin paredes de por medio entre tu baldosa y la del mueble
    const step = (ax, ay, bx, by) => !this.properties.edgeBlocked(ax, ay, bx, by);
    const reach = (tx, ty) => {
      const dx = Math.sign(tx - px);
      const dy = Math.sign(ty - py);
      if (Math.abs(tx - px) > 1 || Math.abs(ty - py) > 1) return false;
      if (!dx || !dy) return step(px, py, tx, ty);
      return (step(px, py, px + dx, py) && step(px + dx, py, tx, ty)) || (step(px, py, px, py + dy) && step(px, py + dy, tx, ty));
    };
    const out = [];
    for (const o of p?.objects || []) {
      if (!FURNITURE_ACTIVITIES[o.t]) continue;
      const item = FURNITURE_BY_ID[o.t];
      const { w, d } = footprint(item, o.r || 0);
      const cx = Math.max(o.x, Math.min(px, o.x + w - 1));
      const cy = Math.max(o.y, Math.min(py, o.y + d - 1));
      const dist = Math.hypot(Math.max(o.x - x, 0, x - (o.x + w)), Math.max(o.y - y, 0, y - (o.y + d)));
      if (dist < 1.6 && reach(cx, cy)) out.push({ o, item, dist });
    }
    return out.sort((a, b) => a.dist - b.dist);
  }

  /** Acción para los muebles cercanos: si hay varios, un menú con las opciones de todos. */
  furnitureAction(list) {
    if (list.length === 1) return this.asAction(list[0].item.name, this.furnitureOptions(list[0]));
    const seen = new Set();
    const opts = [];
    for (const f of list) {
      if (seen.has(f.item.id)) continue;
      seen.add(f.item.id);
      for (const o of this.furnitureOptions(f)) opts.push({ ...o, label: `${f.item.name}: ${o.label.charAt(0).toLowerCase()}${o.label.slice(1)}` });
    }
    return this.asAction(list.map((f) => f.item.name).filter((n, i, a) => a.indexOf(n) === i).join(' · '), opts);
  }

  /** Toque sobre un mueble de tu casa: ir hasta él y abrir sus opciones. */
  tapFurniture(gx, gy) {
    const lot = this.properties.ownedLotAt(gx, gy);
    if (!lot) return false;
    const tx = Math.floor(gx);
    const ty = Math.floor(gy);
    const o = this.properties.props[lot.id]?.objects.find((ob) => {
      if (!FURNITURE_ACTIVITIES[ob.t]) return false;
      const { w, d } = footprint(FURNITURE_BY_ID[ob.t], ob.r || 0);
      return tx >= ob.x && ty >= ob.y && tx < ob.x + w && ty < ob.y + d;
    });
    if (!o) return false;
    const pl = this.player;
    const open = () => {
      const near = this.furnitureAllNear(pl.x, pl.y);
      const f = near.find((n) => n.o === o);
      if (!f) return toast('No llegas: acércate por otro lado', 'info', 1800);
      const opts = this.furnitureOptions(f);
      if (opts.length === 1) opts[0].run();
      else this.choices.open(f.item.name, opts);
    };
    if (this.furnitureAllNear(pl.x, pl.y).some((n) => n.o === o)) {
      open();
      return true;
    }
    // la baldosa libre más cercana junto al mueble (sin pared de por medio)
    const { w, d } = footprint(FURNITURE_BY_ID[o.t], o.r || 0);
    const cands = [];
    for (let y = o.y - 1; y <= o.y + d; y++)
      for (let x = o.x - 1; x <= o.x + w; x++) {
        if (x >= o.x && y >= o.y && x < o.x + w && y < o.y + d) continue;
        if (this.map.isBlocked(x, y)) continue;
        // desde esa baldosa se tiene que poder usar (sin pared de por medio)
        if (!this.furnitureAllNear(x + 0.5, y + 0.5).some((n) => n.o === o)) continue;
        cands.push({ x, y, dd: Math.hypot(x + 0.5 - pl.x, y + 0.5 - pl.y) });
      }
    cands.sort((a, b) => a.dd - b.dd);
    for (const c of cands) {
      const t = pl.goTo(c.x, c.y, open);
      if (t) {
        this.markerPos = t;
        this.markerT = 1;
        return true;
      }
    }
    return false;
  }

  /** Mueble de una casa al que pertenece un asiento (o null si es un banco de la calle). */
  seatFurniture(bench) {
    if (!bench || bench.furniture === undefined) return null;
    const lot = this.properties.lotAt(bench.x, bench.y);
    return (lot && this.properties.props[lot.id]?.objects.find((o) => o.id === bench.furniture)) || null;
  }

  furnitureOptions({ item }) {
    const cut = this.economy.powerCut;
    const seat = item.seat && item.id !== 'toilet' ? [{ label: 'Sentarse', run: () => this.player.interact() }] : [];
    if (item.id === 'wardrobe') seat.push({ label: 'Cambiarse de ropa', run: () => this.openFitting() });
    return seat.concat(FURNITURE_ACTIVITIES[item.id].map((id) => {
      const A = ACTIVITIES[id];
      const off = cut && NEEDS_POWER.has(id);
      return { label: A.label, right: A.cost ? `§ ${A.cost}` : '', disabled: off, hint: off ? 'Te cortaron la luz: paga tus facturas desde el teléfono' : '', run: () => this.life.start(id, { sub: item.name }) };
    }));
  }

  propNear(x, y, r = 1.7) {
    let best = null;
    let bd = r;
    for (const o of this.useProps) {
      const cx = Math.max(o.x, Math.min(x, o.x + o.w));
      const cy = Math.max(o.y, Math.min(y, o.y + o.d));
      const d = Math.hypot(cx - x, cy - y);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  }

  propOptions(o) {
    const opts = [];
    if (SHOPS[o.type]) opts.push({ label: SHOPS[o.type].title, run: () => this.openShopFor(o.type, SHOPS[o.type].title) });
    for (const id of PROP_ACTIVITIES[o.type] || []) opts.push({ label: ACTIVITIES[id].label, run: () => this.life.start(id) });
    return opts;
  }

  /** Convierte una lista de opciones en la acción de la tecla E (directa o con menú). */
  asAction(title, opts) {
    if (!opts.length) return null;
    if (opts.length === 1 && !opts[0].disabled) return { text: opts[0].label, run: opts[0].run };
    return { text: `${title}…`, run: () => this.choices.open(title, opts) };
  }

  openShopFor(type, name) {
    const shop = SHOPS[type];
    if (!shop) return;
    openShop({
      title: name,
      items: shop.items,
      cash: () => this.money,
      onBuy: (id) => {
        const it = ITEMS[id];
        if (this.money < it.price) return toast('No te alcanza (paga en efectivo)', 'warn');
        if (!this.life.give(id)) return toast('Tu inventario está lleno', 'warn');
        this.setMoney(this.money - it.price);
        toast(`Compraste: ${it.name}`, 'ok', 1500);
      },
      onEat: shop.eat ? (id) => this.life.eatHere(id) : null,
    });
  }

  /** Tienda de ropa: compra prendas y pruébatelas en el probador (editor de personaje). */
  openClothingShop(name) {
    const items = CLOTHING.filter((c) => !c.starter);
    const m = openShop({ title: name, items: [], cash: () => this.money, onBuy: () => {} });
    const render = () => {
      m.body.innerHTML = '';
      m.body.append(
        Object.assign(document.createElement('div'), { className: 'shop-cash', textContent: `Tu dinero: § ${Math.round(this.money).toLocaleString('es')}` })
      );
      const list = document.createElement('div');
      list.className = 'shop-list';
      for (const c of items) {
        const owned = ownsClothing(c.id);
        const row = document.createElement('div');
        row.className = 'shop-row';
        row.innerHTML = `<div class="shop-info"><b>${c.name}</b><span class="muted small">${{ top: 'Parte de arriba', bottom: 'Parte de abajo', shoes: 'Calzado' }[c.slot]}</span></div><span class="shop-price">${owned ? 'Tuya' : '§ ' + c.price}</span>`;
        const btn = document.createElement('button');
        btn.className = 'btn small ' + (owned ? 'ghost' : 'primary');
        btn.textContent = owned ? 'Comprada' : 'Comprar';
        btn.disabled = owned || this.money < c.price;
        btn.onclick = () => {
          this.setMoney(this.money - c.price);
          grantClothing(c.id);
          toast(`Compraste: ${c.name}. Pruébatela en el probador.`, 'ok', 2600);
          render();
        };
        row.append(btn);
        list.append(row);
      }
      const fit = document.createElement('button');
      fit.className = 'btn primary block';
      fit.textContent = 'Ir al probador (cambiar de ropa)';
      fit.onclick = () => {
        m.close();
        this.openFitting();
      };
      m.body.append(list, fit);
    };
    render();
  }

  /** Probador / armario: cambiar de ropa y de look. */
  openFitting() {
    openCharacterEditor(async (ap) => {
      const key = await this.regeneratePlayer(ap);
      if (this.mp) net.emit('player:ap', ap);
      this.player.sheetKey = key;
      this.player.appearance = ap;
      this.player.play(this.player.anim, true);
      this.hud.setPortrait(this.textures, key);
      toast('¡Te ves genial!', 'ok');
    });
  }

  /** Acción de la tecla E según lo que haya cerca (también se muestra como aviso en pantalla). */
  contextAction() {
    const pl = this.player;
    if (this.isBusy() || this.careers.robbery || this.dialog.isOpen || this.build.active || this.choices.isOpen) return null;
    if (this.inside) return this.interior?.contextAction?.() || null;
    const ev = this.police.fleeingNear(pl.x, pl.y, 1.7);
    if (ev) return { text: `Detener al ladrón`, run: () => this.careers.catchThief(ev) };
    // acompañante o pareja en casa
    for (const n of [this.relations.companion?.npc, this.relations.spouse]) {
      if (n && n.visible && Math.hypot(n.x - pl.x, n.y - pl.y) < 1.7) return { text: `Hablar con ${n.profile.first}`, run: () => this.talkTo(n) };
    }
    if (!pl.seated) {
      const fur = this.furnitureAllNear(pl.x, pl.y);
      if (fur.length) return this.furnitureAction(fur);
    }
    if (pl.seated) {
      // sentado en un mueble con usos (inodoro, sofá…): sus acciones y levantarse
      const fo = this.seatFurniture(pl.seated);
      const item = fo && FURNITURE_ACTIVITIES[fo.t] ? FURNITURE_BY_ID[fo.t] : null;
      if (item) return this.asAction(item.name, [...this.furnitureOptions({ item }).filter((o) => o.label !== 'Sentarse'), { label: 'Levantarse', run: () => pl.interact() }]);
      return { text: 'Levantarse', run: () => pl.interact() };
    }
    // junto a una puerta mandan sus opciones; a los vecinos se les puede hablar con clic
    const b = this.doorNear(pl.x, pl.y);
    if (b) {
      // los edificios con interior se visitan por dentro (allí están el mostrador y los servicios)
      if (hasInterior(b.type)) return { text: `Entrar a ${b.name}`, run: () => this.enterInterior(b) };
      const a = this.asAction(b.name, this.doorOptions(b));
      if (a) return a;
    }
    const kid = this.family.nearest(pl.x, pl.y);
    if (kid) return { text: `Jugar con ${kid.child.first}`, run: () => this.family.play(kid) };
    const rp = this.mp?.remoteNear(pl.x, pl.y);
    if (rp) return { text: `Interactuar con ${rp.name}`, run: () => this.mp.openSocial(rp) };
    const npc = this.peds.nearest(pl.x, pl.y, 1.7);
    if (npc) return { text: `Hablar con ${npc.profile.first}`, run: () => this.talkTo(npc) };
    const stop = this.economy.nearestStop(pl.x, pl.y, 2.2);
    if (stop) return { text: `Parada de autobús · ${stop.name}`, run: () => openBusStops(this, stop) };
    const prop = this.propNear(pl.x, pl.y);
    if (prop) {
      const a = this.asAction(SHOPS[prop.type]?.title || ACTIVITIES[PROP_ACTIVITIES[prop.type][0]].label, this.propOptions(prop));
      if (a) return a;
    }
    const sale = this.saleLotNear(pl.x, pl.y);
    if (sale && !this.properties.taken(sale.id)) return { text: `Terreno en venta · ${'§ ' + sale.price.toLocaleString('es')}`, run: () => openLotForSale(this, sale) };
    const bench = pl.nearestBench();
    if (bench && !this.world.benchOccupied(bench, pl) && this.seatFurniture(bench)?.t === 'toilet') return { text: 'Usar el baño', run: () => this.life.start('toilet', { sub: 'Inodoro' }) };
    if (bench && !this.world.benchOccupied(bench, pl))
      return {
        text: 'Sentarse',
        run: () => {
          if (pl.interact() === 'sit') toast('Te sientas: descansas un poco', 'info', 1200);
        },
      };
    if (this.properties.ownedLotAt(pl.x, pl.y)) return { key: 'build', text: 'Construir en tu terreno' };
    return null;
  }

  setMoney(v) {
    this.money = Math.max(0, Math.round(v));
    this.hud?.setMoney(this.money);
  }

  /** Recalcula los costes de ruta de las baldosas que cambiaron (muebles, alberca). */
  onTilesChanged(tiles) {
    for (const [x, y] of tiles) {
      this.player?.pathfinder.setCost(x, y, this.player.pathfinder.costFn(x, y));
      this.peds?.pf.setCost(x, y, this.map.walkCost(x, y));
    }
  }

  refreshSeats() {
    this.world.benches = [...this.baseBenches, ...this.properties.seats()];
  }

  saleLotNear(x, y) {
    for (const o of this.map.objects) {
      if (o.type !== 'sale_sign' || o.removed) continue;
      if (Math.hypot(o.x + 0.5 - x, o.y + 0.5 - y) < 2.2) return this.map.lots.find((l) => l.id === o.lot);
    }
    return null;
  }

  handleAction(a) {
    if (this.mode !== 'play') return;
    if (a === 'music') {
      const on = music.toggleMute();
      toast(on ? 'Música activada' : 'Música silenciada', 'info', 1400);
      return;
    }
    if (this.dialog?.isOpen) return;
    if (this.paused && a !== 'pause') return;
    if (this.isBusy() && !['pause', 'zoomIn', 'zoomOut', 'recenter'].includes(a)) return;
    if (this.careers.jailed && ['map', 'build', 'phone'].includes(a)) return toast('En la cárcel no puedes hacer eso', 'info', 1800);
    if (this.inside && ['map', 'build'].includes(a)) return toast('Sal del edificio primero', 'info', 1800);
    if (this.choices?.isOpen && a !== 'pause') return;
    if (this.build?.active) {
      if (a === 'pause') return this.build.escape();
      if (a === 'build') return this.build.exit();
      if (!['zoomIn', 'zoomOut', 'map'].includes(a)) return;
    }
    switch (a) {
      case 'chat':
        if (this.mp) this.mp.chat.open();
        else toast(PHASE_TEXT.chat, 'info', 3000);
        break;
      case 'inventory':
        if (document.querySelector('.modal-backdrop')) return;
        openInventory(this.life, { onUse: (id) => this.life.use(id), onDrop: (id) => this.life.drop(id) });
        break;
      case 'phone':
        if (document.querySelector('.modal-backdrop')) return;
        openPhone(this);
        break;
      case 'relations':
        if (document.querySelector('.modal-backdrop')) return;
        openRelations(this);
        break;
      case 'jobs':
        if (document.querySelector('.modal-backdrop')) return;
        openJobs(this);
        break;
      case 'build': {
        if (document.querySelector('.modal-backdrop')) return;
        const lot = this.properties.ownedLotAt(this.player.x, this.player.y);
        if (lot) {
          this.player.stop();
          this.build.enter(lot.id);
        } else openProperties(this);
        break;
      }
      case 'pause':
        if (document.querySelector('.modal-backdrop')) {
          document.querySelectorAll('.modal-backdrop').forEach((m) => m.remove());
          this.setPaused(false);
          return;
        }
        this.setPaused(true);
        openPause({
          onResume: () => this.setPaused(false),
          onSettings: () => openSettings(() => this.setPaused(false)),
          onMenu: () => {
            this.saveGame();
            this.mp?.leave();
            cloud.syncNow();
            this.cameras.main.fadeOut(300, 10, 14, 30);
            this.cameras.main.once('camerafadeoutcomplete', () => this.scene.restart({ mode: 'menu' }));
          },
          worldName: this.save.name,
        });
        break;
      case 'interact': {
        if (document.querySelector('.modal-backdrop')) return;
        this.contextAction()?.run?.();
        break;
      }
      case 'map':
        if (document.querySelector('.modal-backdrop')) return;
        this.hud.openBigMap(this.player, (gx, gy) => this.player.goTo(gx, gy));
        break;
      case 'recenter':
        this.camCtl.recenter();
        break;
      case 'zoomIn':
        this.camCtl.zoomBy(1);
        break;
      case 'zoomOut':
        this.camCtl.zoomBy(-1);
        break;
      case 'emoteWave':
        this.player.setEmote('wave');
        break;
      case 'emoteDance':
        this.player.setEmote('dance');
        break;
      case 'emoteTalk':
        this.player.setEmote('talk');
        break;
      default:
        if (PHASE_OF[a]) toast(PHASE_TEXT[a], 'info', 3000);
    }
  }

  // ───────────── Interiores ─────────────

  /** Entra en un edificio (se abre su interior encima de la ciudad). */
  /** La cárcel, junto a la comisaría (mismo acceso). */
  jailBuilding(st) {
    return { id: st.id + 100000, type: 'jail', name: 'Cárcel de Villa Aurora', door: st.door, station: st };
  }

  /** Pasa de un interior a otro sin salir a la calle (comisaría → cárcel). */
  switchInterior(b) {
    this.exitInterior();
    this.enterInterior(b);
  }

  enterInterior(b, opts = {}) {
    if (this.inside && !opts.jailed) return;
    if (this.inside) this.exitInterior();
    if (!opts.jailed && this.isBusy()) return;
    if (!opts.jailed && this.police.wanted > 0) return toast('La policía te busca: no puedes esconderte ahí', 'warn', 2600);
    const p = this.player;
    p.stop();
    p.standUp();
    p.setEmoteOff();
    p.x = b.door.x + 0.5;
    p.y = b.door.y + 0.5;
    p.visible = false;
    p.hidden = true;
    this.inside = b;
    this.choices?.close();
    const launch = () => {
      if (this.inside !== b) return;
      this.cameras.main.setVisible(false);
      this.scene.launch('interior', { building: b, world: this, jailed: !!opts.jailed });
      this.interior = this.scene.get('interior');
    };
    if (opts.instant) return launch();
    this.cameras.main.fadeOut(220, 10, 14, 30);
    this.cameras.main.once('camerafadeoutcomplete', launch);
  }

  /** Sale del edificio a la acera, frente a la puerta. */
  exitInterior() {
    const b = this.inside;
    if (!b) return;
    this.inside = null;
    this.interior = null;
    this.choices?.close();
    if (this.scene.isActive('interior') || this.scene.isPaused('interior')) this.scene.stop('interior');
    const p = this.player;
    p.x = b.door.x + 0.5;
    p.y = b.door.y + 0.5;
    p.visible = true;
    p.hidden = false;
    p.stop();
    p.face(2);
    const cam = this.cameras.main;
    cam.setVisible(true);
    cam.fadeIn(300, 10, 14, 30);
    this.camCtl.recenter();
    this.world.update(this.time.now, true);
  }

  /** Bucle reducido mientras estás dentro de un edificio (la ciudad no se dibuja). */
  updateInside(dt) {
    const paused = this.paused;
    if (!paused) this.clock.update(dt);
    music.setMood(this.musicMood());
    const p = this.player;
    p.visible = false;
    p.hidden = true;
    if (!paused) {
      this.playSeconds += dt;
      this.mp?.update(dt);
      this.careers?.update(dt);
      this.life.update(dt);
      this.economy.update();
      this.relations.update(dt);
    }
    const ca = this.contextAction();
    const prompt = ca ? (ca.key ? { key: ca.key, text: ca.text } : ca.text) : null;
    if (this.touch) {
      this.touch.setAction(ca?.text || null);
      this.touch.setVisible(!this.dialog.isOpen && !this.isBusy());
    }
    this.needsWidget.update(this.life.needs, this.life.mood, p.appearance.gender);
    const jobLabel = this.careers.title();
    if (this.hud.jobEl.textContent !== jobLabel) this.hud.setJob(jobLabel, this.careers.job?.criminal);
    this.hud.update({ clock: this.clock, weather: this.weather, player: p, district: this.inside?.name || '', fps: this.game.loop.actualFps, prompt, markers: [] });
  }

  /** Ambiente musical según el momento: menú, día, noche, lluvia o persecución. */
  musicMood() {
    if (this.mode === 'menu') return 'menu';
    if (this.police?.wanted > 0) return 'chase';
    const w = this.weather?.type;
    if (w === 'lluvia' || w === 'tormenta') return 'rain';
    const hr = this.clock.hour;
    return hr >= 6.5 && hr < 19.5 ? 'day' : 'night';
  }

  setPaused(p) {
    this.paused = p;
    input.enabled = !p;
  }

  saveGame() {
    if (this.mode !== 'play' || !this.player) return;
    // en línea: tus datos personales van al servidor; las casas se envían al cambiar
    if (this.mp) return this.mp.save();
    updateWorld(this.worldId, {
      player: { x: this.player.seated ? this.player.seated.x + 0.5 : this.player.x, y: this.player.seated ? this.player.seated.y + 1.3 : this.player.y, dir: this.player.dir },
      time: { day: this.clock.day, minutes: this.clock.minutes },
      weather: this.weather.type,
      playSeconds: Math.round(this.playSeconds),
      npcRel: this.npcRel,
      mapVersion: MAP_VERSION,
      money: this.money,
      properties: this.properties.serialize(),
      ...(this.careers ? this.careers.serialize() : {}),
      ...(this.life ? this.life.serialize() : {}),
      ...(this.economy ? this.economy.serialize() : {}),
      ...(this.relations ? this.relations.serialize() : {}),
    });
  }

  districtAt(x, y) {
    for (const d of this.map.districts) if (x >= d.x - 2 && y >= d.y - 2 && x < d.x + d.w + 2 && y < d.y + d.h + 2) return d.name;
    return null;
  }

  drawMarker(dt) {
    const g = this.marker;
    g.clear();
    if (!this.markerPos || this.markerT <= 0) return;
    if (!this.player.path.length) this.markerT = Math.max(0, this.markerT - dt * 2.5);
    const p = gridToScreen(this.markerPos.x, this.markerPos.y);
    const pulse = 0.75 + 0.25 * Math.sin(this.elapsed * 6);
    const a = this.markerT;
    const s = pulse;
    g.lineStyle(2, 0xffd27a, 0.9 * a);
    g.beginPath();
    g.moveTo(p.x, p.y + HALF_H * (1 - s));
    g.lineTo(p.x + HALF_W * s, p.y + HALF_H);
    g.lineTo(p.x, p.y + HALF_H * (1 + s));
    g.lineTo(p.x - HALF_W * s, p.y + HALF_H);
    g.closePath();
    g.strokePath();
    g.fillStyle(0xffd27a, 0.18 * a);
    g.fillPath();
  }

  update(time, deltaMs) {
    const dt = Math.min(0.05, deltaMs / 1000);
    this.elapsed += dt;
    if (!this.clock) return;
    if (this.inside) return this.updateInside(dt);
    const paused = this.paused;
    if (!paused) this.clock.update(dt);

    if (this.mode === 'menu') this.updateMenuCamera(dt);
    music.setMood(this.musicMood());
    this.camCtl.update(dt);
    this.world.update(time);

    // Iluminación (día/noche + clima)
    const L = lightingAt(this.clock.hour);
    const wt = this.weather.cur;
    const dark = wt.dark;
    const amb = L.ambient.map((v, i) => Math.min(1, v * (0.35 + 0.65 * dark) * wt.tint[i]));
    const glow = Math.min(1, L.glow + (1 - dark) * 0.6);
    this.world.setLighting(rgbToInt(amb), glow, L.shadow * dark * dark);
    this.cameras.main.setBackgroundColor(Phaser.Display.Color.IntegerToColor(rgbToInt([0.25 * amb[0], 0.36 * amb[1], 0.21 * amb[2]])));

    if (!paused) {
      if (this.player) {
        if (this.build?.active) {
          this.build.update(dt);
          this.player.play(this.player.seated ? 'sit' : 'idle');
          this.player.sync();
        } else this.player.update(dt);
        this.playSeconds += dt;
        this.mp?.update(dt);
      }
      const peds = this.peds.positions();
      peds.push(...this.police.positions());
      if (this.player && this.player.visible) peds.push({ x: this.player.x, y: this.player.y });
      this.traffic.update(dt, peds, glow);
      this.peds.update(dt);
      const cam = this.cameras.main;
      const focus = this.player || screenToGrid(cam.midPoint.x, cam.midPoint.y);
      this.police.update(dt, { player: this.player, focus });
      this.careers?.update(dt);
      if (this.life) {
        this.life.update(dt);
        this.economy.update();
        this.relations.update(dt);
        this.family.update(dt);
      }
      this.weather.update(dt, this.clock, this.cameras.main);
    }

    this.bubbles.update();
    if (this.properties) {
      this.properties.updateGlow(glow);
      if (!this.build.active) this.properties.setActiveLot(this.properties.takenLotAt(this.player.x, this.player.y)?.id || null);
    }
    if (this.player) {
      const sp = gridToScreen(this.player.x, this.player.y);
      this.world.updateOcclusion(this.player.x, this.player.y, sp.x, sp.y, dt);
      this.drawMarker(dt);
      const ca = this.contextAction();
      const prompt = ca ? (ca.key ? { key: ca.key, text: ca.text } : ca.text) : null;
      if (this.touch) {
        this.touch.setAction(ca?.text || null);
        this.touch.setVisible(!this.build.active && !this.dialog.isOpen && !this.isBusy());
      }
      // etiquetas de nombre de los vecinos y agentes cercanos; los ladrones en huida se señalan
      const fleeing = new Set(this.police.events.filter((e) => e.phase === 'flee').map((e) => e.thief));
      for (const n of this.peds.npcs) {
        if (!n.profile) continue;
        const d = Math.hypot(n.x - this.player.x, n.y - this.player.y);
        const run = fleeing.has(n);
        const love = STATUSES[this.relations.rels[n.profile.id]?.s]?.partner;
        const close = this.isFriendly(n) ? d < 10 : d < 3.2;
        this.bubbles.tag(n, run ? '¡Ladrón!' : love ? `${n.profile.first} ❤` : n.profile.first, n.visible && !n.lodHidden && (close || (run && d < 14)) && n !== this.talkingTo);
      }
      for (const o of this.police.officers) {
        const d = Math.hypot(o.x - this.player.x, o.y - this.player.y);
        this.bubbles.tag(o, o.profile.first, o.visible && !o.lodHidden && d < 3.2);
      }
      this.needsWidget.update(this.life.needs, this.life.mood, this.player.appearance.gender);
      const jobLabel = this.careers.title();
      if (this.hud.jobEl.textContent !== jobLabel) this.hud.setJob(jobLabel, this.careers.job?.criminal);
      this.hud.update({
        clock: this.clock,
        weather: this.weather,
        player: this.player,
        district: this.districtAt(this.player.x, this.player.y),
        fps: this.game.loop.actualFps,
        prompt,
        markers: this.police.markers(),
      });
    }
  }

  cleanup() {
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.menu?.hide();
    this.hud?.destroy();
    this.dialog?.close(true);
    this.bubbles?.destroy();
    this.careers?.destroy();
    this.life?.destroy();
    this.relations?.destroy();
    this.family?.destroy();
    this.choices?.close();
    this.touch?.destroy();
    this.mp?.destroy();
    if (this.inside) {
      this.inside = null;
      this.scene.stop('interior');
    }
    if (this.build?.active) this.build.exit();
    if (this.onUnload) window.removeEventListener('beforeunload', this.onUnload);
    document.querySelectorAll('.modal-backdrop').forEach((m) => m.remove());
    input.enabled = true;
    this.world.destroy();
  }
}
