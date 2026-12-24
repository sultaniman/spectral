import { createFileRoute } from '@tanstack/solid-router';
import { StandalonePlayer } from '../StandalonePlayer.js';

export const Route = createFileRoute('/player')({
  component: () => <StandalonePlayer kind="waveform" />,
});
