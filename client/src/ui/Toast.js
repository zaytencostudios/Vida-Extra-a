import { h, uiRoot } from './dom.js';

let stack;
export function toast(text, kind = 'info', ms = 2600) {
  if (!stack || !stack.isConnected) {
    stack = h('div', { class: 'toasts' });
    uiRoot().append(stack);
  }
  const t = h('div', { class: 'toast ' + kind }, text);
  stack.append(t);
  setTimeout(() => {
    t.classList.add('out');
    setTimeout(() => t.remove(), 300);
  }, ms);
}
