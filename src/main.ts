import './ui/style.css';
import { mount } from './ui/app';
import { registerServiceWorker } from './pwa/register';

const app = document.getElementById('app');
if (app) mount(app);

// Hors ligne et installation : seulement en production, et seulement en http(s)
// (le fichier unique ouvert en file:// n'en a pas besoin).
if (import.meta.env.PROD) registerServiceWorker();
