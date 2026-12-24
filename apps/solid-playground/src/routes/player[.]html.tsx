import { createFileRoute, redirect } from '@tanstack/solid-router';

export const Route = createFileRoute('/player.html')({
  beforeLoad: () => {
    throw redirect({ to: '/player', replace: true });
  },
});
