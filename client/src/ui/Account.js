import { h, icon, modal } from './dom.js';
import { toast } from './Toast.js';
import { cloud, STATUS_LABEL } from '../systems/Cloud.js';
import { guestWorldCount, importGuestData, listWorlds } from '../systems/SaveSystem.js';
import { validatePassword } from '@vida/shared';

/** Chip de cuenta (menú principal y pausa). Se actualiza solo. */
export function accountChip(onOpen) {
  const dot = h('span', { class: 'sync-dot' });
  const name = h('span', { class: 'acc-name' });
  const sub = h('span', { class: 'acc-sub' });
  const el = h('button', { class: 'account-chip panel compact', onclick: onOpen || openAccount }, icon('user', 18), h('span', { class: 'acc-text' }, name, sub), dot);
  const render = () => {
    if (!cloud.configured) {
      name.textContent = 'Invitado';
      sub.textContent = 'Guardado en este dispositivo';
      dot.dataset.s = 'guest';
    } else if (!cloud.signedIn) {
      name.textContent = 'Invitado';
      sub.textContent = 'Inicia sesión para guardar en la nube';
      dot.dataset.s = 'guest';
    } else {
      name.textContent = cloud.displayName();
      sub.textContent = STATUS_LABEL[cloud.status] || '';
      dot.dataset.s = cloud.status;
    }
  };
  render();
  const off = cloud.onChange(render);
  el.destroy = () => off();
  return el;
}

function field(label, attrs) {
  const input = h('input', { class: 'input', ...attrs });
  return { input, el: h('label', { class: 'field' }, label, input) };
}

function errorBox() {
  const el = h('div', { class: 'form-error', role: 'alert' });
  el.hidden = true;
  return {
    el,
    show(msg) {
      el.textContent = msg;
      el.hidden = !msg;
    },
  };
}

function busy(btn, on, label) {
  btn.disabled = on;
  if (on) {
    btn.dataset.label = btn.textContent;
    btn.textContent = label || 'Un momento…';
  } else if (btn.dataset.label) btn.textContent = btn.dataset.label;
}

/** Abre el panel adecuado según el estado de la cuenta. */
export function openAccount() {
  if (!cloud.configured) return openNotConfigured();
  if (cloud.recovery) return openNewPassword();
  if (!cloud.signedIn) return openAuth('login');
  return openProfile();
}

function openNotConfigured() {
  const m = modal('Cuenta');
  m.body.append(
    h('p', {}, 'Estás jugando como ', h('strong', {}, 'invitado'), ': tus mundos y tu personaje se guardan en este navegador.'),
    h('p', { class: 'muted' }, 'Las cuentas en la nube (para jugar desde cualquier dispositivo) necesitan que el juego esté conectado a un proyecto de Supabase. Quien administra el juego debe configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (ver README, sección «Cuentas»).'),
    h('div', { class: 'row-end' }, h('button', { class: 'btn', onclick: m.close }, 'Entendido'))
  );
}

