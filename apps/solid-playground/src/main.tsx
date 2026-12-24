/** Build lazy routes and mount the Solid studio shell. */
import { createRouter, useNavigate, type RouteDefinition } from '@solidjs/router';
import { lazy, type Component } from 'solid-js';
import { render } from '@solidjs/web';
import standaloneStyles from '@spectral/playground-shared/standalone.module.css';
import { StudioLayout } from './studio-layout.js';
import '@spectral/solid/styles.css';
import '@spectral/playground-shared/playground.css';

const pages = import.meta.glob<{ default: Component }>('./routes/*.tsx');
const routes: RouteDefinition[] = Object.entries(pages).map(([file, load]) => {
  const name = file.slice('./routes/'.length, -'.tsx'.length);
  return { path: name === 'index' ? '/' : `/${name}`, component: lazy(load) };
});

function PlayerRedirect() {
  const navigate = useNavigate();
  navigate('/player', { replace: true });
  return null;
}

routes.push(
  { path: '/player.html', component: PlayerRedirect },
  {
    path: '*',
    component: () => (
      <div class={`${standaloneStyles.content} player-demo-content`}>
        <h1>Page not found</h1>
        <a href="/">Return to analysis</a>
      </div>
    ),
  },
);

const Router = createRouter({ routes });
const dispose = render(
  () => <Router>{(props) => <StudioLayout>{props.children}</StudioLayout>}</Router>,
  document.getElementById('root')!,
);

if (import.meta.hot) import.meta.hot.dispose(dispose);
