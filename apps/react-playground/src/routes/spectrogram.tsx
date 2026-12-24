import { createFileRoute } from '@tanstack/react-router';
import { StandalonePlayer } from '../player/StandalonePlayer.js';

export const Route = createFileRoute('/spectrogram')({
  component: () => <StandalonePlayer kind="spectrogram" />,
});
