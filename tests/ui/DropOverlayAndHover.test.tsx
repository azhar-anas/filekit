import { fireEvent, render, screen } from '@testing-library/react';
import { PDFDocument } from 'pdf-lib';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/App';
import { HomePage } from '../../src/pages/HomePage';

async function makePdf(name: string): Promise<File> {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const bytes = await doc.save();
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new File([ab], name, { type: 'application/pdf' });
}

describe('Global drag-and-drop overlay dismissal', () => {
  it('hides the drop overlay and adds the file once when dropped directly onto the Dropzone after hovering', async () => {
    render(
      <MemoryRouter initialEntries={['/tools/compress']}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: 'Compress Files' }, { timeout: 5000 });

    // Simulate dragging a file into the window and hovering over nested dropzone elements
    fireEvent.dragEnter(window, { dataTransfer: { types: ['Files'] } });
    fireEvent.dragEnter(window, { dataTransfer: { types: ['Files'] } });
    expect(screen.getByText('Drop files for Compress Files')).toBeInTheDocument();

    const dropzone = screen.getByRole('button', { name: /Select Images or PDFs/i });
    const pdf = await makePdf('slow-drop.pdf');
    fireEvent.drop(dropzone, {
      dataTransfer: {
        files: [pdf],
        types: ['Files'],
      },
    });

    // Overlay must disappear immediately and file must only be queued once
    expect(screen.queryByText('Drop files for Compress Files')).not.toBeInTheDocument();
    expect(await screen.findByText('slow-drop.pdf', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText(/1 file queued/i)).toBeInTheDocument();
  });

  it('clears the drop overlay when leaving viewport, cancelling with Escape, or resuming pointer movement', async () => {
    render(
      <MemoryRouter initialEntries={['/tools/compress']}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: 'Compress Files' }, { timeout: 5000 });

    // 1. Mismatched dragenter count then leaving viewport (relatedTarget: null)
    fireEvent.dragEnter(window, { dataTransfer: { types: ['Files'] } });
    fireEvent.dragEnter(window, { dataTransfer: { types: ['Files'] } });
    expect(screen.getByText('Drop files for Compress Files')).toBeInTheDocument();

    fireEvent.dragLeave(window, { dataTransfer: { types: ['Files'] }, relatedTarget: null });
    expect(screen.queryByText('Drop files for Compress Files')).not.toBeInTheDocument();

    // 2. Escape cancels stuck overlay
    fireEvent.dragEnter(window, { dataTransfer: { types: ['Files'] } });
    expect(screen.getByText('Drop files for Compress Files')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('Drop files for Compress Files')).not.toBeInTheDocument();

    // 3. Normal pointer movement after an untracked OS drop/cancel clears overlay
    fireEvent.dragEnter(window, { dataTransfer: { types: ['Files'] } });
    expect(screen.getByText('Drop files for Compress Files')).toBeInTheDocument();
    fireEvent.pointerMove(window);
    expect(screen.queryByText('Drop files for Compress Files')).not.toBeInTheDocument();
  });
});

describe('HomePage card hover title colors', () => {
  it('uses red hover text for PDF Studio cards and blue hover text for Photo Studio cards', () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    const signHeading = screen.getByRole('heading', { name: 'Sign PDF' });
    expect(signHeading.className).toContain('group-hover:text-[var(--accent-text)]');
    expect(signHeading.className).not.toContain('group-hover:text-[var(--photo-text)]');

    const pdfToImagesHeading = screen.getByRole('heading', { name: 'PDF to Images' });
    expect(pdfToImagesHeading.className).toContain('group-hover:text-[var(--accent-text)]');

    const imagesToPdfHeading = screen.getByRole('heading', { name: 'Images to PDF' });
    expect(imagesToPdfHeading.className).toContain('group-hover:text-[var(--photo-text)]');
    expect(imagesToPdfHeading.className).not.toContain('group-hover:text-[var(--accent-text)]');

    const photoEditorHeading = screen.getByRole('heading', { name: 'Photo Editor' });
    expect(photoEditorHeading.className).toContain('group-hover:text-[var(--photo-text)]');

    const blurFaceHeading = screen.getByRole('heading', { name: 'Blur Face & Censor' });
    expect(blurFaceHeading.className).toContain('group-hover:text-[var(--photo-text)]');
  });
});
