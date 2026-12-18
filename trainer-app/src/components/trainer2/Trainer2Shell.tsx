'use client';

import { studioEnabled, v6Shell } from './studio';
import { StudioIcon } from './StudioIcon';
import Link from 'next/link';
import { createContext, Suspense, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useVisualViewportMetrics } from '@/lib/ui/use-visual-viewport-metrics';
import styles from './Trainer2Shell.module.css';

type Destination = { planId?: string; builder: boolean; logging?: boolean };
type NavigationState = Destination & { builderId?: string };
const DestinationContext = createContext<((value: Destination) => void) | null>(null);
// Presentation context only. The existing controllers still own drafts and commands.
export function useTrainer2Destination(planId: string | undefined, builder = false, logging = false) {
  const report = useContext(DestinationContext);
  useEffect(() => { report?.({ planId, builder, logging }); }, [report, planId, builder, logging]);
}

function listenForConnection(change: () => void) {
  window.addEventListener('online', change);
  window.addEventListener('offline', change);
  return () => {
    window.removeEventListener('online', change);
    window.removeEventListener('offline', change);
  };
}

export function Trainer2Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const offline = useSyncExternalStore(listenForConnection, () => navigator.onLine === false, () => false);
  const [theme, setTheme] = useState('System');
  const [systemDark, setSystemDark] = useState<boolean | null>(null);
  useEffect(() => {
    if (!studioEnabled) return;
    const prefers = window.matchMedia?.('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(!!prefers?.matches);
    update();
    prefers?.addEventListener?.('change', update);
    const restoreAppearance = () => { try {
      const value = localStorage.getItem('studio.appearance');
      if (value === 'Dark' || value === 'Light') setTheme(value);
    } catch { /* Use the default appearance. */ } };
    restoreAppearance();
    return () => prefers?.removeEventListener?.('change', update);
  }, []);
  useEffect(() => {
    if (systemDark === null) return;
    document.documentElement.removeAttribute('data-studio-dark');
    document.getElementById('studio-boot-color')?.remove();
  }, [systemDark]);
  const { keyboardOpen, bottomOffset } = useVisualViewportMetrics();
  const [destination, setDestination] = useState<NavigationState>({ builder: false });
  const report = useCallback((value: Destination) => setDestination(previous => ({ ...value,
    builderId: value.builder ? value.planId : previous.builderId === value.planId ? undefined : previous.builderId })), []);
  const auth = pathname === '/trainer2/auth' || pathname?.startsWith('/trainer2/auth/');
  const logging = destination.logging && /^\/trainer2\/(?:dev\/executions|workout)\/[^/]+$/.test(pathname ?? '');
  const dark = studioEnabled && (theme === 'Dark' || (theme === 'System' && systemDark));
  return <div className={styles.shell} data-trainer2-shell data-theme={dark ? 'Dark' : undefined} data-studio={studioEnabled || undefined} data-auth={auth || undefined}
    data-v6={v6Shell || undefined} data-logging={logging || undefined} data-keyboard={keyboardOpen || undefined}>
    {studioEnabled && systemDark !== null && <meta name="theme-color" content={dark ? '#14201b' : '#fffefa'} />}
    <DestinationContext.Provider value={report}>
      {!auth && !logging && <Suspense><Trainer2Navigation pathname={pathname} destination={destination} bottomOffset={bottomOffset} /></Suspense>}
      {studioEnabled && offline && <p role="alert" className="sticky top-0 z-50 bg-amber-100 p-3 text-center font-semibold text-amber-950">
        Offline · Keep this tab open. Reconnect and check pending saves before continuing.
      </p>}
      {studioEnabled && auth && <label className="mx-auto flex max-w-lg items-center gap-4 px-8 pt-6">Appearance
        <select className="min-h-11 rounded-lg border px-3" value={theme} onChange={event => {
          const value = event.target.value;
          setTheme(value);
          try { localStorage.setItem('studio.appearance', value); } catch { /* Current tab only. */ }
        }}>{['Light', 'Dark', 'System'].map(mode => <option key={mode}>{mode}</option>)}</select>
      </label>}
      {v6Shell && !auth && !logging && <div id="trainer-content" tabIndex={-1} />}
      {children}
    </DestinationContext.Provider>
  </div>;
}

