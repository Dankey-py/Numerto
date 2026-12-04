import '@fontsource-variable/inter-tight';
import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';

const app = mount(App, { target: document.getElementById('app')! });
export default app;

// Dev only: expose the session for debugging in the console.
if (import.meta.env.DEV) {
  import('./lib/session.svelte').then(({ session }) => ((window as any).__numerto = session));
}
