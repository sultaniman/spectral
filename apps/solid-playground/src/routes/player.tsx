/** Route the standalone waveform player demonstration. */
import { StandalonePlayer } from '../StandalonePlayer.js';

/** Render the waveform-only player route. */
export default function PlayerPage() {
  return <StandalonePlayer kind="waveform" />;
}
