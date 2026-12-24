/** Mount the Solid playground with its generated route tree. */
import { RouterProvider, createRouter } from '@tanstack/solid-router';
import { render } from '@solidjs/web';
import { routeTree } from './routeTree.gen.js';
import '@spectrals/solid/styles.css';
import '@spectrals/playground-shared/playground.css';

const router = createRouter({ routeTree, trailingSlash: 'never' });

declare module '@tanstack/solid-router' {
  interface Register {
    router: typeof router;
  }
}

const dispose = render(
  () => <RouterProvider router={router} />,
  document.getElementById('root')!,
);

if (import.meta.hot) import.meta.hot.dispose(dispose);
