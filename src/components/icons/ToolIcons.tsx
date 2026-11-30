import type { SVGProps } from 'react';
import type { ToolId } from '../../types/tools';

type IconProps = SVGProps<SVGSVGElement>;

export function FileKitMark(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <rect x="3" y="4" width="11" height="14" rx="2.2" fill="currentColor" fillOpacity="0.32" />
      <rect x="7" y="6" width="14" height="14" rx="2.5" stroke="currentColor" strokeWidth="2.1" />
      <path d="M11 11.5h6M11 15h4" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

export function ToolIcon({ id, className = 'w-5 h-5' }: { id: ToolId; className?: string }) {
  const common = {
    className,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };

  switch (id) {
    case 'compress':
      return (
        <svg {...common}>
          <path d="M4 12h5m0 0-2.5-2.5M9 12l-2.5 2.5" />
          <path d="M20 12h-5m0 0 2.5-2.5M15 12l2.5 2.5" />
          <rect x="11" y="4" width="2" height="16" rx="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'merge-pdf':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="10" height="13" rx="2" />
          <path d="M11 7h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-1" />
          <path d="M14 13h4m-2-2v4" />
        </svg>
      );
    case 'split-organize':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="7.5" height="16" rx="1.5" />
          <rect x="13.5" y="4" width="7.5" height="7" rx="1.5" />
          <rect x="13.5" y="13" width="7.5" height="7" rx="1.5" />
        </svg>
      );
    case 'repair-pdf':
      return (
        <svg {...common}>
          <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.8-2.8 2.2-2.6Z" />
        </svg>
      );
    case 'scan-to-pdf':
      return (
        <svg {...common}>
          <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M4 16v2a2 2 0 0 0 2 2h2M16 20h2a2 2 0 0 0 2-2v-2" />
          <path d="M5 12h14" />
          <rect x="8" y="8" width="8" height="8" rx="1" />
        </svg>
      );
    case 'watermark-pdf':
      return (
        <svg {...common}>
          <rect x="4" y="3" width="16" height="18" rx="2" />
          <path d="M7.5 15.5 16.5 8.5" />
          <path d="M8 17.5h8" />
        </svg>
      );
    case 'sign-pdf':
      return (
        <svg {...common}>
          <path d="M16.5 4.5 19.5 7.5 10 17H7v-3l9.5-9.5Z" />
          <path d="M4 20h16" />
        </svg>
      );
    case 'crop-rotate-pdf':
      return (
        <svg {...common}>
          <path d="M6 3v12h12" />
          <path d="M3 6h12v12" />
          <path d="M19.5 9A5.5 5.5 0 0 0 14 4" />
          <path d="M20 6v3h-3" />
        </svg>
      );
    case 'edit-fill-pdf':
      return (
        <svg {...common}>
          <rect x="4" y="3" width="16" height="18" rx="2" />
          <path d="M8 8h8M8 12h5" />
          <rect x="8" y="15" width="8" height="3" rx="0.8" />
        </svg>
      );
    case 'pdf-to-images':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="13" height="14" rx="2" />
          <path d="M6 15 9.5 11.5 13 15" />
          <circle cx="8" cy="9" r="1" fill="currentColor" stroke="none" />
          <path d="M19 8v9a2 2 0 0 1-2 2H9" />
        </svg>
      );
    case 'pdf-to-excel-md':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 10h18M9 4v16M15 10v10" />
        </svg>
      );
    case 'html-to-pdf':
      return (
        <svg {...common}>
          <path d="m7 9-3 3 3 3M17 9l3 3-3 3M13.5 6l-3 12" />
        </svg>
      );
    case 'protect-unlock-pdf':
      return (
        <svg {...common}>
          <rect x="5" y="11" width="14" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          <circle cx="12" cy="16" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'redact-pdf':
      return (
        <svg {...common}>
          <rect x="4" y="3" width="16" height="18" rx="2" />
          <path d="M8 8h8" />
          <rect x="7.5" y="11" width="9" height="3.2" rx="0.6" fill="currentColor" stroke="none" />
          <path d="M8 17h6" />
        </svg>
      );
    case 'compare-pdf':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="7.5" height="16" rx="1.5" />
          <rect x="13.5" y="4" width="7.5" height="16" rx="1.5" />
          <path d="M6 9h2M16 9h2M6 13h2M16 15h2" />
        </svg>
      );
    case 'convert-image':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="11" height="11" rx="2" />
          <path d="M6.5 12.5 9 10l2.5 2.5" />
          <path d="M17 9h3v10H10v-3" />
        </svg>
      );
    case 'images-to-pdf':
      return (
        <svg {...common}>
          <rect x="4" y="3" width="16" height="18" rx="2" />
          <rect x="7.5" y="7" width="9" height="6.5" rx="1" />
          <path d="M7.5 17h9" />
        </svg>
      );
    case 'html-to-image':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="m8 10-2 2 2 2M16 10l2 2-2 2M13 9l-2 6" />
        </svg>
      );
    case 'crop-resize':
      return (
        <svg {...common}>
          <path d="M7 3v14h14" />
          <path d="M3 7h14v14" />
        </svg>
      );
    case 'photo-editor':
      return (
        <svg {...common}>
          <path d="M4 7h4m4 0h8M4 12h10m4 0h2M4 17h6m4 0h6" />
          <circle cx="10" cy="7" r="2" />
          <circle cx="16" cy="12" r="2" />
          <circle cx="12" cy="17" r="2" />
        </svg>
      );
    case 'meme-generator':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M7 8h10M7 16h10" />
          <circle cx="9.5" cy="12" r="1" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="12" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'blur-face':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" />
          <path d="M8.5 10h2M13.5 10h2M9.5 15c.8.8 1.6 1.1 2.5 1.1s1.7-.3 2.5-1.1" />
        </svg>
      );
    case 'protect-photo':
      return (
        <svg {...common}>
          <path d="M12 3 5 6v6c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V6l-7-3Z" />
          <rect x="8.5" y="10.5" width="7" height="3" rx="0.8" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'clean-metadata':
      return (
        <svg {...common}>
          <path d="M5 7h14l-1.5 12a2 2 0 0 1-2 1.8h-7a2 2 0 0 1-2-1.8L5 7Z" />
          <path d="M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2" />
          <path d="M10 11.5v5M14 11.5v5" />
        </svg>
      );
  }
}

export function LockIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" {...props}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M12 4v11m0 0-4-4m4 4 4-4" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  );
}

export function UploadIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M12 16V5m0 0-4 4m4-4 4 4" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M5 13l4 4L19 7" />
    </svg>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export function ChevronLeftIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="m15 6-6 6 6 6" />
    </svg>
  );
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

export function MenuIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true" {...props}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

export function RotateIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M20 11a8 8 0 1 1-2.3-5.6L20 8" />
      <path d="M20 4v4h-4" />
    </svg>
  );
}

export function SunIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4" />
    </svg>
  );
}

export function MoonIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M20 15.2A7.5 7.5 0 0 1 8.8 4 8.5 8.5 0 1 0 20 15.2Z" />
    </svg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}