/** Iniciar sesión / crear cuenta / recuperar contraseña. */
export function openAuth(tab = 'login') {
  const m = modal(tab === 'signup' ? 'Crear cuenta' : 'Iniciar sesión');
  const tabs = h('div', { class: 'tabs' });
  const content = h('div');
  const setTitle = (t) => (m.el.querySelector('.modal-head h2').textContent = t);

  const views = {
    login() {
      setTitle('Iniciar sesión');
      const email = field('Correo electrónico', { type: 'email', autocomplete: 'email', id: 'auth-email', required: true });
      const pass = field('Contraseña', { type: 'password', autocomplete: 'current-password', id: 'auth-pass', required: true });
      const err = errorBox();
      const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Entrar');
      const form = h(
        'form',
        { class: 'auth-form' },
        email.el,
        pass.el,
        err.el,
        h('div', { class: 'row-between' }, h('button', { type: 'button', class: 'link-btn', onclick: () => show('forgot') }, '¿Olvidaste tu contraseña?'), btn)
      );
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        err.show('');
        busy(btn, true, 'Entrando…');
        const r = await cloud.signIn({ email: email.input.value, password: pass.input.value });
        busy(btn, false);
        if (r.error) return err.show(r.error);
        m.close();
        toast(`¡Hola, ${cloud.displayName()}! Tus partidas se guardan en la nube.`, 'ok', 3200);
        offerImport();
      });
      setTimeout(() => email.input.focus(), 40);
      return form;
    },
    signup() {
      setTitle('Crear cuenta');
      const user = field('Nombre de usuario', { autocomplete: 'username', id: 'auth-user', maxlength: 20, placeholder: 'letras, números y _', required: true });
      const email = field('Correo electrónico', { type: 'email', autocomplete: 'email', id: 'auth-email2', required: true });
      const pass = field('Contraseña', { type: 'password', autocomplete: 'new-password', id: 'auth-pass2', required: true, placeholder: 'mínimo 8, con letras y números' });
      const pass2 = field('Repite la contraseña', { type: 'password', autocomplete: 'new-password', id: 'auth-pass3', required: true });
      const err = errorBox();
      const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Crear cuenta');
      const form = h('form', { class: 'auth-form' }, user.el, email.el, pass.el, pass2.el, err.el, h('p', { class: 'muted small' }, 'Tu correo sólo se usa para iniciar sesión y recuperar la contraseña.'), h('div', { class: 'row-end' }, btn));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        err.show('');
        if (pass.input.value !== pass2.input.value) return err.show('Las contraseñas no coinciden.');
        busy(btn, true, 'Creando…');
        const r = await cloud.signUp({ email: email.input.value, password: pass.input.value, username: user.input.value });
        busy(btn, false);
        if (r.error) return err.show(r.error);
        if (r.needsConfirmation) {
          content.innerHTML = '';
          content.append(
            h('div', { class: 'empty' }, icon('chat', 28), h('h3', {}, 'Revisa tu correo'), h('p', {}, `Te enviamos un enlace a ${email.input.value} para confirmar la cuenta. Después vuelve aquí e inicia sesión.`), h('button', { class: 'btn', onclick: () => show('login') }, 'Ir a iniciar sesión'))
          );
        } else {
          m.close();
          toast('¡Cuenta creada! Ya estás dentro.', 'ok');
          offerImport();
        }
      });
      setTimeout(() => user.input.focus(), 40);
      return form;
    },
    forgot() {
      setTitle('Recuperar contraseña');
      const email = field('Correo electrónico de tu cuenta', { type: 'email', autocomplete: 'email', id: 'auth-email3', required: true });
      const err = errorBox();
      const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Enviar enlace');
      const form = h('form', { class: 'auth-form' }, h('p', { class: 'muted' }, 'Te enviaremos un enlace para elegir una contraseña nueva.'), email.el, err.el, h('div', { class: 'row-between' }, h('button', { type: 'button', class: 'link-btn', onclick: () => show('login') }, 'Volver'), btn));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        busy(btn, true, 'Enviando…');
        const r = await cloud.sendPasswordReset(email.input.value);
        busy(btn, false);
        if (r.error) return err.show(r.error);
        content.innerHTML = '';
        content.append(h('div', { class: 'empty' }, h('h3', {}, 'Enlace enviado'), h('p', {}, 'Si existe una cuenta con ese correo, recibirás el enlace en unos minutos. Ábrelo en este navegador.'), h('button', { class: 'btn', onclick: () => show('login') }, 'Volver')));
      });
      return form;
    },
  };
  const show = (v) => {
    tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.v === v));
    tabs.hidden = v === 'forgot';
    content.innerHTML = '';
    content.append(views[v]());
  };
  for (const [v, label] of [
    ['login', 'Iniciar sesión'],
    ['signup', 'Crear cuenta'],
  ])
    tabs.append(h('button', { class: 'tab', 'data-v': v, onclick: () => show(v) }, label));
  m.body.append(tabs, content, h('p', { class: 'muted small center guest-note' }, 'También puedes cerrar esta ventana y seguir jugando como invitado.'));
  show(tab);
  return m;
}

/** Tras iniciar sesión, ofrecer subir los mundos del modo invitado. */
function offerImport() {
  const n = guestWorldCount();
  if (!n) return;
  const m = modal('Mundos de invitado');
  m.body.append(
    h('p', {}, `Tienes ${n} ${n === 1 ? 'mundo guardado' : 'mundos guardados'} como invitado en este dispositivo. ¿Quieres pasarlos a tu cuenta para tenerlos en la nube?`),
    h(
      'div',
      { class: 'row-end' },
      h('button', { class: 'btn ghost', onclick: m.close }, 'Ahora no'),
      h(
        'button',
        {
          class: 'btn primary',
          onclick: () => {
            const k = importGuestData();
            m.close();
            toast(`${k} ${k === 1 ? 'mundo importado' : 'mundos importados'}. Subiendo a la nube…`, 'ok');
            cloud.syncNow();
          },
        },
        'Pasar a mi cuenta'
      )
    )
  );
}

/** Nueva contraseña tras abrir el enlace de recuperación. */
export function openNewPassword() {
  const m = modal('Elige una contraseña nueva');
  const pass = field('Contraseña nueva', { type: 'password', autocomplete: 'new-password', id: 'np1', required: true });
  const pass2 = field('Repítela', { type: 'password', autocomplete: 'new-password', id: 'np2', required: true });
  const err = errorBox();
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Guardar contraseña');
  const form = h('form', { class: 'auth-form' }, pass.el, pass2.el, err.el, h('div', { class: 'row-end' }, btn));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (pass.input.value !== pass2.input.value) return err.show('Las contraseñas no coinciden.');
    busy(btn, true, 'Guardando…');
    const r = await cloud.updatePassword(pass.input.value);
    busy(btn, false);
    if (r.error) return err.show(r.error);
    m.close();
    toast('Contraseña actualizada.', 'ok');
  });
  m.body.append(form);
  return m;
}

