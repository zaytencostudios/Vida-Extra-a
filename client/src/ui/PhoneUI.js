import { h, icon, modal } from './dom.js';
import { toast } from './Toast.js';
import { ITEMS, SHOPS, billDue, businessIncome, upgradeCost, BUSINESS_MAX_LEVEL, BUS_FARE, busMinutes, INVITES, STATUSES, FRIEND_LEVELS, childStage } from '@vida/shared';

const money = (v) => '§ ' + Math.round(v).toLocaleString('es');
const DELIVERY_FEE = 25;
const ONLINE_ITEMS = ['agua', 'refresco', 'jugo', 'cafe', 'sandwich', 'pizza', 'hamburguesa', 'tacos', 'ensalada', 'medicina', 'vitaminas', 'jabon', 'libro', 'flores', 'chocolates', 'peluche', 'perfume', 'anillo'];

/**
 * Teléfono (Fase 6): aplicaciones de banco, facturas, negocios, transporte,
 * contactos y tienda en línea.
 */
export function openPhone(scene, app = null) {
  const m = modal('Teléfono', { medium: true });
  m.el?.classList?.add('phone-modal');
  const econ = scene.economy;
  const apps = [
    { id: 'banco', label: 'Banco', ic: 'star', badge: () => null },
    { id: 'facturas', label: 'Facturas', ic: 'door', badge: () => econ.pendingBills().length || null },
    { id: 'negocios', label: 'Negocios', ic: 'briefcase' },
    { id: 'contactos', label: 'Contactos', ic: 'heart' },
    { id: 'taxi', label: 'Taxi', ic: 'map' },
    { id: 'bus', label: 'Autobús', ic: 'globe' },
    { id: 'tienda', label: 'Tienda en línea', ic: 'bag' },
    { id: 'trabajo', label: 'Trabajo', ic: 'briefcase' },
  ];
  const header = (title) =>
    h('div', { class: 'phone-head' }, h('button', { class: 'icon-btn small', title: 'Inicio', onclick: () => go(null) }, icon('back', 16)), h('b', {}, title), h('span', { class: 'muted small' }, `${scene.clock.timeString()} · ${money(scene.money)} en efectivo`));
  const go = (id) => {
    m.body.innerHTML = '';
    if (!id) {
      m.body.append(
        h('div', { class: 'phone-home' }, h('div', { class: 'phone-clock' }, scene.clock.timeString()), h('div', { class: 'muted' }, `${scene.clock.weekday} · día ${scene.clock.day}`)),
        h(
          'div',
          { class: 'app-grid' },
          ...apps.map((a) => {
            const b = a.badge?.();
            return h('button', { class: 'app', onclick: () => go(a.id) }, h('span', { class: 'app-icon' }, icon(a.ic, 26)), h('span', {}, a.label), b ? h('span', { class: 'app-badge' }, String(b)) : null);
          })
        )
      );
      return;
    }
    const view = VIEWS[id];
    m.body.append(header(apps.find((a) => a.id === id)?.label || ''), view(scene, m, () => go(id)));
  };
  go(app);
  return m;
}

