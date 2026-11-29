import { Button } from './Button';
import { Modal } from './Modal';

interface LightboxModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  imageUrl: string;
  onClose: () => void;
  onDownload?: () => void;
}

export function LightboxModal({
  open,
  title,
  subtitle,
  imageUrl,
  onClose,
  onDownload,
}: LightboxModalProps) {
  return (
    <Modal
      open={open}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      footer={
        onDownload ? (
          <div className="ml-auto">
            <Button variant="primary" size="sm" onClick={onDownload}>
              Download Image
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="flex items-center justify-center min-h-[42dvh]">
        <img
          src={imageUrl}
          alt={title}
          className="max-w-full max-h-[68dvh] object-contain rounded-lg bg-checkerboard border border-[var(--border-hairline)]"
        />
      </div>
    </Modal>
  );
}
