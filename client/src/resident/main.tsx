import { render } from 'preact';
import { App } from './App';
import { registerPWA } from './pwa';
import './style.css';

registerPWA();
render(<App />, document.getElementById('app')!);