const VIEWS = {
  banco(scene, m, refresh) {
    const e = scene.economy;
    const amt = h('input', { class: 'input', type: 'number', min: 1, value: 500 });
    const hist = e.econ.history.slice(-8).reverse();
    return h(
      'div',
      { class: 'phone-body' },
      h('div', { class: 'bank-card' }, h('span', { class: 'muted small' }, 'Saldo en Banco Aurora'), h('div', { class: 'bank-balance' }, money(e.econ.bank)), h('span', { class: 'muted small' }, 'Interés diario 0,2 % · tu dinero en el banco no se pierde si te arrestan')),
      h('label', { class: 'field' }, 'Cantidad', amt),
      h(
        'div',
        { class: 'row-end' },
        h('button', { class: 'btn', onclick: () => (e.withdraw(Number(amt.value)), refresh()) }, 'Retirar'),
        h('button', { class: 'btn primary', onclick: () => (e.deposit(Number(amt.value)), refresh()) }, 'Depositar')
      ),
      h('div', { class: 'section-title' }, 'Movimientos'),
      hist.length ? h('div', { class: 'tx-list' }, ...hist.map((t) => h('div', { class: 'tx' }, h('span', {}, `Día ${t.day} · ${t.text}`), h('b', { class: t.amount >= 0 ? 'pos' : 'neg' }, (t.amount >= 0 ? '+' : '−') + money(Math.abs(t.amount)))))) : h('p', { class: 'muted small' }, 'Sin movimientos todavía.'),
      h('p', { class: 'muted small' }, 'Transferencias: regala dinero a tus vecinos desde la conversación. Las transferencias entre jugadores llegarán con el multijugador.')
    );
  },

  facturas(scene, m, refresh) {
    const e = scene.economy;
    const day = scene.clock.day;
    const bills = e.econ.bills.slice().reverse();
    return h(
      'div',
      { class: 'phone-body' },
      e.powerCut ? h('div', { class: 'alert danger' }, 'Te cortaron la luz por facturas atrasadas: la tele, la computadora, la estufa y el refrigerador no funcionan hasta que pagues.') : null,
      !bills.length ? h('p', { class: 'muted' }, scene.properties.ownedLots().length ? 'No tienes facturas. Llegan cada lunes por tus propiedades.' : 'Sin propiedades no hay facturas. Llegan cada lunes cuando tengas casa.') : null,
      ...bills.map((b) =>
        h(
          'div',
          { class: 'bill' + (b.paid ? ' paid' : day > b.due ? ' late' : '') },
          h('div', { class: 'bill-head' }, h('b', {}, `Semana del día ${b.issued}`), h('span', { class: 'badge' + (b.paid ? '' : day > b.due ? ' warn' : '') }, b.paid ? 'Pagada' : day > b.due ? `Vencida · +${Math.round((billDue(b, day) / b.amount - 1) * 100)} %` : `Vence el día ${b.due}`)),
          h('div', { class: 'muted small' }, b.concepts.map((c) => `${c.concept} ${money(c.amount)}`).join(' · ')),
          b.paid ? null : h('div', { class: 'row-end' }, h('button', { class: 'btn small primary', onclick: () => (e.payBill(b.id), refresh()) }, `Pagar ${money(billDue(b, day))}`))
        )
      )
    );
  },

  negocios(scene, m, refresh) {
    const e = scene.economy;
    const owned = e.bizList.filter((b) => e.owns(b.id));
    const forSale = e.bizList.filter((b) => !e.owns(b.id)).sort((a, b) => a.price - b.price);
    const row = (b) => {
      const st = e.econ.businesses[b.id];
      const lvl = st?.level || 1;
      const up = st ? upgradeCost(b, lvl) : null;
      return h(
        'div',
        { class: 'biz' + (st ? ' mine' : '') },
        h('div', {}, h('b', {}, b.name), h('div', { class: 'muted small' }, `${b.label} · ${st ? `nivel ${lvl}/${BUSINESS_MAX_LEVEL} · ganado ${money(st.earned || 0)}` : money(b.price)} · ≈ ${money(businessIncome(b, lvl))}/día`)),
        h(
          'div',
          { class: 'row-end' },
          h('button', { class: 'btn small ghost', title: 'Ir', onclick: () => (m.close(), scene.walkTo(b.door.x, b.door.y)) }, icon('map', 14)),
          st
            ? [up !== null ? h('button', { class: 'btn small', onclick: () => (e.upgradeBusiness(b.id), refresh()) }, `Mejorar ${money(up)}`) : null, h('button', { class: 'btn small ghost danger', onclick: () => (e.sellBusiness(b.id), refresh()) }, 'Vender')]
            : h('button', { class: 'btn small primary', onclick: () => (e.buyBusiness(b.id), refresh()) }, 'Comprar')
        )
      );
    };
    return h(
      'div',
      { class: 'phone-body' },
      h('p', { class: 'muted small' }, 'Compra negocios de la ciudad: cada día depositan sus ganancias en tu cuenta. Las mejoras suben la ganancia un 30 % por nivel. Se pagan con el banco y el efectivo.'),
      owned.length ? h('div', { class: 'section-title' }, 'Tus negocios') : null,
      ...owned.map(row),
      h('div', { class: 'section-title' }, 'En venta'),
      ...forSale.map(row)
    );
  },

  contactos(scene, m, refresh) {
    return relationsList(scene, m, refresh, true);
  },

  taxi(scene, m) {
    return h(
      'div',
      { class: 'phone-body' },
      h('p', {}, 'Pide un taxi a cualquier punto de la ciudad. La tarifa depende de la distancia (§ 35 + § 1,4 por calle).'),
      h('button', { class: 'btn primary block', onclick: () => (m.close(), scene.hud.openBigMap(scene.player, (gx, gy) => scene.economy.taxiTo(gx, gy), { title: 'Taxi: elige el destino', hint: 'Haz clic donde quieras ir. El taxi te deja allí.' })) }, icon('map'), 'Elegir destino en el mapa')
    );
  },

  bus(scene, m) {
    const near = scene.economy.nearestStop(scene.player.x, scene.player.y, 60);
    return h(
      'div',
      { class: 'phone-body' },
      h('p', {}, `Hay ${scene.map.busStops.length} paradas de autobús en la ciudad. Ve a una, pulsa E y elige tu destino. Pasaje: ${money(BUS_FARE)}.`),
      near ? h('button', { class: 'btn primary block', onclick: () => (m.close(), scene.walkTo(near.x, near.y)) }, icon('map'), `Ir a la parada más cercana (${near.name})`) : null
    );
  },

  tienda(scene, m, refresh) {
    const life = scene.life;
    return h(
      'div',
      { class: 'phone-body' },
      h('p', { class: 'muted small' }, `Te lo llevan al momento a tu inventario. Envío: ${money(DELIVERY_FEE)} por pedido. Se paga con banco y efectivo.`),
      h(
        'div',
        { class: 'shop-list' },
        ...ONLINE_ITEMS.map((id) => {
          const it = ITEMS[id];
          return h(
            'div',
            { class: 'shop-row' },
            h('div', { class: 'shop-info' }, h('b', {}, it.name), h('span', { class: 'muted small' }, it.cat)),
            h('span', { class: 'shop-price' }, money(it.price + DELIVERY_FEE)),
            h(
              'button',
              {
                class: 'btn small primary',
                onclick: () => {
                  if (!life.give(id)) return toast('Tu inventario está lleno', 'warn');
                  if (!scene.economy.pay(it.price + DELIVERY_FEE, `Pedido: ${it.name}`)) {
                    life.take(id);
                    return toast('No te alcanza', 'warn');
                  }
                  toast(`Pedido entregado: ${it.name}`, 'ok', 1800);
                  refresh();
                },
              },
              'Pedir'
            )
          );
        })
      )
    );
  },

  trabajo(scene, m) {
    setTimeout(() => {
      m.close();
      setTimeout(() => scene.handleAction('jobs'), 200);
    }, 0);
    return h('div', {});
  },
};

