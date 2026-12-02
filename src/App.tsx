import { Component, Suspense, lazy, useEffect, useState } from 'react';
import type { ComponentType, LazyExoticComponent, ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { Button } from './components/ui/Button';
import { ToastProvider } from './components/ui/ToastContext';
import { applyTheme, getInitialTheme, toggleTheme, type ThemeMode } from './lib/theme';
import { HomePage } from './pages/HomePage';
import { resolveToolByPathname, type ToolId } from './types/tools';

const PrivacyPage = lazy(() =>
  import('./pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
);
const TermsPage = lazy(() =>
  import('./pages/TermsPage').then((m) => ({ default: m.TermsPage })),
);

const TOOL_COMPONENTS: Record<ToolId, LazyExoticComponent<ComponentType>> = {
  compress: lazy(() =>
    import('./features/compress/CompressTool').then((m) => ({ default: m.CompressTool })),
  ),
  'merge-pdf': lazy(() =>
    import('./features/merge-pdf/MergePdfTool').then((m) => ({ default: m.MergePdfTool })),
  ),
  'split-organize': lazy(() =>
    import('./features/split-organize/SplitOrganizeTool').then((m) => ({
      default: m.SplitOrganizeTool,
    })),
  ),
  'repair-pdf': lazy(() =>
    import('./features/repair-pdf/RepairPdfTool').then((m) => ({ default: m.RepairPdfTool })),
  ),
  'scan-to-pdf': lazy(() =>
    import('./features/scan-to-pdf/ScanToPdfTool').then((m) => ({ default: m.ScanToPdfTool })),
  ),
  'watermark-pdf': lazy(() =>
    import('./features/watermark-pdf/WatermarkPdfTool').then((m) => ({
      default: m.WatermarkPdfTool,
    })),
  ),
  'sign-pdf': lazy(() =>
    import('./features/sign-pdf/SignPdfTool').then((m) => ({ default: m.SignPdfTool })),
  ),
  'crop-rotate-pdf': lazy(() =>
    import('./features/crop-rotate-pdf/CropRotatePdfTool').then((m) => ({
      default: m.CropRotatePdfTool,
    })),
  ),
  'edit-fill-pdf': lazy(() =>
    import('./features/edit-fill-pdf/EditFillPdfTool').then((m) => ({
      default: m.EditFillPdfTool,
    })),
  ),
  'pdf-to-images': lazy(() =>
    import('./features/pdf-to-images/PdfToImagesTool').then((m) => ({
      default: m.PdfToImagesTool,
    })),
  ),
  'pdf-to-excel-md': lazy(() =>
    import('./features/pdf-to-excel-md/PdfToExcelMdTool').then((m) => ({
      default: m.PdfToExcelMdTool,
    })),
  ),
  'html-to-pdf': lazy(() =>
    import('./features/html-to-pdf/HtmlToPdfTool').then((m) => ({ default: m.HtmlToPdfTool })),
  ),
  'protect-unlock-pdf': lazy(() =>
    import('./features/protect-unlock-pdf/ProtectUnlockPdfTool').then((m) => ({
      default: m.ProtectUnlockPdfTool,
    })),
  ),
  'redact-pdf': lazy(() =>
    import('./features/redact-pdf/RedactPdfTool').then((m) => ({ default: m.RedactPdfTool })),
  ),
  'compare-pdf': lazy(() =>
    import('./features/compare-pdf/ComparePdfTool').then((m) => ({ default: m.ComparePdfTool })),
  ),
  'clean-metadata': lazy(() =>
    import('./features/clean-metadata/CleanMetadataTool').then((m) => ({
      default: m.CleanMetadataTool,
    })),
  ),
  'convert-image': lazy(() =>
    import('./features/convert-image/ConvertImageTool').then((m) => ({
      default: m.ConvertImageTool,
    })),
  ),
  'images-to-pdf': lazy(() =>
    import('./features/images-to-pdf/ImagesToPdfTool').then((m) => ({
      default: m.ImagesToPdfTool,
    })),
  ),
  'html-to-image': lazy(() =>
    import('./features/html-to-image/HtmlToImageTool').then((m) => ({
      default: m.HtmlToImageTool,
    })),
  ),
  'crop-resize': lazy(() =>
    import('./features/crop-resize/CropResizeTool').then((m) => ({ default: m.CropResizeTool })),
  ),
  'photo-editor': lazy(() =>
    import('./features/photo-editor/PhotoEditorTool').then((m) => ({
      default: m.PhotoEditorTool,
    })),
  ),
  'meme-generator': lazy(() =>
    import('./features/meme-generator/MemeGeneratorTool').then((m) => ({
      default: m.MemeGeneratorTool,
    })),
  ),
  'blur-face': lazy(() =>
    import('./features/blur-face/BlurFaceTool').then((m) => ({ default: m.BlurFaceTool })),
  ),
  'protect-photo': lazy(() =>
    import('./features/protect-photo/ProtectPhotoTool').then((m) => ({
      default: m.ProtectPhotoTool,
    })),
  ),
};

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
          <h1 className="font-display text-xl font-bold text-[var(--ink-primary)]">
            Something went wrong loading this workspace
          </h1>
          <p className="text-sm text-[var(--ink-secondary)]">{this.state.error.message}</p>
          <Button
            variant="primary"
            onClick={() => {
              this.setState({ error: null });
              window.location.assign('/');
            }}
          >
            Return to Home Hub
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

function ToolLoadingState() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex-1 flex items-center justify-center p-12 text-sm font-semibold text-[var(--ink-secondary)]"
    >
      Loading tool workspace...
    </div>
  );
}

