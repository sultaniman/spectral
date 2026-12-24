import { createFileRoute } from '@tanstack/react-router';
import { AnalysisWorkspace } from '../AnalysisWorkspace.js';

export const Route = createFileRoute('/annotations')({
  component: () => <AnalysisWorkspace annotatedSample />,
});
