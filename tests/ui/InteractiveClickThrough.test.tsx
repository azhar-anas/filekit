import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PDFDocument } from 'pdf-lib';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/App';

async function makeTestPdfFile(name: string, author = 'Azhar'): Promise<File> {
  const doc = await PDFDocument.create();
  doc.setAuthor(author);
  doc.setTitle('Confidential Contract');
  doc.addPage([595, 842]);
  const bytes = await doc.save();
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new File([ab], name, { type: 'application/pdf' });
}

describe('Interactive click-through verification', () => {
  it('opens and closes the mobile Tools drawer with sticky search and navigates to a tool route', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /Open all tools menu/i }));
    const drawer = screen.getByRole('dialog', { name: /All FileKit Tools/i });
    expect(drawer).toBeInTheDocument();
    expect(within(drawer).getByRole('searchbox', { name: /Search tools in menu/i })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: /All FileKit Tools/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Open all tools menu/i }));
    const openDrawer = screen.getByRole('dialog', { name: /All FileKit Tools/i });
    const cleanLinks = within(openDrawer).getAllByRole('link', { name: /Clean Metadata/i });
    await user.click(cleanLinks[0]);
    expect(await screen.findByRole('heading', { name: 'Clean Metadata' })).toBeInTheDocument();
  });

  it('inspects, scrubs, and verifies real PDF metadata end-to-end inside Clean Metadata UI', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/tools/clean-metadata']}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: 'Clean Metadata' });
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    const pdfFile = await makeTestPdfFile('private-offer.pdf', 'Azhar');
    await user.upload(fileInput, pdfFile);

    expect(await screen.findByText('private-offer.pdf')).toBeInTheDocument();
    expect(await screen.findByText('Azhar')).toBeInTheDocument();
    expect(screen.getByText('Confidential Contract')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Clean Metadata \(1 file\)/i }));
    expect(await screen.findByText(/PDF Info & XMP cleared losslessly/i)).toBeInTheDocument();
    expect(screen.getByText(/Verified tags: .* before -> 0 after/i)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Download Clean File/i }).length).toBeGreaterThanOrEqual(1);
  });

  it('redirects unknown routes cleanly back to Home Hub without dead screens', async () => {
    render(
      <MemoryRouter initialEntries={['/tools/does-not-exist']}>
        <App />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: /Document and photo tools, directly in your browser/i }),
    ).toBeInTheDocument();
  });
});
