import { h, icon, modal } from './dom.js';
import { toast } from './Toast.js';
import { cloud } from '../systems/Cloud.js';
import { propertyValue } from '@vida/shared';

const fmt = (n) => '§ ' + Math.round(n).toLocaleString('es');

/** Lista de terrenos: los tuyos y los que están a la venta. */
export function openProperties(scene, tab) {
  const m = modal('Propiedades', { wide: true });
  const props = scene.properties;
  const render = (which) => {
    m.body.innerHTML = '';
    const tabs = h('div', { class: 'tabs' });
    for (const [id, label] of [
      ['mine', `Mis terrenos (${props.ownedLots().length})`],
      ['sale', `En venta (${scene.map.lots.filter((l) => !props.taken(l.id)).length})`],
    ])
      tabs.append(h('button', { class: 'tab' + (id === which ? ' active' : ''), onclick: () => render(id) }, label));
    const list = h('div', { class: 'world-list' });
    const lots = which === 'mine' ? props.ownedLots() : scene.map.lots.filter((l) => !props.taken(l.id)).sort((a, b) => a.price - b.price);
    if (!lots.length)
      list.append(h('div', { class: 'empty' }, h('p', {}, which === 'mine' ? 'Aún no tienes terrenos. Compra uno en la pestaña «En venta» o busca los carteles de «Se vende» por la ciudad.' : 'No quedan terrenos a la venta.')));
    for (const lot of lots) {
      const p = props.owned(lot.id);
      const go = () => {
        m.close();
        const fy = lot.front === 'PY' ? lot.y + lot.d - 1 : lot.y;
        scene.player.goTo(lot.x + Math.floor(lot.w / 2), fy);
        toast(`Caminando a ${lot.district}…`, 'info', 1600);
      };
      list.append(
        h(
          'div',
          { class: 'world-card' },
          h('div', { class: 'bi-icon' }, icon(p ? 'door' : 'map', 24)),
          h(
            'div',
            { class: 'wc-main' },
            h('div', { class: 'wc-name' }, `Terreno en ${lot.district}`),
            h('div', { class: 'wc-meta' }, `${lot.w}×${lot.d} baldosas · ${p ? `construido ${fmt(propertyValue(p))}` : `precio ${fmt(lot.price)}`}${p?.sharedWith?.length ? ` · compartido con ${p.sharedWith.map((s) => '@' + s.username).join(', ')}` : ''}`)
          ),
          h('button', { class: 'btn ghost', onclick: go }, 'Ir'),
          p
            ? h('button', { class: 'btn primary', onclick: () => (m.close(), scene.build.enter(lot.id)) }, icon('hammer', 16), 'Construir')
            : h('button', { class: 'btn primary', onclick: () => (buyLot(scene, lot) ? render('mine') : null) }, `Comprar ${fmt(lot.price)}`)
        )
      );
    }
    m.body.append(h('p', { class: 'muted' }, `Tu dinero: ${fmt(scene.money)}. En tus terrenos puedes construir paredes, poner suelos y amueblar (tecla B).`), tabs, list);
  };
  render(tab || (props.ownedLots().length ? 'mine' : 'sale'));
  return m;
}

/** Compra un terreno si hay dinero. */
export function buyLot(scene, lot) {
  if (scene.properties.taken(lot.id)) return false;
  if (scene.money < lot.price) {
    toast(`Te faltan ${fmt(lot.price - scene.money)} para comprar este terreno.`, 'warn', 2600);
    return false;
  }
  scene.setMoney(scene.money - lot.price);
  scene.properties.buy(lot.id, scene.mp ? scene.mp.you : cloud.user?.id || 'local');
  scene.saveGame();
  toast(`¡Terreno comprado en ${lot.district}! Pulsa B estando en él para construir.`, 'ok', 3600);
  return true;
}

/** Ficha de un terreno a la venta (al acercarse a su cartel). */
export function openLotForSale(scene, lot) {
  const m = modal(`Se vende · ${lot.district}`);
  m.body.append(
    h('p', {}, `Terreno de ${lot.w}×${lot.d} baldosas listo para construir tu casa, con jardín.`),
    h('div', { class: 'row-between' }, h('span', { class: 'muted' }, `Tu dinero: ${fmt(scene.money)}`), h('strong', { class: 'price-tag' }, fmt(lot.price))),
    h(
      'div',
      { class: 'row-end' },
      h('button', { class: 'btn ghost', onclick: m.close }, 'Ahora no'),
      h(
        'button',
        {
          class: 'btn primary',
          onclick: () => {
            if (buyLot(scene, lot)) {
              m.close();
              scene.build.enter(lot.id);
            }
          },
        },
        'Comprar y construir'
      )
    )
  );
}

/**
 * Compartir una propiedad con otros jugadores (por nombre de usuario). Las
 * personas añadidas podrán construir en ella cuando jueguen en tu mundo
 * (multijugador, fase 2).
 */
export function openShare(scene, lotId) {
  const p = scene.properties.owned(lotId);
  const m = modal('Compartir propiedad');
  const render = () => {
    m.body.innerHTML = '';
    if (!cloud.signedIn) {
      m.body.append(h('p', {}, 'Para compartir una propiedad necesitas iniciar sesión con tu cuenta: así podemos encontrar a tus amigos por su nombre de usuario.'), h('div', { class: 'row-end' }, h('button', { class: 'btn', onclick: m.close }, 'Entendido')));
      return;
    }
    const input = h('input', { class: 'input', id: 'share-user', placeholder: 'nombre de usuario', maxlength: 20 });
    const err = h('div', { class: 'form-error' });
    err.hidden = true;
    const add = h('button', { class: 'btn primary' }, 'Añadir');
    add.addEventListener('click', async () => {
      const name = input.value.trim();
      if (!name) return;
      add.disabled = true;
      const { data, error } = await cloud.client.from('profiles').select('id, username').eq('username', name).maybeSingle();
      add.disabled = false;
      if (error || !data) {
        err.hidden = false;
        err.textContent = 'No existe ningún jugador con ese nombre de usuario.';
        return;
      }
      if (data.id === cloud.user.id) {
        err.hidden = false;
        err.textContent = 'Esa es tu propia cuenta.';
        return;
      }
      p.sharedWith = p.sharedWith || [];
      if (!p.sharedWith.some((s) => s.id === data.id)) p.sharedWith.push({ id: data.id, username: data.username });
      scene.properties.changed(lotId);
      scene.saveGame();
      toast(`Propiedad compartida con @${data.username}`, 'ok');
      render();
    });
    const list = h('div', { class: 'world-list' });
    for (const s of p.sharedWith || [])
      list.append(
        h(
          'div',
          { class: 'world-card' },
          h('div', { class: 'wc-main' }, h('div', { class: 'wc-name' }, '@' + s.username), h('div', { class: 'wc-meta' }, 'Puede construir y decorar')),
          h(
            'button',
            {
              class: 'icon-btn danger',
              title: 'Quitar',
              onclick: () => {
                p.sharedWith = p.sharedWith.filter((x) => x.id !== s.id);
                scene.properties.changed(lotId);
                scene.saveGame();
                render();
              },
            },
            icon('trash')
          )
        )
      );
    m.body.append(
      h('p', { class: 'muted' }, 'Las personas que añadas podrán construir y decorar esta propiedad cuando jueguen en este mundo contigo (cuando llegue el multijugador).'),
      h('div', { class: 'inline-form' }, h('label', { class: 'field' }, 'Nombre de usuario', input), add),
      err,
      list
    );
  };
  render();
}
