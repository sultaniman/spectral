import { createFileRoute } from '@tanstack/react-router';
import { StandalonePlayer } from '../StandalonePlayer.js';

export const Route = createFileRoute('/spectrogram')({
  component: () => <StandalonePlayer kind="spectrogram" />,
});
