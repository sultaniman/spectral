/** Connect React plot navigation controls to the shared controller. */
import { Button, useSpectralSelector, useSpectralController } from '@spectral/react';
import {
  canPanWorkspace,
  sameSelection,
  selectNavigation,
} from '@spectral/playground-shared/workspace';
import toolbarStyles from '@spectral/playground-shared/toolbar.module.css';

/** Render viewport navigation controls for the current workspace. */
export function PlotNavigation(props: {
  className?: string;
  frequency?: boolean;
  panMode: boolean;
  onPanModeChange: (enabled: boolean) => void;
}) {
  const controller = useSpectralController();
  const snapshot = useSpectralSelector(selectNavigation, sameSelection);
  const timeRange = () => snapshot.timeRange;
  const canPan = (direction: 'left' | 'right' | 'up' | 'down') =>
    canPanWorkspace(snapshot, direction);

  return (
    <div
      className={`toolbar-navigation ${toolbarStyles.toolbarNavigation}${props.className ? ` ${props.className}` : ''}`}
      aria-label="Timeline navigation"
    >
      <div className={`tool-group ${toolbarStyles.toolGroup}`}>
        <Button
          className={`icon-button ${toolbarStyles.iconButton}`}
          data-spectral-icon-only=""
          aria-label="Zoom out"
          title="Zoom out"
          disabled={!timeRange()}
          onClick={() => controller.zoomTime({ factor: 0.5 })}
        >
          <span
            className="icon icon-minus"
            data-spectral-part="icon"
            aria-hidden="true"
          />
        </Button>
        <Button
          className={`icon-button ${toolbarStyles.iconButton}`}
          data-spectral-icon-only=""
          aria-label="Zoom in"
          title="Zoom in"
          disabled={!timeRange()}
          onClick={() => controller.zoomTime({ factor: 2 })}
        >
          <span className="icon icon-plus" data-spectral-part="icon" aria-hidden="true" />
        </Button>
      </div>
      <Button
        className={`fit-button ${toolbarStyles.fitButton}`}
        aria-label="Pan tool"
        aria-pressed={props.panMode}
        title="Pan by dragging the plot"
        disabled={!timeRange()}
        onClick={() => props.onPanModeChange(!props.panMode)}
      >
        Pan
      </Button>
      <div className={`tool-group ${toolbarStyles.toolGroup}`}>
        <Button
          className={`icon-button ${toolbarStyles.iconButton}`}
          data-spectral-icon-only=""
          aria-label="Pan left"
          title="Pan left"
          disabled={!canPan('left')}
          onClick={() => controller.panTime(-0.5)}
        >
          <span className="icon icon-left" data-spectral-part="icon" aria-hidden="true" />
        </Button>
        <Button
          className={`icon-button ${toolbarStyles.iconButton}`}
          data-spectral-icon-only=""
          aria-label="Pan right"
          title="Pan right"
          disabled={!canPan('right')}
          onClick={() => controller.panTime(0.5)}
        >
          <span
            className="icon icon-right"
            data-spectral-part="icon"
            aria-hidden="true"
          />
        </Button>
        {props.frequency && (
          <>
            <Button
              className={`icon-button ${toolbarStyles.iconButton}`}
              data-spectral-icon-only=""
              aria-label="Pan up"
              title="Pan to higher frequencies"
              disabled={!canPan('up')}
              onClick={() => controller.pan({ frequency: 0.5 })}
            >
              <span
                className="icon icon-left icon-up"
                data-spectral-part="icon"
                aria-hidden="true"
              />
            </Button>
            <Button
              className={`icon-button ${toolbarStyles.iconButton}`}
              data-spectral-icon-only=""
              aria-label="Pan down"
              title="Pan to lower frequencies"
              disabled={!canPan('down')}
              onClick={() => controller.pan({ frequency: -0.5 })}
            >
              <span
                className="icon icon-left icon-down"
                data-spectral-part="icon"
                aria-hidden="true"
              />
            </Button>
          </>
        )}
      </div>
      <Button
        className={`fit-button ${toolbarStyles.fitButton}`}
        aria-label="Zoom to selection"
        title="Zoom to selection"
        disabled={
          !snapshot.selections.length || !timeRange() || !!snapshot.selectionPreview
        }
        onClick={() => controller.fitSelection()}
      >
        Zoom selection
      </Button>
      <Button
        className={`fit-button ${toolbarStyles.fitButton}`}
        aria-label="Fit view"
        disabled={!timeRange()}
        onClick={() => controller.resetViewport()}
      >
        <span className="icon icon-fit" aria-hidden="true" /> Fit
      </Button>
    </div>
  );
}
