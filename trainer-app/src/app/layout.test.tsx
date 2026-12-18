import { studioEnabled } from '@/components/trainer2/studio';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
const fixture = vi.hoisted(() => ({ decision: vi.fn() }));
vi.mock('next/font/google', () => ({
  Geist: () => ({ variable: 'sans' }), Geist_Mono: () => ({ variable: 'mono' }),
}));
vi.mock('@/components/navigation/AppNavigation', () => ({
  AppNavigation: () => <nav>V1 navigation fixture</nav>,
}));
vi.mock('@/lib/operations/deployment-boundary', () => ({
  currentDeploymentDecision: fixture.decision,
}));
import RootLayout, { generateMetadata } from './layout';

it('keeps V1 navigation and metadata in V1 mode', () => {
  fixture.decision.mockReturnValue('v1');
  expect(renderToStaticMarkup(<RootLayout>content</RootLayout>)).toContain('V1 navigation fixture');
  expect(generateMetadata()).toEqual({ title: 'Personal AI Trainer',
    description: 'Adaptive strength training, logging, and analytics.' });
});

it('omits V1 navigation and supplies install metadata in V2 production', () => {
  fixture.decision.mockReturnValue('v2-production');
  expect(renderToStaticMarkup(<RootLayout>content</RootLayout>)).not.toContain('V1 navigation fixture');
  expect(generateMetadata()).toMatchObject({ manifest: '/manifest.webmanifest',
    appleWebApp: { capable: true, title: 'Trainer', statusBarStyle: 'black' },
  });
  expect(generateMetadata().icons).toBeUndefined();
});

it.runIf(studioEnabled).each([
  ['Dark', false, true], ['Light', true, false], ['System', true, true],
  [null, false, false], ['blocked', true, true],
] as const)('sets %s appearance before body content', (mode, systemDark, dark) => {
  fixture.decision.mockReturnValue('v2-production');
  const html = renderToStaticMarkup(<RootLayout>Content</RootLayout>);
  const script = html.match(/<script>([\s\S]*?)<\/script>/);
  expect(script?.index).toBeLessThan(html.indexOf('<body'));
  const page = document.implementation.createHTMLDocument();
  const storage = { getItem: () => {
    if (mode === 'blocked') throw new Error('Unavailable');
    return mode;
  } };
  new Function('document', 'localStorage', 'window', script![1])(page, storage,
    { location: { pathname: '/trainer2/dev/drafts' }, matchMedia: () => ({ matches: systemDark }) });
  expect(page.documentElement.hasAttribute('data-studio-dark')).toBe(dark);
  expect(page.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(dark ? '#14201b' : undefined);
});

it.runIf(studioEnabled)('leaves the legacy homepage appearance alone', () => {
  fixture.decision.mockReturnValue('v1');
  const html = renderToStaticMarkup(<RootLayout>Content</RootLayout>);
  const script = html.match(/<script>([\s\S]*?)<\/script>/);
  const page = document.implementation.createHTMLDocument();
  new Function('document', 'localStorage', 'window', script![1])(page, { getItem: () => 'Dark' },
    { location: { pathname: '/' } });
  expect(page.documentElement.hasAttribute('data-studio-dark')).toBe(false);
});
