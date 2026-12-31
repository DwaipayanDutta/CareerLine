import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { appendFile, readFile, stat, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';

const API_BASE = 'https://www.virustotal.com/api/v3';
const START = '<!-- VT_SCAN_RESULT_START -->';
const END = '<!-- VT_SCAN_RESULT_END -->';
const RELEASE_START = '<!-- CAREERLINE_VT_REPORT_START -->';
const RELEASE_END = '<!-- CAREERLINE_VT_REPORT_END -->';
const MAX_FILE_SIZE = 650_000_000;
const LARGE_FILE_SIZE = 32_000_000;

const html = value => String(value).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);

export function replaceScanResult(page, content) {
  const start = page.indexOf(START);
  const end = page.indexOf(END);
  if (start < 0 || start !== page.lastIndexOf(START) || end < 0 || end !== page.lastIndexOf(END) || end < start)
    throw new Error('index.html must contain exactly one valid VirusTotal report marker pair');
  return `${page.slice(0, start + START.length)}\n${content}\n${page.slice(end)}`;
}

export function extractVirusTotalSha256(reportUrl) {
  let url;
  try {
    url = new URL(reportUrl);
  } catch {
    throw new Error('Enter a valid VirusTotal file report URL');
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
    !['virustotal.com', 'www.virustotal.com'].includes(url.hostname))
    throw new Error('The report URL must be an HTTPS VirusTotal link');
  const match = url.pathname.match(/^\/gui\/file\/([a-f0-9]{64})(?:\/detection)?\/?$/i);
  if (!match) throw new Error('The report URL must identify a VirusTotal file SHA-256');
  return match[1].toLowerCase();
}

export function renderLinkedScanResult({ reportUrl, releaseTag, assetName, sha256, size }) {
  if (extractVirusTotalSha256(reportUrl) !== sha256.toLowerCase())
    throw new Error('The VirusTotal report SHA-256 does not match the release asset');
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error('Invalid release asset size');
  return [
    `<p>VirusTotal report for CareerLine release <code>${html(releaseTag)}</code>, asset <code>${html(assetName)}</code> (${size.toLocaleString('en-US')} bytes).</p>`,
    `<p><a class="btn" href="${html(reportUrl)}">Open the VirusTotal report</a></p>`,
    `<p><strong>SHA-256 of the verified release asset:</strong> <code>${sha256}</code></p>`,
    '<p>The report URL SHA-256 was checked against the exact GitHub release asset. VirusTotal submissions may be shared with its security community, and a scan result cannot guarantee that a file is safe.</p>',
  ].join('\n');
}

export function replaceReleaseReport(body, content) {
  const start = body.indexOf(RELEASE_START);
  const end = body.indexOf(RELEASE_END);
  if (start < 0 && end < 0) return `${body.trimEnd()}\n\n${RELEASE_START}\n${content}\n${RELEASE_END}\n`;
  if (start < 0 || start !== body.lastIndexOf(RELEASE_START) || end < 0 || end !== body.lastIndexOf(RELEASE_END) || end < start)
    throw new Error('Release notes contain an invalid VirusTotal report marker pair');
  return `${body.slice(0, start + RELEASE_START.length)}\n${content}\n${body.slice(end)}`;
}

export function renderScanResult({ sha256, version, commit, completedAt, stats }) {
  if (!/^[a-f0-9]{64}$/i.test(sha256)) throw new Error('Invalid VirusTotal file SHA-256');
  if (!/^[a-f0-9]{7,40}$/i.test(commit)) throw new Error('Invalid source commit');

  const counts = Object.fromEntries(Object.entries(stats).map(([key, value]) => {
    const count = Number(value);
    if (!Number.isSafeInteger(count) || count < 0) throw new Error(`Invalid VirusTotal count for ${key}`);
    return [key, count];
  }));
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (!total) throw new Error('VirusTotal returned no engine results');

  const malicious = counts.malicious ?? 0;
  const suspicious = counts.suspicious ?? 0;
  const findings = malicious || suspicious
    ? `The analysis marked ${malicious} engines malicious and ${suspicious} suspicious (${total} engine results).`
    : `No engines flagged the archive as malicious or suspicious among ${total} engine results.`;
  const reportUrl = `https://www.virustotal.com/gui/file/${sha256}/detection`;
  const timestamp = completedAt.toISOString();

  return [
    `<p>An automated VirusTotal analysis completed at <time datetime="${timestamp}">${timestamp}</time> for CareerLine Windows portable ${html(version)} (source commit <code>${commit.slice(0, 7)}</code>).</p>`,
    `<p><strong>VirusTotal:</strong> <a href="${reportUrl}">${findings}</a></p>`,
    `<p><strong>SHA-256 of scanned ZIP:</strong> <code>${sha256}</code></p>`,
    '<p>This report covers only the exact ZIP hash above. VirusTotal submissions may be shared with its security community. A scan result cannot guarantee that a file is safe.</p>',
  ].join('\n');
}