function PersistentWorkspaceRouter() {
  const location = useLocation();
  const normalizedPath =
    location.pathname.length > 1 && location.pathname.endsWith('/')
      ? location.pathname.slice(0, -1)
      : location.pathname;
  const isHome = normalizedPath === '/';
  const isPrivacy = normalizedPath === '/privacy';
  const isTerms = normalizedPath === '/terms';
  const activeTool = resolveToolByPathname(normalizedPath);

  const [visitedTools, setVisitedTools] = useState<ToolId[]>(() =>
    activeTool ? [activeTool.id] : [],
  );

  useEffect(() => {
    if (!activeTool) return;
    setVisitedTools((prev) => (prev.includes(activeTool.id) ? prev : [...prev, activeTool.id]));
  }, [activeTool]);

  if (!isHome && !isPrivacy && !isTerms && !activeTool) {
    return <Navigate to="/" replace />;
  }

  return (
    <>
      {isHome && (
        <ErrorBoundary>
          <HomePage />
        </ErrorBoundary>
      )}

      {isPrivacy && (
        <ErrorBoundary>
          <Suspense fallback={<ToolLoadingState />}>
            <PrivacyPage />
          </Suspense>
        </ErrorBoundary>
      )}

      {isTerms && (
        <ErrorBoundary>
          <Suspense fallback={<ToolLoadingState />}>
            <TermsPage />
          </Suspense>
        </ErrorBoundary>
      )}

      {visitedTools.map((toolId) => {
        const isActive = activeTool?.id === toolId;
        const ToolComponent = TOOL_COMPONENTS[toolId];
        return (
          <div
            key={toolId}
            hidden={!isActive}
            aria-hidden={!isActive || undefined}
            className={isActive ? 'flex-1 flex flex-col w-full' : 'hidden'}
          >
            <ErrorBoundary>
              <Suspense fallback={<ToolLoadingState />}>
                <ToolComponent />
              </Suspense>
            </ErrorBoundary>
          </div>
        );
      })}
    </>
  );
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  return (
    <ToastProvider>
      <AppShell theme={theme} onToggleTheme={() => setTheme((cur) => toggleTheme(cur))}>
        <PersistentWorkspaceRouter />
      </AppShell>
    </ToastProvider>
  );
}
