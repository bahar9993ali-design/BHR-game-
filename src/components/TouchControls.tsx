import { ChevronLeft, ChevronRight, Gauge, Octagon } from 'lucide-react';
import { useCallback, type PointerEvent } from 'react';
import { type ControlsState } from '../game/types';

interface TouchControlsProps {
  controls: ControlsState;
  onControlChange: (key: keyof ControlsState, pressed: boolean) => void;
}

export function TouchControls({ controls, onControlChange }: TouchControlsProps) {
  const bindHold = useCallback(
    (key: keyof ControlsState) => ({
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture unavailable
        }
        onControlChange(key, true);
      },
      onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        onControlChange(key, false);
      },
      onPointerCancel: (e: PointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        onControlChange(key, false);
      },
    }),
    [onControlChange],
  );

  const btnBase =
    'touch-none select-none flex flex-col items-center justify-center rounded-2xl border font-display font-bold tracking-wider transition-transform active:scale-95 cursor-pointer';

  return (
    <div className="fixed inset-x-0 bottom-0 z-20 pointer-events-none px-4 pb-5 flex items-end justify-between gap-4">
      {/* Steering Pad (Left Thumb) */}
      <div className="flex items-center gap-3 pointer-events-auto">
        <button
          type="button"
          aria-label="Steer Left"
          {...bindHold('left')}
          className={`${btnBase} w-[72px] h-[72px] sm:w-[80px] sm:h-[80px] ${
            controls.left
              ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-lg'
              : 'bg-[#12161c]/80 text-white border-white/22 hover:bg-[#1a2029]/90'
          }`}
        >
          <ChevronLeft className="w-9 h-9 stroke-[2.5]" />
          <span className="text-[10px] -mt-1">LEFT</span>
        </button>

        <button
          type="button"
          aria-label="Steer Right"
          {...bindHold('right')}
          className={`${btnBase} w-[72px] h-[72px] sm:w-[80px] sm:h-[80px] ${
            controls.right
              ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-lg'
              : 'bg-[#12161c]/80 text-white border-white/22 hover:bg-[#1a2029]/90'
          }`}
        >
          <ChevronRight className="w-9 h-9 stroke-[2.5]" />
          <span className="text-[10px] -mt-1">RIGHT</span>
        </button>
      </div>

      {/* Pedals (Right Thumb) */}
      <div className="flex items-end gap-3 pointer-events-auto">
        <button
          type="button"
          aria-label="Brake"
          {...bindHold('brake')}
          className={`${btnBase} w-[70px] h-[70px] sm:w-[78px] sm:h-[78px] ${
            controls.brake
              ? 'bg-red-500 text-white border-red-300 shadow-lg'
              : 'bg-[#1a1416]/82 text-red-200 border-red-400/35 hover:bg-[#2a1a1e]/90'
          }`}
        >
          <Octagon className="w-6 h-6 mb-0.5 stroke-[2.2]" />
          <span className="text-[11px]">BRAKE</span>
        </button>

        <button
          type="button"
          aria-label="Race"
          {...bindHold('gas')}
          className={`${btnBase} w-[80px] h-[86px] sm:w-[90px] sm:h-[96px] ${
            controls.gas
              ? 'bg-amber-500 text-slate-950 border-amber-200 shadow-lg'
              : 'bg-[#171d18]/84 text-amber-200 border-amber-400/45 hover:bg-[#1f2920]/90'
          }`}
        >
          <Gauge className="w-7 h-7 mb-1 stroke-[2.2]" />
          <span className="text-xs">RACE</span>
        </button>
      </div>
    </div>
  );
}