/** Lista de conocidos (panel de relaciones y contactos del teléfono). */
export function relationsList(scene, m, refresh, phone = false) {
  const rel = scene.relations;
  const list = rel.known();
  if (!list.length) return h('div', { class: 'phone-body' }, h('p', { class: 'muted' }, 'Todavía no conoces a nadie. Habla con tus vecinos para hacer amigos.'));
  return h(
    'div',
    { class: 'phone-body rel-list' },
    ...list.map(({ npc, f, rel: r, title }) =>
      h(
        'div',
        { class: 'rel' + (STATUSES[r.s]?.partner ? ' partner' : '') },
        h(
          'div',
          { class: 'rel-main' },
          h('div', {}, h('b', {}, npc.profile.name), ' ', h('span', { class: 'badge' + (STATUSES[r.s]?.partner ? ' love' : '') }, title)),
          h('div', { class: 'muted small' }, `${npc.profile.job} · ${npc.profile.age} años · ${npc.profile.home}`),
          h('div', { class: 'rel-bars' }, h('span', { class: 'mini-bar f', title: `Amistad ${f}/60` }, h('i', { style: { width: (f / 60) * 100 + '%' } })), h('span', { class: 'mini-bar r', title: `Romance ${Math.round(r.r)}/100` }, h('i', { style: { width: r.r + '%' } })))
        ),
        h(
          'div',
          { class: 'rel-actions' },
          h('button', { class: 'btn small', title: 'Llamar', onclick: () => (rel.call(npc), refresh()) }, 'Llamar'),
          h(
            'button',
            {
              class: 'btn small primary',
              title: 'Quedar: viene a donde estás',
              onclick: () => {
                m.close();
                scene.openInviteMenu(npc, true);
              },
            },
            'Quedar'
          ),
          h('button', { class: 'btn small ghost', title: 'Ubicar en el mapa e ir', onclick: () => (m.close(), scene.walkTo(npc.x, npc.y)) }, icon('map', 14))
        )
      )
    )
  );
}

