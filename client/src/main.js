import Phaser from 'phaser';
import '@fontsource/pixelify-sans/400.css';
import '@fontsource/pixelify-sans/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import './styles/main.css';
import { BootScene } from './scenes/BootScene.js';
import { WorldScene } from './scenes/WorldScene.js';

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
  input: { mouse: { preventDefaultWheel: true } },
  scene: [BootScene, WorldScene],
});

// Acceso de depuración desde la consola del navegador
window.__vida = game;
