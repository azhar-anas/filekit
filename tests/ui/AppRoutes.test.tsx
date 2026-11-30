import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/App';
import { TOOL_REGISTRY } from '../../src/types/tools';

describe('App routes and theme toggle', () => {
  it.each(TOOL_REGISTRY)('loads $name route ($path) cleanly with accessible heading', async (tool) => {
    render(
      <MemoryRouter initialEntries={[tool.path]}>
        <App />
      </MemoryRouter>,
    );

    const heading = await screen.findByRole('heading', { name: tool.name }, { timeout: 5000 });
    expect(heading).toBeInTheDocument();
  });

  it('preserves legacy route aliases cleanly without dead routes', async () => {
    const aliases: Array<[string, string]> = [
      ['/compress', 'Compress Files'],
      ['/clean-metadata', 'Clean Metadata'],
      ['/tools/split-pdf', 'Split & Organize'],
      ['/tools/organize-pdf', 'Split & Organize'],
      ['/split', 'Split & Organize'],
      ['/organize', 'Split & Organize'],
    ];

    for (const [alias, expectedHeading] of aliases) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[alias]}>
          <App />
        </MemoryRouter>,
      );
      expect(await screen.findByRole('heading', { name: expectedHeading }, { timeout: 5000 })).toBeInTheDocument();
      unmount();
    }
  });

  it('toggles Light and Dark mode on document root and persists state', async () => {
    const user = userEvent.setup();
    window.localStorage.clear();

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    await user.click(screen.getByRole('button', { name: /Switch to dark mode/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem('filekit-theme')).toBe('dark');

    await user.click(screen.getByRole('button', { name: /Switch to light mode/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
