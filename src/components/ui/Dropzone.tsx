import { useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent } from 'react';
import { PlusIcon } from '../icons/ToolIcons';

interface DropzoneProps {
  accept: string;
  multiple?: boolean;
  buttonLabel: string;
  helperText: string;
  formats: string[];
  onFiles: (files: FileList | File[]) => void;
}

export function Dropzone({
  accept,
  multiple = true,
  buttonLabel,
  helperText,
  formats,
  onFiles,
}: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const openPicker = () => inputRef.current?.click();

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPicker();
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = () => {
    setDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      onFiles(e.dataTransfer.files);
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            onFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />
      <div
        role="button"
        tabIndex={0}
        onClick={openPicker}
        onKeyDown={handleKeyDown}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`w-full rounded-xl border-2 border-dashed p-8 sm:p-12 text-center cursor-pointer transition-colors duration-150 ${
          dragging
            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
            : 'border-[var(--border-control)] bg-[var(--bg-surface)] hover:border-[var(--accent)]'
        }`}
      >
        <span className="inline-flex items-center justify-center gap-2 min-h-[48px] px-7 py-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm sm:text-base transition-colors">
          <PlusIcon className="w-5 h-5" />
          {buttonLabel}
        </span>
        <p className="text-sm text-[var(--ink-secondary)] mt-4">{helperText}</p>
        {formats.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5">
            {formats.map((fmt) => (
              <span
                key={fmt}
                className="px-2.5 py-1 rounded-md bg-[var(--bg-subtle)] text-[var(--ink-primary)] text-xs font-semibold"
              >
                {fmt}
              </span>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
