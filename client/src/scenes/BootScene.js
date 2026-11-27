import Phaser from 'phaser';
import { generateCity } from '@vida/shared';
import { artService } from '../art/ArtService.js';
import { WorldRenderer } from '../world/WorldRenderer.js';
import { randomAppearance, policeAppearance, thiefAppearance, prisonerAppearance, appearanceKey, PLAYER_ANIMS, NPC_ANIMS } from '../art/characterArt.js';
import { vehicleKey, vehicleColor } from '../systems/Traffic.js';
import { TrafficSim, TRAFFIC_CARS, NPC_LOOKS } from '@vida/shared';
import { MENU_ROUTE } from './menuRoute.js';
import { lowMemory, LOW_MEMORY_LIMITS as LOW } from '../systems/Touch.js';
import { loadCharacter } from '../systems/SaveSystem.js';
import { loading } from '../ui/Loading.js';
import { cloud } from '../systems/Cloud.js';

export { NPC_LOOKS };

/** Escena de arranque: genera la ciudad y todo el arte procedural con barra de progreso. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create() {
    this.run().catch((err) => {
      console.error(err);
      loading.error('No se pudo iniciar el juego: ' + err.message);
    });
  }

  async run() {
    loading.show('Preparando la ciudad…');
    artService.attach(this.textures);
    await artService.loadOverrides();
    // Cuentas: restaurar la sesión y traer el personaje de la nube (sin bloquear más de 6 s)
    loading.progress(0, 'Conectando con tu cuenta…');
    let fakeClient;
    if (import.meta.env.DEV && new URLSearchParams(location.search).get('cloud') === 'fake') {
      // simulador de Supabase para probar cuentas sin un proyecto real (sólo en desarrollo)
      const { createFakeSupabase } = await import('../dev/fakeSupabase.js');
      fakeClient = createFakeSupabase({ persistKey: 've.fake.db' });
    }
    await Promise.race([cloud.init(fakeClient), new Promise((r) => setTimeout(r, 6000))]);
    const map = generateCity();
    this.registry.set('map', map);

    // Trabajos de arte: objetos del mapa + vehículos + personajes
    const tmpWorld = Object.create(WorldRenderer.prototype);
    tmpWorld.map = map;
    // Con la ciudad grande, los edificios lejanos se generan al acercarse (WorldRenderer.retainObject).
    // Al arrancar sólo se preparan los cercanos al punto de aparición, a la partida guardada y al recorrido del menú.
    // En modo ligero (celulares) se prepara menos de antemano: el resto se genera al acercarse
    const light = lowMemory();
    const hot = light ? [[map.spawn.x, map.spawn.y], MENU_ROUTE[0]] : [[map.spawn.x, map.spawn.y], ...MENU_ROUTE];
    const radius = light ? LOW.preloadRadius : 34;
    const near = (o) => hot.some(([x, y]) => Math.abs(o.x + o.w / 2 - x) < radius && Math.abs(o.y + o.d / 2 - y) < radius);
    const tmpJobs = WorldRenderer.prototype.artJobs.call(tmpWorld);
    const keep = new Set(map.objects.filter((o) => o.cat === 'building' && near(o)).map((o) => 'bld:' + o.id));
    const jobs = tmpJobs.filter((j) => j.kind !== 'building' || keep.has(j.key));
    const cars = light ? LOW.trafficCars : TRAFFIC_CARS;
    this.registry.set('trafficCars', cars);
    const sim = new TrafficSim(77, cars);
    const seen = new Set(jobs.map((j) => j.key));
    for (const car of sim.cars) {
      const key = vehicleKey(car);
      if (!seen.has(key)) {
        seen.add(key);
        jobs.push({ key, kind: 'vehicle', args: { model: car.model, color: vehicleColor(car.color), overrideKey: `vehicle:${car.model}` } });
      }
    }
    const npcKeys = [];
    const npcAps = [];
    const usedNames = new Set();
    for (let i = 0, seed = 1; i < (light ? LOW.npcLooks : NPC_LOOKS); i++, seed++) {
      let ap = randomAppearance(seed);
      // nombres únicos para que cada vecino sea reconocible
      while (usedNames.has(ap.firstName + ap.lastName)) ap = randomAppearance(++seed);
      usedNames.add(ap.firstName + ap.lastName);
      npcAps.push(ap);
      const key = `chr:npc:${appearanceKey(ap)}`;
      npcKeys.push(key);
      jobs.push({ key, kind: 'character', args: { appearance: ap, anims: NPC_ANIMS } });
    }
    // Policías y ladrones: aspectos propios y animación de correr (persecuciones)
    const CHASE_ANIMS = [...NPC_ANIMS, 'run'];
    for (const [kind, make, n] of [['police', policeAppearance, light ? LOW.police : 8], ['thief', thiefAppearance, light ? LOW.thieves : 6], ['prisoner', prisonerAppearance, light ? 2 : 4]]) {
      const keys = [];
      const aps = [];
      for (let i = 0; i < n; i++) {
        const ap = make(900 + i * 17 + ({ thief: 500, prisoner: 1500 }[kind] || 0));
        const key = `chr:${kind}:${appearanceKey(ap)}`;
        keys.push(key);
        aps.push(ap);
        if (!seen.has(key)) {
          seen.add(key);
          jobs.push({ key, kind: 'character', args: { appearance: ap, anims: CHASE_ANIMS } });
        }
      }
      this.registry.set(kind + 'Keys', keys);
      this.registry.set(kind + 'Appearances', aps);
    }
    const playerAp = loadCharacter();
    const playerKey = `chr:pl:${appearanceKey(playerAp)}`;
    jobs.push({ key: playerKey, kind: 'character', args: { appearance: playerAp, anims: PLAYER_ANIMS } });
    this.registry.set('npcKeys', npcKeys);
    this.registry.set('npcAppearances', npcAps);
    this.registry.set('playerKey', playerKey);
    this.registry.set('playerAppearance', playerAp);

    // Los edificios (más costosos) primero para repartir mejor la carga
    const order = { building: 0, character: 1, vehicle: 2, tree: 3, prop: 4 };
    jobs.sort((a, b) => order[a.kind] - order[b.kind]);
    let done = 0;
    const total = jobs.length;
    const labels = { building: 'Levantando edificios', character: 'Vistiendo a los vecinos', vehicle: 'Aparcando coches', tree: 'Plantando árboles', prop: 'Colocando mobiliario urbano' };
    await Promise.all(
      jobs.map((j) =>
        artService.ensure(j.key, j.kind, j.args).then(() => {
          done++;
          loading.progress(done / total, labels[j.kind] + '…');
        })
      )
    );
    for (const k of [...npcKeys, ...this.registry.get('policeKeys'), ...this.registry.get('thiefKeys'), ...this.registry.get('prisonerKeys'), playerKey]) artService.createCharacterAnims(this.anims, k);
    loading.progress(1, 'Listo');
    this.scene.start('world', { mode: 'menu' });
  }
}
