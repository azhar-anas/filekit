import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { resolveToolByPathname, type ToolMeta } from '../../types/tools';
import { Dropzone } from '../ui/Dropzone';
import { ToolIcon, UploadIcon } from '../icons/ToolIcons';

interface ToolWorkspaceProps {
  tool: ToolMeta;
  hasFiles: boolean;
  accept: string;
  multiple?: boolean;
  selectLabel: string;
  dropHelper: string;
  formats: string[];
  onFilesAdded: (files: FileList | File[]) => void;
  stage: ReactNode;
  inspectorTitle: string;
  inspectorSubtitle: string;
  inspectorBody: ReactNode;
  inspectorFooter: ReactNode;
}

export function ToolWorkspace({
  tool,
  hasFiles,
  accept,
  multiple = true,
  selectLabel,
  dropHelper,
  formats,
  onFilesAdded,
  stage,
  inspectorTitle,
  inspectorSubtitle,
  inspectorBody,
  inspectorFooter,
}: ToolWorkspaceProps) {
  const location = useLocation();
  const isActive = resolveToolByPathname(location.pathname)?.id === tool.id;
  const [globalDrag, setGlobalDrag] = useState(false);
  const dragDepthRef = useRef(0);
  const globalDragRef = useRef(false);

  const clearGlobalDrag = useCallback(() => {
    dragDepthRef.current = 0;
    if (globalDragRef.current) {
      globalDragRef.current = false;
      setGlobalDrag(false);
    }
  }, []);

  const handleDropzoneFiles = useCallback(
    (files: FileList | File[]) => {
      clearGlobalDrag();
      onFilesAdded(files);
    },
    [clearGlobalDrag, onFilesAdded],
  );

  useEffect(() => {
    if (!isActive) {
      clearGlobalDrag();
      return;
    }

    const onDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      if (!globalDragRef.current) {
        globalDragRef.current = true;
        setGlobalDrag(true);
      }
    };

    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
    };

    const onDragLeave = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      // relatedTarget is null (or target is window/document) when the pointer leaves the viewport.
      const leftViewport =
        ('relatedTarget' in e && e.relatedTarget === null) ||
        e.target === e.currentTarget ||
        e.target === document;
      if (dragDepthRef.current === 0 || leftViewport) {
        clearGlobalDrag();
      }
    };

    // Capture-phase drop always clears the overlay even when a child Dropzone stops propagation.
    const onDropCapture = () => {
      clearGlobalDrag();
    };

    const onDrop = (e: DragEvent) => {
      clearGlobalDrag();
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      onFilesAdded(e.dataTransfer.files);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearGlobalDrag();
    };

    // Browsers suppress pointermove/mousedown during an active OS file drag; firing means drag ended.
    const onPointerResume = () => {
      if (globalDragRef.current) clearGlobalDrag();
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDropCapture, true);
    window.addEventListener('drop', onDrop);
    window.addEventListener('dragend', clearGlobalDrag);
    window.addEventListener('blur', clearGlobalDrag);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointermove', onPointerResume, { passive: true });
    window.addEventListener('mousedown', onPointerResume, { passive: true });
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDropCapture, true);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('dragend', clearGlobalDrag);
      window.removeEventListener('blur', clearGlobalDrag);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointermove', onPointerResume);
      window.removeEventListener('mousedown', onPointerResume);
    };
  }, [clearGlobalDrag, isActive, onFilesAdded]);

  const isPdf = tool.category === 'pdf';

  return (
    <div className="flex-1 w-full flex flex-col">
      {globalDrag && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 pointer-events-none">
          <div className="rounded-xl bg-[var(--bg-surface)] border-2 border-dashed border-[var(--accent)] shadow-lg px-8 py-7 text-center max-w-md w-full">
            <div className="w-12 h-12 mx-auto mb-3 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-soft-text)] flex items-center justify-center">
              <UploadIcon className="w-6 h-6" />
            </div>
            <p className="font-display text-base font-bold text-[var(--ink-primary)]">
              Drop files for {tool.name}
            </p>
            <p className="text-xs text-[var(--ink-secondary)] mt-1">
              Files stay in your browser memory and are never uploaded.
            </p>
          </div>
        </div>
      )}

      {!hasFiles ? (
        <section className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-16 flex flex-col items-center justify-center text-center">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4 ${
              isPdf
                ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-text)]'
                : 'bg-[var(--photo-soft)] text-[var(--photo-soft-text)]'
            }`}
          >
            <ToolIcon id={tool.id} className="w-6 h-6" />
          </div>
          <h1
            className="font-display font-extrabold tracking-tight text-[var(--ink-primary)]"
            style={{ fontSize: 'clamp(1.5rem, 2.4vw, 2rem)' }}
          >
            {tool.name}
          </h1>
          <p className="text-sm sm:text-base text-[var(--ink-secondary)] mt-2 max-w-xl leading-relaxed">
            {tool.summary}
          </p>
          <div className="mt-8 w-full">
            <Dropzone
              accept={accept}
              multiple={multiple}
              buttonLabel={selectLabel}
              helperText={dropHelper}
              formats={formats}
              onFiles={handleDropzoneFiles}
            />
          </div>
        </section>
      ) : (
        <div className="flex-1 w-full flex flex-col lg:flex-row">
          <section className="flex-1 min-w-0 p-4 sm:p-6 lg:px-8 xl:px-10 2xl:px-12 lg:py-8 space-y-5">{stage}</section>

          <aside className="w-full lg:w-[360px] xl:w-[388px] shrink-0 bg-[var(--bg-surface)] border-t lg:border-t-0 lg:border-l border-[var(--border-hairline)] flex flex-col lg:sticky lg:top-[72px] lg:h-[calc(100dvh-72px)]">
            <div className="p-5 border-b border-[var(--border-hairline)]">
              <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
                {inspectorTitle}
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5">{inspectorSubtitle}</p>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-5">{inspectorBody}</div>
            <div className="p-4 sm:p-5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {inspectorFooter}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
