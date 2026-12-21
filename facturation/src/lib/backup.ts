// Protection des données : sauvegarde en un clic, rappel au bon moment, et
// demande au navigateur de ne jamais effacer les factures (stockage « persistant »).
import { exportData, markBackupDone } from './db';
import { daysBetween } from './dates';
import type { DocumentRow } from './types';

export interface BackupReminder {
  /** Aucune sauvegarde n'a jamais été téléchargée. */
  never: boolean;
  /** Jours depuis la dernière sauvegarde. */
  days: number;
  /** Documents créés depuis la dernière sauvegarde. */
  newDocs: number;
}

/**
 * Faut-il rappeler de sauvegarder ? (null = non)
 * - jamais sauvegardé alors qu'il y a des données ;
 * - plus de 14 jours sans sauvegarde ;
 * - au moins 7 jours, et des documents créés depuis.
 */
export function backupReminder(
  hasData: boolean, lastBackupAt: string | null, docs: Pick<DocumentRow, 'created_at'>[], today: string,
): BackupReminder | null {
  if (!hasData) return null;
  if (!lastBackupAt) return { never: true, days: 0, newDocs: docs.length };
  const days = daysBetween(lastBackupAt.slice(0, 10), today);
  const newDocs = docs.filter((d) => d.created_at > lastBackupAt).length;
  return days > 14 || (newDocs > 0 && days >= 7) ? { never: false, days, newDocs } : null;
}

export function backupFilename(date = new Date()): string {
  return `facturation-wail-sauvegarde-${date.toISOString().slice(0, 10)}.json`;
}

/** Télécharge toutes les données (fichier .json) et note la date de sauvegarde. */
export function downloadBackup(): void {
  const url = URL.createObjectURL(new Blob([exportData()], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: backupFilename() });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  markBackupDone();
}

/**
 * Demande au navigateur de ne pas effacer les données de l'appli quand il
 * manque de place. Renvoie true si c'est accordé, false si refusé, null si
 * le navigateur ne sait pas le faire.
 */
export async function requestPersistentStorage(): Promise<boolean | null> {
  const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!storage?.persist || !storage.persisted) return null;
  try {
    return (await storage.persisted()) || (await storage.persist());
  } catch {
    return null;
  }
}

/** iPhone ou iPad (y compris iPad qui se présente comme un Mac). */
export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** Ouverte depuis l'icône de l'écran d'accueil (appli installée) plutôt que dans le navigateur. */
export function isInstalledApp(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
