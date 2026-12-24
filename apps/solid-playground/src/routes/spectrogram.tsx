import { createFileRoute } from '@tanstack/solid-router';
import { StandalonePlayer } from '../StandalonePlayer.js';

export const Route = createFileRoute('/spectrogram')({
  component: () => <StandalonePlayer kind="spectrogram" />,
});