async function responseJson(response) {
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`VirusTotal returned an unreadable response (HTTP ${response.status})`);
  }
  if (!response.ok) {
    const message = body?.error?.message ?? `HTTP ${response.status}`;
    throw new Error(`VirusTotal request failed: ${message}`);
  }
  return body;
}

async function apiRequest(apiKey, url, options = {}) {
  const { headers = {}, ...request } = options;
  const response = await fetch(url, {
    ...request,
    headers: { 'x-apikey': apiKey, ...headers },
  });
  return responseJson(response);
}

async function sha256File(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function submitFile(file, fileSize, apiKey) {
  const form = new FormData();
  const bytes = await readFile(file);
  form.append('file', new Blob([bytes], { type: 'application/zip' }), basename(file));

  if (fileSize <= LARGE_FILE_SIZE)
    return apiRequest(apiKey, `${API_BASE}/files`, { method: 'POST', body: form });

  const { data: uploadUrl } = await apiRequest(apiKey, `${API_BASE}/files/upload_url`);
  if (typeof uploadUrl !== 'string') throw new Error('VirusTotal did not provide a large-file upload URL');
  const target = new URL(uploadUrl);
  if (target.protocol === 'http:' && target.hostname === 'www.virustotal.com') target.protocol = 'https:';
  if (target.protocol !== 'https:' || !(target.hostname === 'virustotal.com' || target.hostname.endsWith('.virustotal.com')))
    throw new Error('VirusTotal returned an unexpected upload URL');

  return responseJson(await fetch(target, { method: 'POST', body: form }));
}

async function waitForAnalysis(id, apiKey) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const { data } = await apiRequest(apiKey, `${API_BASE}/analyses/${encodeURIComponent(id)}`);
    if (data?.attributes?.status === 'completed') return data.attributes;
    await new Promise(resolve => setTimeout(resolve, 30_000));
  }
  throw new Error('VirusTotal analysis did not complete within 30 minutes');
}

async function main() {
  const [zipFile, indexFile, version, commit] = process.argv.slice(2);
  const apiKey = process.env.VIRUSTOTAL_API_KEY;
  if (!zipFile || !indexFile || !version || !commit) throw new Error('Usage: scan-portable.mjs <zip> <index.html> <version> <commit>');
  if (!apiKey) throw new Error('Set the VIRUSTOTAL_API_KEY GitHub Actions secret before running this scan');

  const fileSize = (await stat(zipFile)).size;
  if (!fileSize || fileSize > MAX_FILE_SIZE) throw new Error('Portable ZIP must be between 1 byte and 650 MB for VirusTotal upload');

  const sha256 = await sha256File(zipFile);
  const submitted = await submitFile(zipFile, fileSize, apiKey);
  const analysisId = submitted?.data?.id;
  if (typeof analysisId !== 'string') throw new Error('VirusTotal did not return an analysis ID');

  const analysis = await waitForAnalysis(analysisId, apiKey);
  const stats = analysis.stats;
  if (!stats || typeof stats !== 'object') throw new Error('VirusTotal analysis did not include engine statistics');

  const report = renderScanResult({ sha256, version, commit, completedAt: new Date(), stats });
  const page = await readFile(indexFile, 'utf8');
  await writeFile(indexFile, replaceScanResult(page, report), 'utf8');

  const output = process.env.GITHUB_OUTPUT;
  if (output) await appendFile(output, `malicious=${Number(stats.malicious ?? 0)}\nsuspicious=${Number(stats.suspicious ?? 0)}\n`);
  console.log(`VirusTotal analysis completed for SHA-256 ${sha256}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
