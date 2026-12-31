import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractVirusTotalSha256,
  renderLinkedScanResult,
  renderScanResult,
  replaceReleaseReport,
  replaceScanResult,
} from '../.github/scripts/scan-portable.mjs';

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

test('manual VirusTotal links are restricted to file reports and verified against the asset hash', () => {
  const sha256 = 'c'.repeat(64);
  const url = `https://www.virustotal.com/gui/file/${sha256}/detection?nocache=1`;
  assert.equal(extractVirusTotalSha256(url), sha256);
  assert.throws(() => extractVirusTotalSha256(`https://evil.example/gui/file/${sha256}/detection`), /HTTPS VirusTotal/);
  assert.throws(() => renderLinkedScanResult({
    reportUrl: url, releaseTag: 'v0.2.0', assetName: 'portable.zip', sha256: 'd'.repeat(64), size: 12,
  }), /does not match/);

  const content = renderLinkedScanResult({
    reportUrl: url, releaseTag: 'v0.2.0', assetName: '<portable>.zip', sha256, size: 12,
  });
  assert.match(content, /&lt;portable&gt;\.zip/);
  assert.match(content, new RegExp(sha256));
});

test('release notes replace only their marked VirusTotal report block', () => {
  const initial = replaceReleaseReport('Original notes', '<p>Report pending</p>');
  const revised = replaceReleaseReport(initial, '<p>Report published</p>');

  assert.match(revised, /^Original notes/);
  assert.match(revised, /<p>Report published<\/p>/);
  assert.doesNotMatch(revised, /Report pending/);
  assert.throws(() => replaceReleaseReport('<!-- CAREERLINE_VT_REPORT_START -->broken', 'x'), /marker pair/);
});