/** Panel de la cuenta con sesión iniciada. */
export function openProfile() {
  const m = modal('Mi cuenta', { medium: true });
  const render = () => {
    m.body.innerHTML = '';
    const p = cloud.profile || {};
    const status = h('div', { class: 'sync-row' }, h('span', { class: 'sync-dot', 'data-s': cloud.status }), h('span', {}, STATUS_LABEL[cloud.status] || ''), cloud.lastSync ? h('span', { class: 'muted small' }, ` · última vez ${new Date(cloud.lastSync).toLocaleTimeString()}`) : null);
    const syncBtn = h('button', { class: 'btn ghost', onclick: async () => (await cloud.syncNow(), render()) }, icon('rotate', 16), 'Sincronizar ahora');
    const display = field('Nombre visible', { value: p.display_name || '', maxlength: 40, id: 'acc-display' });
    const saveName = h(
      'button',
      {
        class: 'btn',
        onclick: async () => {
          const r = await cloud.updateDisplayName(display.input.value);
          toast(r.error || 'Nombre actualizado', r.error ? 'warn' : 'ok');
          render();
        },
      },
      'Guardar'
    );
    const newPass = field('Contraseña nueva', { type: 'password', autocomplete: 'new-password', id: 'acc-pass' });
    const passBtn = h(
      'button',
      {
        class: 'btn',
        onclick: async () => {
          const v = validatePassword(newPass.input.value);
          if (v) return toast(v, 'warn', 3200);
          const r = await cloud.updatePassword(newPass.input.value);
          toast(r.error || 'Contraseña actualizada', r.error ? 'warn' : 'ok');
          newPass.input.value = '';
        },
      },
      'Cambiar'
    );
    const guestN = guestWorldCount();
    m.body.append(
      h('div', { class: 'profile-head' }, h('div', { class: 'avatar' }, (p.username || '?').slice(0, 1).toUpperCase()), h('div', {}, h('div', { class: 'p-name' }, p.display_name || p.username || ''), h('div', { class: 'muted small' }, `@${p.username || '…'} · ${cloud.user?.email || ''}`))),
      h('section', { class: 'ed-section' }, h('h4', {}, 'Guardado en la nube'), h('div', { class: 'row-between' }, status, syncBtn), h('p', { class: 'muted small' }, `${listWorlds().length} mundo(s) en tu cuenta. Se guardan solos mientras juegas; si pierdes la conexión, se suben al volver.`), guestN ? h('button', { class: 'btn', onclick: () => (importGuestData(), cloud.syncNow(), render()) }, `Pasar ${guestN} mundo(s) de invitado a mi cuenta`) : null),
      h('section', { class: 'ed-section' }, h('h4', {}, 'Perfil'), h('div', { class: 'inline-form' }, display.el, saveName)),
      h('section', { class: 'ed-section' }, h('h4', {}, 'Seguridad'), h('div', { class: 'inline-form' }, newPass.el, passBtn)),
      h(
        'div',
        { class: 'row-between' },
        h('button', { class: 'btn danger', onclick: () => confirmDelete(m) }, icon('trash', 16), 'Eliminar cuenta'),
        h(
          'button',
          {
            class: 'btn primary',
            onclick: async () => {
              await cloud.signOut();
              m.close();
              toast('Sesión cerrada. Ahora juegas como invitado.', 'info');
            },
          },
          icon('door', 16),
          'Cerrar sesión'
        )
      )
    );
  };
  render();
  const off = cloud.onChange(() => (m.el.isConnected ? render() : off()));
  return m;
}

function confirmDelete(parent) {
  const m = modal('Eliminar cuenta');
  const name = cloud.profile?.username || '';
  const input = h('input', { class: 'input', id: 'del-confirm', placeholder: name });
  const err = errorBox();
  const btn = h('button', { class: 'btn danger', disabled: true }, 'Eliminar para siempre');
  input.addEventListener('input', () => (btn.disabled = input.value.trim() !== name));
  btn.addEventListener('click', async () => {
    busy(btn, true, 'Eliminando…');
    const r = await cloud.deleteAccount();
    busy(btn, false);
    if (r.error) return err.show(r.error);
    m.close();
    parent.close();
    toast('Tu cuenta y todos sus datos se han eliminado.', 'info', 3500);
  });
  m.body.append(
    h('p', {}, 'Se borrarán tu perfil, tu personaje y todos tus mundos de la nube. Esto no se puede deshacer.'),
    h('label', { class: 'field' }, `Escribe tu nombre de usuario (${name}) para confirmar`, input),
    err.el,
    h('div', { class: 'row-end' }, h('button', { class: 'btn ghost', onclick: m.close }, 'Cancelar'), btn)
  );
}
