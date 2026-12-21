import { describe, expect, it } from 'vitest';
import { backupFilename, backupReminder } from './backup';

const doc = (created_at: string) => ({ created_at });

describe('rappel de sauvegarde', () => {
  it('rien à rappeler sans données', () => {
    expect(backupReminder(false, null, [], '2026-12-21')).toBeNull();
  });

  it('jamais sauvegardé : rappel', () => {
    expect(backupReminder(true, null, [doc('2026-12-20T10:00:00.000Z')], '2026-12-21'))
      .toEqual({ never: true, days: 0, newDocs: 1 });
  });

  it('sauvegarde récente sans nouveau document : pas de rappel', () => {
    expect(backupReminder(true, '2026-12-18T09:00:00.000Z', [doc('2026-12-01T10:00:00.000Z')], '2026-12-21')).toBeNull();
  });

  it('nouveaux documents mais sauvegarde de moins de 7 jours : pas encore', () => {
    expect(backupReminder(true, '2026-12-16T09:00:00.000Z', [doc('2026-12-20T10:00:00.000Z')], '2026-12-21')).toBeNull();
  });

  it('7 jours et des documents créés depuis : rappel avec le nombre', () => {
    const docs = [doc('2026-12-01T10:00:00.000Z'), doc('2026-12-15T10:00:00.000Z'), doc('2026-12-20T08:00:00.000Z')];
    expect(backupReminder(true, '2026-12-14T09:00:00.000Z', docs, '2026-12-21')).toEqual({ never: false, days: 7, newDocs: 2 });
  });

  it('plus de 14 jours : rappel même sans nouveau document', () => {
    expect(backupReminder(true, '2026-12-01T09:00:00.000Z', [doc('2026-11-30T10:00:00.000Z')], '2026-12-21'))
      .toEqual({ never: false, days: 20, newDocs: 0 });
  });

  it('14 jours pile sans nouveau document : pas encore', () => {
    expect(backupReminder(true, '2026-12-07T09:00:00.000Z', [], '2026-12-21')).toBeNull();
  });

  it('un document créé le jour même, juste après la sauvegarde, compte', () => {
    expect(backupReminder(true, '2026-12-01T09:00:00.000Z', [doc('2026-12-01T09:30:00.000Z')], '2026-12-21')?.newDocs).toBe(1);
  });
});

describe('nom du fichier de sauvegarde', () => {
  it('porte la date du jour', () => {
    expect(backupFilename(new Date('2026-12-21T15:00:00Z'))).toBe('facturation-wail-sauvegarde-2026-12-21.json');
  });
});
