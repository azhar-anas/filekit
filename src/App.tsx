import { Component, Suspense, lazy, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { Button } from './components/ui/Button';
import { ToastProvider } from './components/ui/ToastContext';
import { applyTheme, getInitialTheme, toggleTheme, type ThemeMode } from './lib/theme';
import { HomePage } from './pages/HomePage';

const CompressTool = lazy(() =>
  import('./features/compress/CompressTool').then((m) => ({ default: m.CompressTool })),
);
const MergePdfTool = lazy(() =>
  import('./features/merge-pdf/MergePdfTool').then((m) => ({ default: m.MergePdfTool })),
);
const SplitPdfTool = lazy(() =>
  import('./features/split-pdf/SplitPdfTool').then((m) => ({ default: m.SplitPdfTool })),
);
const OrganizePdfTool = lazy(() =>
  import('./features/organize-pdf/OrganizePdfTool').then((m) => ({ default: m.OrganizePdfTool })),
);
const WatermarkPdfTool = lazy(() =>
  import('./features/watermark-pdf/WatermarkPdfTool').then((m) => ({
    default: m.WatermarkPdfTool,
  })),
);
const SignPdfTool = lazy(() =>
  import('./features/sign-pdf/SignPdfTool').then((m) => ({ default: m.SignPdfTool })),
);
const ConvertImageTool = lazy(() =>
  import('./features/convert-image/ConvertImageTool').then((m) => ({
    default: m.ConvertImageTool,
  })),
);
const ImagesToPdfTool = lazy(() =>
  import('./features/images-to-pdf/ImagesToPdfTool').then((m) => ({
    default: m.ImagesToPdfTool,
  })),
);
const PdfToImagesTool = lazy(() =>
  import('./features/pdf-to-images/PdfToImagesTool').then((m) => ({
    default: m.PdfToImagesTool,
  })),
);
const CropResizeTool = lazy(() =>
  import('./features/crop-resize/CropResizeTool').then((m) => ({ default: m.CropResizeTool })),
);
const ProtectPhotoTool = lazy(() =>
  import('./features/protect-photo/ProtectPhotoTool').then((m) => ({
    default: m.ProtectPhotoTool,
  })),
);
const CleanMetadataTool = lazy(() =>
  import('./features/clean-metadata/CleanMetadataTool').then((m) => ({
    default: m.CleanMetadataTool,
  })),
);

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

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  return (
    <ToastProvider>
      <AppShell theme={theme} onToggleTheme={() => setTheme((cur) => toggleTheme(cur))}>
        <ErrorBoundary>
          <Suspense fallback={<ToolLoadingState />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/tools/compress" element={<CompressTool />} />
              <Route path="/tools/merge-pdf" element={<MergePdfTool />} />
              <Route path="/tools/split-pdf" element={<SplitPdfTool />} />
              <Route path="/tools/organize-pdf" element={<OrganizePdfTool />} />
              <Route path="/tools/watermark-pdf" element={<WatermarkPdfTool />} />
              <Route path="/tools/sign-pdf" element={<SignPdfTool />} />
              <Route path="/tools/convert-image" element={<ConvertImageTool />} />
              <Route path="/tools/images-to-pdf" element={<ImagesToPdfTool />} />
              <Route path="/tools/pdf-to-images" element={<PdfToImagesTool />} />
              <Route path="/tools/crop-resize" element={<CropResizeTool />} />
              <Route path="/tools/protect-photo" element={<ProtectPhotoTool />} />
              <Route path="/tools/clean-metadata" element={<CleanMetadataTool />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </AppShell>
    </ToastProvider>
  );
}
