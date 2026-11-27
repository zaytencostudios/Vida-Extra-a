import { normalizeEconomy, processDays, businessesFromMap, billDue, powerCut, upgradeCost, BUS_FARE, busMinutes, taxiFare, taxiMinutes } from '@vida/shared';
import { toast } from '../ui/Toast.js';
import { input } from './Input.js';

/**
 * Economía del jugador (Fase 6): efectivo (scene.money) y cuenta bancaria,
 * facturas semanales de sus propiedades, negocios propios y transporte.
 */
export class Economy {
  constructor(scene, save) {
    this.scene = scene;
    this.econ = normalizeEconomy(save.economy);
    this.bizList = businessesFromMap(scene.map);
    this.traveling = false;
  }

  get owner() {
    return this.scene.save?.ownerId || null;
  }

  log(text, amount) {
    this.econ.history.push({ day: this.scene.clock.day, text, amount });
    this.econ.history = this.econ.history.slice(-40);
  }

  /** Revisa si empezó un día nuevo (intereses, negocios y facturas). */
  update() {
    const day = this.scene.clock.day;
    if (day === this.econ.lastDay) return;
    const r = processDays(this.econ, day, { props: this.scene.properties.serializeMine(), owner: null, bizList: this.bizList, rnd: Math.random });
    this.econ = r.econ;
    r.report.forEach((t, i) => setTimeout(() => toast(t, 'info', 5000), 400 + i * 900));
  }

  get powerCut() {
    return powerCut(this.econ.bills, this.scene.clock.day);
  }

  pendingBills() {
    return this.econ.bills.filter((b) => !b.paid);
  }

  // ───────────── banco ─────────────

  deposit(amount) {
    const s = this.scene;
    amount = Math.floor(Math.min(amount, s.money));
    if (amount <= 0) return toast('No tienes efectivo para depositar', 'info');
    s.setMoney(s.money - amount);
    this.econ.bank += amount;
    this.log('Depósito', amount);
    toast(`Depositaste § ${amount.toLocaleString('es')}`, 'ok');
  }

  withdraw(amount) {
    const s = this.scene;
    amount = Math.floor(Math.min(amount, this.econ.bank));
    if (amount <= 0) return toast('No tienes saldo en el banco', 'info');
    this.econ.bank -= amount;
    s.setMoney(s.money + amount);
    this.log('Retiro', -amount);
    toast(`Retiraste § ${amount.toLocaleString('es')}`, 'ok');
  }

  /** Paga con la cuenta y, si no alcanza, con efectivo. Devuelve true si pudo. */
  pay(amount, concept) {
    const s = this.scene;
    if (this.econ.bank + s.money < amount) return false;
    const fromBank = Math.min(this.econ.bank, amount);
    this.econ.bank -= fromBank;
    if (amount > fromBank) s.setMoney(s.money - (amount - fromBank));
    this.log(concept, -amount);
    return true;
  }

  payBill(id) {
    const b = this.econ.bills.find((x) => x.id === id);
    if (!b || b.paid) return;
    const amt = billDue(b, this.scene.clock.day);
    if (!this.pay(amt, 'Factura de servicios')) return toast('No te alcanza para pagar esta factura', 'warn');
    b.paid = true;
    b.paidAmount = amt;
    toast(`Factura pagada: § ${amt.toLocaleString('es')}`, 'ok');
    this.scene.saveGame();
  }

  /** Transferencia a un vecino (regalo de dinero). */
  transfer(npc, amount) {
    if (!this.pay(amount, `Transferencia a ${npc.profile.name}`)) {
      toast('No te alcanza', 'warn');
      return false;
    }
    return true;
  }

  // ───────────── negocios ─────────────

  owns(id) {
    return !!this.econ.businesses[id];
  }

