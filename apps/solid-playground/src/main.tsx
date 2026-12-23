/** Build lazy routes and mount the Solid studio shell. */
import { A, Navigate, Router, type RouteDefinition } from '@solidjs/router';
import { lazy, type Component } from 'solid-js';
import { render } from 'solid-js/web';
import standaloneStyles from './standalone.module.css';
import { StudioLayout } from './studio-layout.js';
import '@spectral/solid/styles.css';
import '@spectral/playground-shared/playground.css';

const pages = import.meta.glob<{ default: Component }>('./routes/*.tsx');
const routes: RouteDefinition[] = Object.entries(pages).map(([file, load]) => {
  const name = file.slice('./routes/'.length, -'.tsx'.length);
  return { path: name === 'index' ? '/' : `/${name}`, component: lazy(load) };
});

routes.push(
  { path: '/player.html', component: () => <Navigate href="/player" /> },
  {
    path: '*',
    component: () => (
      <div class={`${standaloneStyles.content} player-demo-content`}>
        <h1>Page not found</h1>
        <A href="/">Return to analysis</A>
      </div>
    ),
  },
);

const dispose = render(
  () => <Router root={StudioLayout}>{routes}</Router>,
  document.getElementById('root')!,
);

if (import.meta.hot) import.meta.hot.dispose(dispose);
