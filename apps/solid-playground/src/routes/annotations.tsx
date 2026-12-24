import { createFileRoute } from '@tanstack/solid-router';
import { AnalysisWorkspace } from '../analysis/AnalysisWorkspace.js';

export const Route = createFileRoute('/annotations')({
  component: () => <AnalysisWorkspace annotatedSample />,
});
