import type { AnalysisState } from '@spectrals/controller';
import { analysisStatus } from '@spectrals/playground-shared/workspace';

interface AnalysisIndicatorProps {
  analysis: AnalysisState;
  opening: boolean;
  testId?: string;
}

/** Present source opening and analysis progress as a status message. */
export function AnalysisIndicator({
  analysis,
  opening,
  testId = 'analysis-indicator',
}: AnalysisIndicatorProps) {
  const status = analysisStatus(analysis, opening);

  return (
    <span
      className="analysis-indicator"
      data-testid={testId}
      data-status={status.status}
      role="status"
    >
      <i aria-hidden="true" />
      {status.label}
      {status.progress !== undefined && (
        <span className="analysis-progress" aria-hidden="true">
          {status.progress}%
        </span>
      )}
    </span>
  );
}
