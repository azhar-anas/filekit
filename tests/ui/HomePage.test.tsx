import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppShell } from '../../src/components/layout/AppShell';
import { HomePage } from '../../src/pages/HomePage';
import { TOOL_REGISTRY, getToolsForStudio } from '../../src/types/tools';

describe('HomePage and AppShell', () => {
  it('renders all 24 tools across PDF and Photo studio rows and supports bilingual search and studio filtering', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AppShell theme="light" onToggleTheme={() => {}}>
          <HomePage />
        </AppShell>
      </MemoryRouter>,
    );

    const pdfCount = getToolsForStudio('pdf').length;
    const photoCount = getToolsForStudio('photo').length;
    expect(TOOL_REGISTRY.length).toBe(24);
    expect(pdfCount).toBe(16);
    expect(photoCount).toBe(10);

    for (const tool of TOOL_REGISTRY) {
      expect(screen.getAllByRole('heading', { name: tool.name }).length).toBeGreaterThanOrEqual(1);
    }

    await user.click(screen.getByRole('tab', { name: `Photo (${photoCount})` }));
    expect(screen.getByText(`${photoCount} Matching Tools`)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Merge PDF' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Protect Photo' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Compress Files' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Clean Metadata' })).toBeInTheDocument();

    const search = screen.getByRole('searchbox', { name: 'Search tools' });
    await user.type(search, '3x4');
    expect(screen.getByText('1 Matching Tool')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Crop, Resize & Rotate' })).toBeInTheDocument();

    // Switch back to All and test Indonesian keyword synonym
    await user.click(screen.getByRole('tab', { name: `All (${TOOL_REGISTRY.length})` }));
    await user.clear(search);
    await user.type(search, 'kunci');
    expect(screen.getByRole('heading', { name: 'Protect & Unlock PDF' })).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'nonexistent-xyz');
    expect(screen.getByText(/No tools match/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `Show All ${TOOL_REGISTRY.length} Tools` }));
    expect(screen.getByRole('heading', { name: 'Merge PDF' })).toBeInTheDocument();
  });

  it('opens PDF Studio and Photo Studio mega-menus on hover, ignores trigger clicks, and closes on mouse leave', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AppShell theme="light" onToggleTheme={() => {}}>
          <HomePage />
        </AppShell>
      </MemoryRouter>,
    );

    const pdfTrigger = screen.getByRole('button', { name: 'PDF Studio' });
    await user.hover(pdfTrigger);
    expect(await screen.findByRole('region', { name: 'PDF Studio tools' })).toBeInTheDocument();
    expect(pdfTrigger).toHaveAttribute('aria-expanded', 'true');

    // Clicking the trigger while open must NOT close the mega-menu
    await user.click(pdfTrigger);
    expect(screen.getByRole('region', { name: 'PDF Studio tools' })).toBeInTheDocument();

    // Moving cursor away closes the mega-menu
    await user.unhover(pdfTrigger);
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'PDF Studio tools' })).not.toBeInTheDocument();
    });

    const photoTrigger = screen.getByRole('button', { name: 'Photo Studio' });
    await user.hover(photoTrigger);
    expect(await screen.findByRole('region', { name: 'Photo Studio tools' })).toBeInTheDocument();
    expect(photoTrigger).toHaveAttribute('aria-expanded', 'true');

    await user.click(photoTrigger);
    expect(screen.getByRole('region', { name: 'Photo Studio tools' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(photoTrigger).toHaveAttribute('aria-expanded', 'false');
  });
});
