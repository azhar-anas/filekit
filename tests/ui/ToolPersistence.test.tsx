import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PDFDocument } from 'pdf-lib';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/App';

async function makePdf(name: string, author = 'Azhar'): Promise<File> {
  const doc = await PDFDocument.create();
  doc.setAuthor(author);
  doc.addPage([595, 842]);
  const bytes = await doc.save();
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new File([ab], name, { type: 'application/pdf' });
}

describe('Tool workspace persistence across navigation', () => {
  it('preserves Compress Files queue when switching to Merge PDF and returning', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/tools/compress']}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: 'Compress Files' }, { timeout: 5000 });
    const compressInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(compressInput).toBeTruthy();

    const pdf = await makePdf('proposal-q4.pdf');
    await user.upload(compressInput, pdf);

    expect(await screen.findByText('proposal-q4.pdf', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText(/1 file queued/i)).toBeInTheDocument();

    // Switch to Merge PDF via primary nav
    await user.click(screen.getByRole('link', { name: 'Merge PDF' }));
    expect(await screen.findByRole('heading', { name: 'Merge PDF' }, { timeout: 5000 })).toBeVisible();

    // Switch back to Compress Files
    await user.click(screen.getByRole('link', { name: 'Compress Files' }));

    // Queue and file must still be present and visible
    expect(await screen.findByRole('heading', { name: 'Compression Queue' }, { timeout: 5000 })).toBeVisible();
    expect(screen.getByText('proposal-q4.pdf')).toBeVisible();
    expect(screen.getByText(/1 file queued/i)).toBeVisible();
  });

  it('prevents hidden mounted tools from hijacking global window file drops', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/tools/compress']}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: 'Compress Files' }, { timeout: 5000 });
    const compressInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(compressInput, await makePdf('first-only.pdf'));
    expect(await screen.findByText('first-only.pdf', {}, { timeout: 5000 })).toBeInTheDocument();

    // Navigate to Merge PDF
    await user.click(screen.getByRole('link', { name: 'Merge PDF' }));
    expect(await screen.findByRole('heading', { name: 'Merge PDF' }, { timeout: 5000 })).toBeVisible();

    // Simulate a window-level file drop while on Merge PDF
    const droppedFile = await makePdf('dropped-in-merge.pdf');
    fireEvent.drop(window, {
      dataTransfer: {
        files: [droppedFile],
        types: ['Files'],
      },
    });

    expect(await screen.findByText('dropped-in-merge.pdf', {}, { timeout: 5000 })).toBeVisible();

    // Return to Compress Files: queue must still have only 1 file (first-only.pdf)
    await user.click(screen.getByRole('link', { name: 'Compress Files' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Compression Queue' })).toBeVisible();
    });
    expect(screen.getByText('first-only.pdf')).toBeVisible();
    expect(screen.getByText(/1 file queued/i)).toBeVisible();
    expect(screen.getByText('dropped-in-merge.pdf')).not.toBeVisible();
  });
});
