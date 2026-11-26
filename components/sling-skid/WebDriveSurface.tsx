import type { CSSProperties, PointerEvent } from 'react';

const surface: CSSProperties = {
  position: 'absolute', inset: 0, zIndex: 1, touchAction: 'none', userSelect: 'none', WebkitTouchCallout: 'none',
};

type Input = {
  begin: (id: string) => boolean;
  end: (id: string, reward?: boolean) => void;
};

export default function WebDriveSurface({ begin, end }: Input) {
  const cancel = (event: PointerEvent<HTMLDivElement>) => end(`pointer:${event.pointerId}`, false);
  return <div style={surface}
    onContextMenu={event => event.preventDefault()}
    onPointerDown={event => {
      if (event.button !== 0) return;
      event.preventDefault();
      const id = `pointer:${event.pointerId}`;
      if (!begin(id)) return;
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch (error) {
        // The contact may already have ended by the time the browser grants capture.
        end(id, false);
        if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
      }
    }}
    onPointerMove={event => {
      // A mouse's primary button can go up while another button remains pressed.
      if (event.pointerType === 'mouse' && (event.buttons & 1) === 0) end(`pointer:${event.pointerId}`);
    }}
    onPointerUp={event => end(`pointer:${event.pointerId}`)}
    onPointerCancel={cancel}
    onLostPointerCapture={cancel}
  />;
}
