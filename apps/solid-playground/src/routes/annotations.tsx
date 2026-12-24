import { createFileRoute } from '@tanstack/solid-router';
import { AnalysisWorkspace } from '../AnalysisWorkspace.js';

export const Route = createFileRoute('/annotations')({
  component: () => <AnalysisWorkspace annotatedSample />,
});
