// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { studioEnabled, v6Shell } from './studio';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Loading from '@/app/trainer2/dev/drafts/loading';
import { Trainer2Shell, useTrainer2Destination } from './Trainer2Shell';

const trainingLabel = process.env.NEXT_PUBLIC_TRAINER_STUDIO === '1' ? 'Today' : 'Training';
const route = vi.hoisted(() => ({ pathname: '/trainer2', query: '' }));
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname, useSearchParams: () => new URLSearchParams(route.query) }));
vi.mock('@/lib/ui/use-visual-viewport-metrics', () => ({ useVisualViewportMetrics: () => ({ keyboardOpen: false, bottomOffset: 0 }) }));
function Owner({ id, builder = false, logging = false }: {
  id?: string; builder?: boolean; logging?: boolean;
}) { useTrainer2Destination(id, builder, logging); return <p>Owner remains mounted</p>; }
afterEach(() => { cleanup(); route.pathname = '/trainer2'; route.query = ''; });
it.runIf(studioEnabled).each([['Dark', '#14201b'], ['Light', '#fffefa']])(
  'matches browser chrome to saved %s appearance', (appearance, color) => {
    vi.stubGlobal('localStorage', { getItem: () => appearance });
    try {
      render(<Trainer2Shell>Content</Trainer2Shell>);
      expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', color);
    } finally {
      vi.unstubAllGlobals();
    }
  },
);

it.runIf(v6Shell).each([['', 'Today'], ['train', 'Training'], ['program', 'Program'], ['progress', 'Training']])(
  'uses the correct route fallback for %s', (view, heading) => {
    route.query = view ? 'view=' + view : '';
    render(<Loading />);
    expect(screen.getByRole('heading', { name: heading })).toBeVisible();
    expect(screen.getByRole('status').textContent).toBe('Getting your training ready…');
  },
);

