import { createFileRoute } from '@tanstack/react-router';
import { StandalonePlayer } from '../StandalonePlayer.js';

export const Route = createFileRoute('/player')({
  component: () => <StandalonePlayer kind="waveform" />,
});
