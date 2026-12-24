import { createMemo, Show } from 'solid-js';
import type { AnalysisState } from '@spectrals/controller';
import { analysisStatus } from '@spectrals/playground-shared/workspace';

interface AnalysisIndicatorProps {
  analysis: AnalysisState;
  opening: boolean;
  testId?: string;
}

/** Present source opening and analysis progress as a status message. */
export function AnalysisIndicator(props: AnalysisIndicatorProps) {
  const status = createMemo(() => analysisStatus(props.analysis, props.opening));

  return (
    <span
      class="analysis-indicator"
      data-testid={props.testId ?? 'analysis-indicator'}
      data-status={status().status}
      role="status"
    >
      <i aria-hidden="true" />
      {status().label}
      <Show when={status().progress !== undefined}>
        <span class="analysis-progress" aria-hidden="true">
          {status().progress}%
        </span>
      </Show>
    </span>
  );
}
