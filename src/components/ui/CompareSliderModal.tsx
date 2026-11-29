import { useRef, useState } from 'react';
import { calcSavings, formatBytes } from '../../lib/format';
import { Button } from './Button';
import { Modal } from './Modal';

interface CompareSliderModalProps {
  open: boolean;
  filename: string;
  beforeUrl: string;
  afterUrl: string;
  beforeSize: number;
  afterSize: number;
  onClose: () => void;
  onDownload: () => void;
}

export function CompareSliderModal({
  open,
  filename,
  beforeUrl,
  afterUrl,
  beforeSize,
  afterSize,
  onClose,
  onDownload,
}: CompareSliderModalProps) {
  const [splitPct, setSplitPct] = useState(50);
  const stageRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const updateFromClientX = (clientX: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(2, Math.min(98, pct)));
  };

  const savings = calcSavings(beforeSize, afterSize);

  return (
    <Modal
      open={open}
      title={`Compare: ${filename}`}
      subtitle="Drag the divider or use Left/Right arrow keys to inspect quality"
      onClose={onClose}
      footer={
        <>
          <span className="text-xs font-bold text-[var(--success)] bg-[var(--success-bg)] border border-[var(--success-border)] px-3 py-1.5 rounded-md tabular-nums">
            {formatBytes(beforeSize)} to {formatBytes(afterSize)} ({savings > 0 ? `-${savings}%` : 'No change'})
          </span>
          <Button variant="primary" size="sm" onClick={onDownload}>
            Download Compressed
          </Button>
        </>
      }
    >
      <div
        ref={stageRef}
        role="slider"
        tabIndex={0}
        aria-label="Before and after split position"
        aria-valuemin={2}
        aria-valuemax={98}
        aria-valuenow={Math.round(splitPct)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setSplitPct((p) => Math.max(2, p - 4));
          if (e.key === 'ArrowRight') setSplitPct((p) => Math.min(98, p + 4));
        }}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) updateFromClientX(e.clientX);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        className="relative w-full h-[54dvh] sm:h-[60dvh] rounded-xl overflow-hidden bg-checkerboard border border-[var(--border-hairline)] select-none cursor-ew-resize touch-none"
      >
        <img
          src={afterUrl}
          alt="Compressed result"
          className="absolute inset-0 w-full h-full object-contain pointer-events-none"
        />
        <div
          className="absolute inset-0 overflow-hidden pointer-events-none"
          style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
        >
          <img
            src={beforeUrl}
            alt="Original image"
            className="absolute inset-0 w-full h-full object-contain pointer-events-none"
          />
        </div>
        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-black/80 text-white text-xs font-semibold tabular-nums pointer-events-none">
          Original: {formatBytes(beforeSize)}
        </span>
        <span className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-[#047857] text-white text-xs font-semibold tabular-nums pointer-events-none">
          Compressed: {formatBytes(afterSize)}
        </span>
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-white shadow pointer-events-none"
          style={{ left: `${splitPct}%` }}
        >
          <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-9 rounded-full bg-white text-[#111827] border border-[#737b8b] shadow flex items-center justify-center text-xs font-bold">
            &lt;&gt;
          </div>
        </div>
      </div>
    </Modal>
  );
}
