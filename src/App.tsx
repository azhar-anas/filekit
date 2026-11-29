import { Component, Suspense, lazy, useEffect, useState } from 'react';
import type { ComponentType, LazyExoticComponent, ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { Button } from './components/ui/Button';
import { ToastProvider } from './components/ui/ToastContext';
import { applyTheme, getInitialTheme, toggleTheme, type ThemeMode } from './lib/theme';
import { HomePage } from './pages/HomePage';
import { TOOL_REGISTRY, type ToolId } from './types/tools';

const TOOL_COMPONENTS: Record<ToolId, LazyExoticComponent<ComponentType>> = {
  compress: lazy(() =>
    import('./features/compress/CompressTool').then((m) => ({ default: m.CompressTool })),
  ),
  'merge-pdf': lazy(() =>
    import('./features/merge-pdf/MergePdfTool').then((m) => ({ default: m.MergePdfTool })),
  ),
  'split-pdf': lazy(() =>
    import('./features/split-pdf/SplitPdfTool').then((m) => ({ default: m.SplitPdfTool })),
  ),
  'organize-pdf': lazy(() =>
    import('./features/organize-pdf/OrganizePdfTool').then((m) => ({
      default: m.OrganizePdfTool,
    })),
  ),
  'watermark-pdf': lazy(() =>
    import('./features/watermark-pdf/WatermarkPdfTool').then((m) => ({
      default: m.WatermarkPdfTool,
    })),
  ),
  'sign-pdf': lazy(() =>
    import('./features/sign-pdf/SignPdfTool').then((m) => ({ default: m.SignPdfTool })),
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
  'pdf-to-images': lazy(() =>
    import('./features/pdf-to-images/PdfToImagesTool').then((m) => ({
      default: m.PdfToImagesTool,
    })),
  ),
  'crop-resize': lazy(() =>
    import('./features/crop-resize/CropResizeTool').then((m) => ({ default: m.CropResizeTool })),
  ),
  'protect-photo': lazy(() =>
    import('./features/protect-photo/ProtectPhotoTool').then((m) => ({
      default: m.ProtectPhotoTool,
    })),
  ),
  'clean-metadata': lazy(() =>
    import('./features/clean-metadata/CleanMetadataTool').then((m) => ({
      default: m.CleanMetadataTool,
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
  const isHome = location.pathname === '/';
  const activeTool = TOOL_REGISTRY.find((tool) => tool.path === location.pathname) ?? null;

  const [visitedTools, setVisitedTools] = useState<ToolId[]>(() =>
    activeTool ? [activeTool.id] : [],
  );

  useEffect(() => {
    if (!activeTool) return;
    setVisitedTools((prev) => (prev.includes(activeTool.id) ? prev : [...prev, activeTool.id]));
  }, [activeTool]);

  if (!isHome && !activeTool) {
    return <Navigate to="/" replace />;
  }

  return (
    <>
      {isHome && (
        <ErrorBoundary>
          <HomePage />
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
