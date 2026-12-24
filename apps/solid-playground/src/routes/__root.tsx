import { createRootRoute, Link } from '@tanstack/solid-router';
import styles from '@spectrals/playground-shared/standalone.module.css';
import { StudioLayout } from '../studio/StudioLayout.js';

function NotFound() {
  return (
    <section class={styles.content}>
      <h2>Page not found</h2>
      <Link to="/">Back to analysis</Link>
    </section>
  );
}

export const Route = createRootRoute({
  component: StudioLayout,
  notFoundComponent: NotFound,
});
