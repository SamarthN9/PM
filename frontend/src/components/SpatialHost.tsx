import React, { useState } from 'react';
import { LiveSpatialScene } from './LiveSpatialScene';

interface SpatialHostProps {
  children: React.ReactNode;
}

export function SpatialHost({ children }: SpatialHostProps) {
  const [motionPaused, setMotionPaused] = useState(false);

  return (
    <>
      <LiveSpatialScene paused={motionPaused} />
      {children}
      <aside className="spatial-hud" aria-label="3D backdrop controls">
        <button
          type="button"
          className="btn btn-ghost"
          data-testid="toggle-3d-motion"
          onClick={() => setMotionPaused((prev) => !prev)}
        >
          {motionPaused ? 'Play 3D backdrop' : 'Pause 3D backdrop'}
        </button>
      </aside>
    </>
  );
}
