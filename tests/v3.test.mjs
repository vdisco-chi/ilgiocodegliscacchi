// v3.0 — migrazione dei temi scacchiera in localStorage (scacchi_theme_v1).
// I vecchi valori (legno/verde) e qualunque valore sconosciuto migrano a
// 'foresta' (nuovo default); i valori v3 validi restano invariati.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateTheme } from '../src/ui.mjs';

test('valori v3 validi passano invariati', () => {
  assert.equal(migrateTheme('foresta'), 'foresta');
  assert.equal(migrateTheme('minimal'), 'minimal');
  assert.equal(migrateTheme('blu'), 'blu');
});

test('vecchi valori v2 migrano a foresta (legno/verde)', () => {
  assert.equal(migrateTheme('legno'), 'foresta');
  assert.equal(migrateTheme('verde'), 'foresta');
});

test('valori sconosciuti / null / vuoti migrano a foresta', () => {
  assert.equal(migrateTheme(null), 'foresta');
  assert.equal(migrateTheme(undefined), 'foresta');
  assert.equal(migrateTheme(''), 'foresta');
  assert.equal(migrateTheme('qualsiasi'), 'foresta');
  assert.equal(migrateTheme('BLU'), 'foresta'); // case-sensitive: non è un valore valido
});
