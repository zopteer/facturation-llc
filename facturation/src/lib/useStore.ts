'use client';
import { useMemo, useSyncExternalStore } from 'react';
import { dataVersion, onDataChange } from './db';
import { todayISO } from './dates';

const noop = () => () => {};

/**
 * Charge des données depuis le stockage local et les recharge
 * automatiquement à chaque modification (même depuis un autre onglet).
 * Renvoie null pendant le rendu statique (pas encore de navigateur).
 * `key` : à fournir si `load` dépend d'un paramètre (ex. l'id du document).
 */
export function useStore<T>(load: () => T, key?: string | number): T | null {
  const v = useSyncExternalStore(onDataChange, dataVersion, () => -1);
  // `load` est recréée à chaque rendu : seuls la version des données et `key` comptent.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (v < 0 ? null : load()), [v, key]);
}

/** Date du jour (locale, 'YYYY-MM-DD') ; '' pendant le rendu statique. */
export function useToday(): string {
  return useSyncExternalStore(noop, todayISO, () => '');
}