/** Panel de relaciones (botón del corazón). */
export function openRelations(scene) {
  const m = modal('Relaciones', { medium: true });
  const render = () => {
    m.body.innerHTML = '';
    const pid = scene.relations.partnerId();
    const p = pid && scene.relations.npc(pid);
    m.body.append(
      h('p', { class: 'muted small' }, 'Amistad (verde) y romance (rosa). Las interacciones dependen de cómo os llevéis, de su personalidad y de tu estado de ánimo: pueden aceptar o rechazar. ', p ? `Tu pareja: ${p.profile.name}.` : 'No tienes pareja.'),
      ...[familyBlock(scene)].filter(Boolean),
      relationsList(scene, m, render)
    );
  };
  render();
  return m;
}

/** Hijos (con un vecino o con otro jugador en línea). */
function familyBlock(scene) {
  const kids = scene.family?.children() || [];
  if (!kids.length) return null;
  return h(
    'div',
    { class: 'family-block' },
    h('h3', { class: 'section-title' }, `Tus hijos (${kids.length})`),
    ...kids.map((k) => {
      const st = childStage(k, scene.clock.day);
      return h('div', { class: 'rel' }, h('div', { class: 'rel-main' }, h('b', {}, `👶 ${k.first}`), h('div', { class: 'muted small' }, `${st.label} · ${st.age} ${st.age === 1 ? 'día' : 'días'} · con ${k.parent}`)));
    }),
    h('p', { class: 'muted small' }, 'Viven en tu casa: ve allí para verlos y jugar con ellos (tecla E).')
  );
}

/** Selector de destino del autobús. */
export function openBusStops(scene, from) {
  const m = modal(`Parada ${from.name}`, { medium: true });
  const stops = scene.map.busStops.filter((s) => s.id !== from.id).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  m.body.append(
    h('p', { class: 'muted small' }, `Pasaje ${money(BUS_FARE)} · el tiempo de viaje depende de la distancia.`),
    h(
      'div',
      { class: 'stop-list' },
      ...stops.map((st) => h('button', { class: 'choice', onclick: () => (m.close(), scene.economy.busTo(from, st)) }, h('span', { class: 'choice-label' }, st.name), h('span', { class: 'choice-right' }, `${busMinutes(from, st)} min`)))
    )
  );
  return m;
}

export { DELIVERY_FEE, FRIEND_LEVELS, INVITES, SHOPS };
