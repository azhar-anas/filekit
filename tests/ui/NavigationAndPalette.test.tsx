import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/App';

describe('Mega-menus, Ctrl+K Command Palette, and HomePage layout', () => {
  it('renders uniform 3-column mega-menus with no AI-slop footer banner and PDF + Photo tags', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    // Check top-level navbar links on left and Search trigger on right
    expect(screen.getByRole('link', { name: 'Compress Files' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Merge PDF' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Split PDF' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open command search' })).toBeInTheDocument();

    // Open PDF Studio mega-menu
    await user.click(screen.getByRole('button', { name: 'PDF Studio' }));
    const pdfMenu = screen.getByRole('region', { name: 'PDF Studio tools' });
    expect(within(pdfMenu).getByText('ORGANIZE & OPTIMIZE')).toBeInTheDocument();
    expect(within(pdfMenu).getByText('EDIT & CONVERT')).toBeInTheDocument();
    expect(within(pdfMenu).getByText('SECURITY & PRIVACY')).toBeInTheDocument();
    expect(within(pdfMenu).getAllByText('PDF + Photo').length).toBe(2);
    expect(within(pdfMenu).queryByText(/never leave your device/i)).not.toBeInTheDocument();
    expect(within(pdfMenu).queryByText(/100% local/i)).not.toBeInTheDocument();

    // Open Photo Studio mega-menu
    await user.click(screen.getByRole('button', { name: 'Photo Studio' }));
    const photoMenu = screen.getByRole('region', { name: 'Photo Studio tools' });
    expect(within(photoMenu).getByText('OPTIMIZE & CONVERT')).toBeInTheDocument();
    expect(within(photoMenu).getByText('EDIT & CREATE')).toBeInTheDocument();
    expect(within(photoMenu).getByText('SECURITY & PRIVACY')).toBeInTheDocument();
    expect(within(photoMenu).getAllByText('PDF + Photo').length).toBe(2);
    expect(within(photoMenu).queryByText(/never leave your device/i)).not.toBeInTheDocument();
  });

  it('opens Ctrl+K Command Palette, searches bilingual terms, navigates via keyboard, and closes on Escape', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const dialog = screen.getByRole('dialog', { name: 'Search tools' });
    const input = within(dialog).getByRole('searchbox', { name: 'Command palette search' });

    await user.type(input, 'tabel');
    expect(within(dialog).getByText('PDF to Excel / Markdown')).toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(screen.queryByRole('dialog', { name: 'Search tools' })).not.toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'PDF to Excel / Markdown' }, { timeout: 5000 }),
    ).toBeInTheDocument();

    // Reopen and verify Escape closes cleanly
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(screen.getByRole('dialog', { name: 'Search tools' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Search tools' })).not.toBeInTheDocument();
  });

  it('removes Most Used Workflows and switches HomePage between studio carousels and full filtered grid', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.queryByText(/Most Used Workflows/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Scroll PDF Studio right' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Scroll Photo Studio right' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'View all (16)' }));
    expect(screen.getByText('16 Matching Tools')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Scroll PDF Studio right' })).not.toBeInTheDocument();
  });
});
