import { h, uiRoot } from './dom.js';

class LoadingScreen {
  show(text) {
    if (this.el) return;
    this.bar = h('div', { class: 'load-fill' });
    this.label = h('div', { class: 'load-label' }, text);
    this.el = h(
      'div',
      { class: 'loading' },
      h('div', { class: 'logo small' }, h('span', { class: 'logo-a' }, 'VIDA'), h('span', { class: 'logo-b' }, 'EXTRAÑA')),
      h('div', { class: 'load-bar' }, this.bar),
      this.label
    );
    uiRoot().append(this.el);
  }
  progress(p, text) {
    if (!this.el) return;
    this.bar.style.width = Math.round(p * 100) + '%';
    if (text) this.label.textContent = `${text} ${Math.round(p * 100)}%`;
  }
  error(text) {
    this.show('');
    this.label.textContent = text;
    this.label.classList.add('error');
  }
  hide() {
    if (!this.el) return;
    const el = this.el;
    this.el = null;
    el.classList.add('fade-out');
    setTimeout(() => el.remove(), 600);
  }
}

export const loading = new LoadingScreen();