describe('Trainer2 shell destinations', () => {
  it.each(['/trainer2/dev/executions/execution-a', '/trainer2/workout/execution-a'])('on %s hides navigation only for open logging and restores it for completed review and Training', async path => {
    route.pathname = path;
    const view = render(<Trainer2Shell><Owner id="plan-a" logging />
      <a href="/trainer2/dev/drafts?planId=plan-a">Back to training</a></Trainer2Shell>);
    await waitFor(() => expect(screen.queryByRole('navigation')).toBeNull());
    expect(screen.getByRole('link', { name: 'Back to training' })).toBeVisible();
    expect(document.querySelector('[data-trainer2-shell]')).toHaveAttribute('data-logging');
    view.rerender(<Trainer2Shell><Owner id="plan-a" /></Trainer2Shell>);
    await waitFor(() => expect(screen.getByRole('navigation')).toBeVisible());
    expect(document.querySelector('[data-trainer2-shell]')).not.toHaveAttribute('data-logging');
    if (v6Shell) {
      expect(screen.getByRole('navigation').querySelector('[aria-current]')).toBeNull();
      for (const name of ['Today', 'Train', 'Progress', 'Program']) {
        const suffix = name === 'Today' ? '' : '&view=' + name.toLowerCase();
        expect(screen.getByRole('link', { name })).toHaveAttribute('href', '/trainer2/dev/drafts?planId=plan-a' + suffix);
      }
    }
    route.pathname = '/trainer2/dev/drafts';
    view.rerender(<Trainer2Shell><Owner id="plan-a" logging /></Trainer2Shell>);
    expect(screen.getByRole('navigation')).toBeVisible();
    expect(document.querySelector('[data-trainer2-shell]')).not.toHaveAttribute('data-logging');
  });
  it('keeps empty Training and Program links within Trainer2 without a plan identity', () => {
    render(<Trainer2Shell><p>Empty account</p></Trainer2Shell>);
    expect(screen.getByRole('link', { name: 'Program' }).getAttribute('href')).toBe('/trainer2?view=program');
    expect(screen.getByRole('link', { name: trainingLabel }).getAttribute('aria-current')).toBe('page');
    expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual([trainingLabel, 'Program', 'Builder', 'Settings']);
    for (const link of screen.getAllByRole('link')) {
      expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      expect(link.querySelector('svg')).toHaveAttribute('focusable', 'false');
    }
    for (const link of screen.getAllByRole('link')) expect(link.getAttribute('href')).toMatch(/^\/trainer2(?:\/|\?|$)/);
  });
  it('recognizes direct Program URLs and scopes saved navigation to the reported plan', async () => {
    route.pathname = '/trainer2/dev/drafts'; route.query = 'planId=plan-a&view=program';
    render(<Trainer2Shell><Owner id="plan-a" /></Trainer2Shell>);
    await waitFor(() => expect(screen.getByRole('link', { name: 'Program' }).getAttribute('href')).toBe('/trainer2/dev/drafts?planId=plan-a&view=program'));
    expect(screen.getByRole('link', { name: 'Program' }).getAttribute('aria-current')).toBe('page');
  });
  it('retains the saved Builder destination when another screen reports its plan', async () => {
    route.pathname = '/trainer2/dev/drafts'; route.query = 'planId=draft-a&view=builder';
    const view = render(<Trainer2Shell><Owner id="draft-a" builder /></Trainer2Shell>);
    await waitFor(() => expect(screen.getByRole('link', { name: 'Builder' }).getAttribute('aria-current')).toBe('page'));
    route.pathname = '/trainer2/dev/executions/execution-a'; route.query = '';
    view.rerender(<Trainer2Shell><Owner id="active-plan" /></Trainer2Shell>);
    await waitFor(() => expect(screen.getByRole('link', { name: trainingLabel }).getAttribute('href')).toContain('active-plan'));
    if (v6Shell) fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getByRole('link', { name: 'Builder' }).getAttribute('href')).toBe('/trainer2/dev/drafts?view=builder&planId=draft-a');
  });
  it.runIf(trainingLabel === 'Today')('links all four pilot tabs to the active program', async () => {
    route.pathname = '/trainer2/dev/drafts'; route.query = 'planId=plan-a&view=progress';
    render(<Trainer2Shell><Owner id="plan-a" /></Trainer2Shell>);
    expect((await screen.findByRole('link', { name: 'Progress' })).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Train' })).toHaveAttribute('href', '/trainer2/dev/drafts?planId=plan-a&view=train');
    if (v6Shell) {
      expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#trainer-content');
      fireEvent.click(screen.getByRole('button', { name: 'More' }));
      expect(screen.getByRole('dialog', { name: 'More' })).toBeVisible();
      expect(screen.getByRole('heading', { name: 'More' })).toBeVisible();
      expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/trainer2/auth');
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).toBeNull();
    } else expect(screen.getByRole('navigation').textContent).toBe('TodayTrainProgressProgram');
  });
  it('keeps device access and sign-in minimal', () => {
    route.pathname = '/trainer2/auth';
    render(<Trainer2Shell><p>Device access</p></Trainer2Shell>);
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByText('Device access')).toBeTruthy();
  });
  it('returns Builder to creation when its bookmarked draft becomes a training plan', async () => {
    route.pathname = '/trainer2/dev/drafts';
    const view = render(<Trainer2Shell><Owner id="plan-a" builder /></Trainer2Shell>);
    await waitFor(() => expect(screen.getByRole('link', { name: 'Builder' }).getAttribute('href')).toContain('planId=plan-a'));
    view.rerender(<Trainer2Shell><Owner id="plan-a" /></Trainer2Shell>);
    if (v6Shell) fireEvent.click(await screen.findByRole('button', { name: 'More' }));
    await waitFor(() => expect(screen.getByRole('link', { name: 'Builder' }).getAttribute('href')).toBe('/trainer2/dev/drafts?view=builder'));
  });
});