  buyBusiness(id) {
    const b = this.bizList.find((x) => x.id === id);
    if (!b || this.owns(id)) return;
    if (!this.pay(b.price, `Compra de ${b.name}`)) return toast(`Necesitas § ${b.price.toLocaleString('es')} entre efectivo y banco`, 'warn');
    this.econ.businesses[id] = { level: 1, since: this.scene.clock.day, earned: 0 };
    toast(`¡Ahora eres dueño de ${b.name}! Sus ganancias llegan al banco cada día.`, 'ok', 4500);
    this.scene.saveGame();
  }

  upgradeBusiness(id) {
    const b = this.bizList.find((x) => x.id === id);
    const st = this.econ.businesses[id];
    if (!b || !st) return;
    const cost = upgradeCost(b, st.level);
    if (cost === null) return toast('Este negocio ya está al máximo', 'info');
    if (!this.pay(cost, `Mejora de ${b.name}`)) return toast('No te alcanza para la mejora', 'warn');
    st.level++;
    toast(`${b.name} mejorado a nivel ${st.level}`, 'ok');
    this.scene.saveGame();
  }

  sellBusiness(id) {
    const b = this.bizList.find((x) => x.id === id);
    const st = this.econ.businesses[id];
    if (!b || !st) return;
    const value = Math.round(b.price * 0.7 * (1 + 0.25 * (st.level - 1)));
    delete this.econ.businesses[id];
    this.econ.bank += value;
    this.log(`Venta de ${b.name}`, value);
    toast(`Vendiste ${b.name} por § ${value.toLocaleString('es')}`, 'ok');
    this.scene.saveGame();
  }

  // ───────────── transporte ─────────────

  nearestStop(x, y, r = 2.5) {
    let best = null;
    let bd = r;
    for (const st of this.scene.map.busStops || []) {
      const d = Math.hypot(st.x + 0.5 - x, st.y + 0.5 - y);
      if (d < bd) {
        bd = d;
        best = st;
      }
    }
    return best;
  }

  /** Viaja (autobús o taxi): fundido, teletransporte y el reloj avanza. */
  travel(dest, { fare, minutes, label }) {
    const s = this.scene;
    if (this.traveling) return;
    s.exitInterior?.();
    if (s.police?.wanted > 0 && label !== 'taxi') return toast('Con la policía detrás no puedes subirte al autobús', 'warn');
    if (!this.pay(fare, label === 'taxi' ? 'Taxi' : 'Autobús')) return toast('No te alcanza para el pasaje', 'warn');
    this.traveling = true;
    input.enabled = false;
    s.player.stop();
    s.player.standUp();
    const comp = s.relations?.companion?.npc;
    s.cameras.main.fadeOut(350, 10, 14, 30);
    s.cameras.main.once('camerafadeoutcomplete', () => {
      s.player.x = dest.x + 0.5;
      s.player.y = dest.y + 0.5;
      if (comp) {
        comp.x = dest.x + 1.3;
        comp.y = dest.y + 0.6;
      }
      s.clock.advance(minutes);
      s.camCtl.recenter();
      s.cameras.main.fadeIn(450, 10, 14, 30);
      this.traveling = false;
      input.enabled = true;
      toast(`${label === 'taxi' ? 'Llegaste en taxi' : 'Bajaste del autobús en ' + dest.name} · ${minutes} min · § ${fare}`, 'ok', 3000);
    });
  }

  busTo(from, to) {
    this.travel(to, { fare: BUS_FARE, minutes: busMinutes(from, to), label: 'bus' });
  }

  taxiTo(gx, gy) {
    const s = this.scene;
    const t = s.player.pathfinder.nearestPassable(Math.floor(gx), Math.floor(gy), 6);
    if (!t) return toast('El taxi no puede llegar ahí', 'warn');
    const from = { x: s.player.x, y: s.player.y };
    this.travel({ x: t.x, y: t.y }, { fare: taxiFare(from, t), minutes: taxiMinutes(from, t), label: 'taxi' });
  }

  serialize() {
    return { economy: JSON.parse(JSON.stringify(this.econ)) };
  }
}
