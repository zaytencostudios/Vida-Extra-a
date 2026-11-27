import Phaser from 'phaser';
import '@fontsource/pixelify-sans/400.css';
import '@fontsource/pixelify-sans/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import './styles/main.css';
import { BootScene } from './scenes/BootScene.js';
import { WorldScene } from './scenes/WorldScene.js';
import { InteriorScene } from './scenes/InteriorScene.js';
import { isTouch } from './systems/Touch.js';

if (isTouch()) document.body.classList.add('touch');

const game = new Phaser.Game({
  type: Phaser.WEBGL,
  parent: 'game',
  backgroundColor: '#0e1324',
  pixelArt: true,
  roundPixels: false,
  antialias: false,
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  fps: { target: 60, smoothStep: true },
  input: { mouse: { preventDefaultWheel: true }, activePointers: 3 },
  scene: [BootScene, WorldScene, InteriorScene],
});

// Acceso de depuración desde la consola del navegador
window.__vida = game;
