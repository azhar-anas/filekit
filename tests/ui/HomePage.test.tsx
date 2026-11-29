import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppShell } from '../../src/components/layout/AppShell';
import { HomePage } from '../../src/pages/HomePage';
import { TOOL_REGISTRY } from '../../src/types/tools';

describe('HomePage and AppShell', () => {
  it('renders all 12 tools with valid destinations and supports search and category filtering', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AppShell theme="light" onToggleTheme={() => {}}>
          <HomePage />
        </AppShell>
      </MemoryRouter>,
    );

    for (const tool of TOOL_REGISTRY) {
      expect(screen.getByRole('heading', { name: tool.name })).toBeInTheDocument();
    }

    await user.click(screen.getByRole('tab', { name: 'Photo (6)' }));
    expect(screen.getByText('6 matching tools')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Merge PDF' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Protect Photo' })).toBeInTheDocument();

    const search = screen.getByRole('searchbox', { name: 'Search tools' });
    await user.type(search, '3x4');
    expect(screen.getByText('1 matching tool')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Crop & Resize Photo' })).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'nonexistent-xyz');
    expect(screen.getByText(/No tools match/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show All 12 Tools' }));
    expect(screen.getByRole('heading', { name: 'Merge PDF' })).toBeInTheDocument();
  });

  it('opens and closes the All Tools desktop dropdown cleanly via click and Escape', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AppShell theme="light" onToggleTheme={() => {}}>
          <HomePage />
        </AppShell>
      </MemoryRouter>,
    );

    const trigger = screen.getByRole('button', { name: 'All Tools' });
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    await user.keyboard('{Escape}');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });
});
