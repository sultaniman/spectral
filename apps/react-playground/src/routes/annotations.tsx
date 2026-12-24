import { createFileRoute } from '@tanstack/react-router';
import { AnalysisWorkspace } from '../analysis/AnalysisWorkspace.js';

export const Route = createFileRoute('/annotations')({
  component: () => <AnalysisWorkspace annotatedSample />,
});
