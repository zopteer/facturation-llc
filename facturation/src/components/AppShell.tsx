'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { hasAnyData, StorageFullError } from '@/lib/db';
import { requestPersistentStorage } from '@/lib/backup';

const NAV = [
  { href: '/', label: 'Tableau de bord' },
  { href: '/documents', label: 'Documents' },
  { href: '/clients', label: 'Clients' },
  { href: '/catalogue', label: 'Catalogue' },
  { href: '/stats', label: 'Statistiques' },
  { href: '/settings', label: 'Réglages' },
];

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';
export const APP_NAME = 'Facturation Wail';

/** Affiche une alerte claire si le stockage du navigateur est plein,
 *  et enregistre le service worker (appli installable, hors ligne). */
function useAppRuntime() {
  useEffect(() => {
    const onError = (e: ErrorEvent | PromiseRejectionEvent) => {
      const err = 'reason' in e ? e.reason : e.error;
      if (err instanceof StorageFullError) {
        e.preventDefault();
        alert(err.message);
      }
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onError);
    // Demande au navigateur de ne jamais effacer les factures (dès qu'il y en a,
    // pour ne pas solliciter un simple visiteur).
    if (hasAnyData()) requestPersistentStorage();
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register(`${BASE_PATH}/sw.js`, { scope: `${BASE_PATH}/` }).catch(() => {});
    }
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onError);
    };
  }, []);
}

function Brand() {
  return (
    <div className="mb-6 border-b border-line pb-5">
      <div className="flex items-center gap-2">
        <span className="inline-block h-2.5 w-2.5 rounded-full bg-cyan"
          style={{ boxShadow: '0 0 12px 2px var(--cyan)' }} />
        <p className="font-display text-xl font-semibold tracking-wide text-sheet">{APP_NAME}</p>
      </div>
      <p className="eyebrow mt-2">Factures · devis · paiements</p>
    </div>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Le menu mobile reste ouvert tant qu'on est sur la page où on l'a ouvert.
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuOpen = menuPath === pathname;
  const setMenuOpen = (open: boolean) => setMenuPath(open ? pathname : null);
  useAppRuntime();

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

  const links = NAV.map((item) => {
    const active = isActive(item.href);
    return (
      <Link key={item.href} href={item.href}
        className={`relative rounded-md border-l-2 px-3 py-2 text-sm transition-colors ${
          active
            ? 'border-cyan bg-[rgba(61,240,228,0.1)] font-semibold text-cyan'
            : 'border-transparent text-sheet/60 hover:bg-white/5 hover:text-sheet'
        }`}
        style={active ? { boxShadow: 'inset 0 0 20px -10px var(--cyan)' } : undefined}>
        {item.label}
      </Link>
    );
  });

  return (
    <div className="min-h-screen md:flex">
      {/* Rail latéral desktop */}
      <aside className="hidden w-60 shrink-0 flex-col gap-1 border-r border-line bg-rail p-5 md:flex">
        <Brand />
        {links}
      </aside>

      {/* En-tête mobile */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-rail px-4 py-3 md:hidden"
        style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top))' }}>
        <div className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-cyan" style={{ boxShadow: '0 0 10px 2px var(--cyan)' }} />
          <p className="font-display text-lg font-semibold text-sheet">{APP_NAME}</p>
        </div>
        <button onClick={() => setMenuOpen(true)} aria-label="Ouvrir le menu" className="p-1 text-sheet">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
      </header>

      {/* Panneau mobile */}
      {menuOpen && (
        <div className="fixed inset-0 z-30 md:hidden">
          <div className="drawer-overlay absolute inset-0 bg-black/60" onClick={() => setMenuOpen(false)} />
          <div className="drawer-panel absolute inset-y-0 left-0 flex w-64 flex-col gap-1 border-r border-line bg-rail p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="inline-block h-2 w-2 rounded-full bg-cyan" style={{ boxShadow: '0 0 10px 2px var(--cyan)' }} />
                <p className="font-display text-lg font-semibold text-sheet">{APP_NAME}</p>
              </div>
              <button onClick={() => setMenuOpen(false)} aria-label="Fermer le menu" className="p-1 text-sheet/70 hover:text-sheet">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <line x1="5" y1="5" x2="19" y2="19" /><line x1="19" y1="5" x2="5" y2="19" />
                </svg>
              </button>
            </div>
            <p className="eyebrow mb-3 border-b border-line pb-3">Factures · devis · paiements</p>
            {links}
          </div>
        </div>
      )}

      <main className="flex-1 p-4 md:p-8"
        style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))' }}>
        {children}
      </main>
    </div>
  );
}