function Trainer2Navigation({ pathname, destination, bottomOffset }: { pathname: string | null; destination: NavigationState; bottomOffset: number }) {
  const params = useSearchParams();
  const dock = useRef<HTMLElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const builderId = destination.builderId;
  const planId = (pathname?.startsWith('/trainer2/dev/') || pathname === '/trainer2/plan' || pathname?.startsWith('/trainer2/workout/')) && !destination.builder ? destination.planId ?? params.get('planId') : null;
  const training = planId ? `/trainer2/dev/drafts?planId=${encodeURIComponent(planId)}` : '/trainer2';
  const program = `${training}${planId ? '&' : '?'}view=program`;
  const active = (pathname === '/trainer2/dev/drafts' || pathname === '/trainer2/plan') && destination.builder ? 'Builder' : params.get('view') === 'program' ? 'Program' : 'Training';
  const items = [{ label: 'Training', href: training }, { label: 'Program', href: program },
    { label: 'Builder', href: `/trainer2/dev/drafts?view=builder${builderId ? `&planId=${encodeURIComponent(builderId)}` : ''}` }, { label: 'Settings', href: '/trainer2/auth' }];
  useEffect(() => {
    const nav = dock.current;
    if (!v6Shell || !nav || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.setProperty('--trainer-v6-dock', nav.offsetHeight + 'px');
    });
    observer.observe(nav);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--trainer-v6-dock');
    };
  }, [planId]);
  if (studioEnabled && planId) {
    const reviewing = v6Shell && /^\/trainer2\/(?:dev\/executions|workout)\/[^/]+$/.test(pathname ?? '');
    const tab = params.get('view');
    const pages = [
      { name: 'Today', href: training },
      { name: 'Train', href: training + '&view=train' },
      { name: 'Progress', href: training + '&view=progress' },
      { name: 'Program', href: program },
    ] as const;
    return <header className={styles.mast}>
      <div className={styles.mastInner}>
        {v6Shell && <a className={styles.skip} href="#trainer-content">Skip to content</a>}
        <div className={styles.logo}><span><StudioIcon name="Train" /></span>Trainer{!v6Shell && <sup>03</sup>}</div>
        <nav ref={dock} aria-label="Trainer2 navigation" className={styles.tabs} style={{ bottom: bottomOffset }}>
          {pages.map(({ name, href }) => <Link key={name} href={href} prefetch={false}
            aria-current={!reviewing && (name === 'Today' ? !tab : tab === name.toLowerCase()) ? 'page' : undefined}>
            <StudioIcon name={name} />{name}
          </Link>)}
          {v6Shell && <button type="button" aria-haspopup="dialog" onClick={() => menu.current?.showModal()}>
            <span aria-hidden="true">•••</span>More
          </button>}
        </nav>
        {v6Shell ? <dialog ref={menu} aria-label="More" className={styles.more}>
          <div className={styles.moreHeader}>
            <h2>More</h2>
            <button type="button" aria-label="Close" onClick={() => menu.current?.close()}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <Link href={items[2].href} onClick={() => menu.current?.close()}>Builder</Link>
          <Link href="/trainer2/auth" onClick={() => menu.current?.close()}>Settings</Link>
          <Link href="/trainer2?view=program" onClick={() => menu.current?.close()}>Program history</Link>
        </dialog> : <details className={styles.profile}>
          <summary>Personal <span aria-hidden="true">⚙</span></summary>
          <div><Link href={items[2].href}>Builder</Link><Link href="/trainer2/auth">Settings</Link>
            <Link href="/trainer2?view=program">Program history</Link></div>
        </details>}
      </div>
    </header>;
  }
  return <nav aria-label="Trainer2 navigation" className={styles.navigation} style={{ bottom: bottomOffset }}>
      <span className={styles.brand}>{studioEnabled && <span aria-hidden="true"><NavigationIcon label="Training" /></span>}
        Trainer{studioEnabled && <sup>03</sup>}</span>
      {items.map(item => <Link key={item.label} href={item.href} prefetch={false} aria-current={active === item.label ? 'page' : undefined}
        onClick={event => { if (new URL(item.href, location.origin).href === location.href) event.preventDefault(); }}>
        <NavigationIcon label={studioEnabled && item.label === 'Training' ? 'Today' : item.label} /><span>{studioEnabled && item.label === 'Training' ? 'Today' : item.label}</span>
      </Link>)}
    </nav>;
}

function NavigationIcon({ label }: { label: string }) {
  return <svg className={styles.navIcon} aria-hidden="true" focusable="false" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {label === 'Today' && <path d="M3 10 12 3l9 7v11h-6v-7H9v7H3Z" />}
    {label === 'Training' && <g fill="currentColor" stroke="none">
      <rect x="2" y="7" width="3" height="10" rx="1.5" /><rect x="5" y="4" width="3" height="16" rx="1.5" />
      <rect x="8" y="10.5" width="8" height="3" /><rect x="16" y="4" width="3" height="16" rx="1.5" />
      <rect x="19" y="7" width="3" height="10" rx="1.5" />
    </g>}
    {label === 'Program' && <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M8 12h8M8 16h8M8 8h2" /></>}
    {label === 'Builder' && <><path d="M4 21h16M5 21v-6M10 21V9M15 21v-9M20 21V3" /></>}
    {label === 'Settings' && <><path d="m9.5 3 .5-1h4l.5 3 2 1.2 2.8-.9 2 3.4-2.3 2v2.6l2.3 2-2 3.4-2.8-.9-2 1.2-.5 3h-4l-.5-3-2-1.2-2.8.9-2-3.4 2.3-2v-2.6l-2.3-2 2-3.4 2.8.9 2-1.2z" />
      <circle cx="12" cy="12" r="3" /></>}
  </svg>;
}
