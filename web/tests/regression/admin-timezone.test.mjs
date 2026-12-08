import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

// Load the actual pure formatter without bootstrapping React or Supabase.
const source = readFileSync(new URL('../../src/components/admin/shared.tsx', import.meta.url), 'utf8');
const formatter = source.slice(source.indexOf('export const fmtDT'), source.indexOf('/** Date/time boxes'));
const context = vm.createContext({ Date, Intl });
vm.runInContext(stripTypeScriptTypes(formatter.replaceAll('export const ', 'var ')), context);
test('admin date/time is IST even when device is UTC', () => {
  process.env.TZ = 'UTC';
  const iso = '2026-12-08T23:15:00Z';
  assert.equal(context.fmtDT(iso), new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }));
  assert.equal(context.fmtDate(iso), new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }));
});
