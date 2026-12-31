import test from 'node:test';
import assert from 'node:assert/strict';
import { renderScanResult, replaceScanResult } from '../.github/scripts/scan-portable.mjs';

test('VirusTotal report replaces only the marked page section', () => {
  const before = '<header>Keep this</header>\n<!-- VT_SCAN_RESULT_START -->\nOld report\n<!-- VT_SCAN_RESULT_END -->\n<footer>Keep this too</footer>';
  const updated = replaceScanResult(before, '<p>New report</p>');

  assert.equal(updated.slice(0, updated.indexOf('<!-- VT_SCAN_RESULT_START -->')), before.slice(0, before.indexOf('<!-- VT_SCAN_RESULT_START -->')));
  assert.equal(updated.slice(updated.indexOf('<!-- VT_SCAN_RESULT_END -->') + '<!-- VT_SCAN_RESULT_END -->'.length), before.slice(before.indexOf('<!-- VT_SCAN_RESULT_END -->') + '<!-- VT_SCAN_RESULT_END -->'.length));
  assert.match(updated, /<p>New report<\/p>/);
  assert.throws(() => replaceScanResult('<main>no markers</main>', '<p>report</p>'), /marker pair/);
});

test('VirusTotal report identifies the exact ZIP and avoids claiming it is safe', () => {
  const sha256 = 'a'.repeat(64);
  const report = renderScanResult({
    sha256,
    version: '0.2.0',
    commit: 'b'.repeat(40),
    completedAt: new Date('2026-12-31T12:00:00.000Z'),
    stats: { malicious: 0, suspicious: 1, undetected: 20, harmless: 3 },
  });

  assert.match(report, new RegExp(`gui/file/${sha256}/detection`));
  assert.match(report, /0 engines malicious and 1 suspicious/);
  assert.match(report, /SHA-256 of scanned ZIP/);
  assert.match(report, /cannot guarantee that a file is safe/);
});
