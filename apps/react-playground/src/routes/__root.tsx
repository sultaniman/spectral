import { createRootRoute, Link } from '@tanstack/react-router';
import styles from '@spectral/playground-shared/standalone.module.css';
import { StudioLayout } from '../StudioLayout.js';

function NotFound() {
  return (
    <section className={styles.content}>
      <h2>Page not found</h2>
      <Link to="/">Back to analysis</Link>
    </section>
  );
}

export const Route = createRootRoute({
  component: StudioLayout,
  notFoundComponent: NotFound,
});
