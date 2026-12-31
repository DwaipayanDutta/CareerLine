import { createHash } from 'node:crypto';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import {
  extractVirusTotalSha256,
  renderLinkedScanResult,
  replaceReleaseReport,
  replaceScanResult,
} from './scan-portable.mjs';

const API_BASE = 'https://api.github.com';
const RELEASE_START = '<!-- CAREERLINE_VT_REPORT_START -->';
const RELEASE_END = '<!-- CAREERLINE_VT_REPORT_END -->';
const escapeHtml = value => String(value).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);

async function githubRequest(path, token, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'x-github-api-version': '2022-11-28',
      ...(options.headers ?? {}),
    },
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`GitHub returned an unreadable response (HTTP ${response.status})`);
  }
  if (!response.ok) throw new Error(`GitHub API failed (HTTP ${response.status}): ${data.message ?? 'request rejected'}`);
  return data;
}

function repositoryPath(repository) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('Invalid GitHub repository name');
  return `/repos/${repository}`;
}

async function getReleaseById(repository, id, token) {
  if (!/^\d+$/.test(id)) throw new Error('Missing published release ID');
  return githubRequest(`${repositoryPath(repository)}/releases/${id}`, token);
}

async function getReleaseByTag(repository, tag, token) {
  if (!tag || tag.length > 100) throw new Error('Enter a valid published release tag');
  const release = await githubRequest(`${repositoryPath(repository)}/releases/tags/${encodeURIComponent(tag)}`, token);
  if (release.tag_name !== tag || release.draft) throw new Error('The tag must identify a published GitHub Release');
  return release;
}

function renderPendingReleasePrompt(tag) {
  return [
    '<h2>VirusTotal scan report</h2>',
    `<p><strong>Report link pending for release <code>${escapeHtml(tag)}</code>.</strong></p>`,
    '<p>After scanning the exact portable asset, run the <strong>Publish VirusTotal report</strong> workflow in GitHub Actions and enter the release tag, exact asset filename, and VirusTotal report URL. The workflow checks the report SHA-256 against the uploaded asset before publishing.</p>',
  ].join('\n');
}

function renderReleaseReport({ releaseTag, assetName, sha256, reportUrl }) {
  return [
    '<h2>VirusTotal scan report</h2>',
    `<p><strong>Release:</strong> <code>${escapeHtml(releaseTag)}</code></p>`,
    `<p><strong>Verified release asset:</strong> <code>${escapeHtml(assetName)}</code></p>`,
    `<p><strong>SHA-256:</strong> <code>${sha256}</code></p>`,
    `<p><a href="${escapeHtml(reportUrl)}">Open the VirusTotal report</a></p>`,
    '<p>This report is for the exact release asset identified by the SHA-256 above. VirusTotal submissions may be shared with its security community, and a scan result cannot guarantee that a file is safe.</p>',
  ].join('\n');
}

async function hashReleaseAsset(asset) {
  let url;
  try {
    url = new URL(asset.browser_download_url);
  } catch {
    throw new Error('GitHub returned an invalid release asset URL');
  }
  if (url.protocol !== 'https:' || url.hostname !== 'github.com')
    throw new Error('GitHub returned an unexpected release asset host');

  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Could not download release asset (HTTP ${response.status})`);
  const hash = createHash('sha256');
  let size = 0;
  for await (const chunk of response.body) {
    hash.update(chunk);
    size += chunk.length;
  }
  if (size !== asset.size) throw new Error('Downloaded asset size does not match GitHub release metadata');
  return { sha256: hash.digest('hex'), size };
}

async function promptForReport({ repository, releaseId, token, summaryPath }) {
  const release = await getReleaseById(repository, releaseId, token);
  const body = replaceReleaseReport(release.body ?? '', renderPendingReleasePrompt(release.tag_name));
  await githubRequest(`${repositoryPath(repository)}/releases/${release.id}`, token, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  if (summaryPath)
    await appendFile(summaryPath, `VirusTotal report link requested for release ${release.tag_name}. Run the **Publish VirusTotal report** workflow after scanning the exact release asset.\n`);
}

async function publishReport({ repository, tag, assetName, reportUrl, token, indexFile }) {
  const reportSha256 = extractVirusTotalSha256(reportUrl);
  const release = await getReleaseByTag(repository, tag, token);
  const asset = release.assets?.find(item => item.name === assetName && item.state === 'uploaded');
  if (!asset) throw new Error(`No uploaded release asset named "${assetName}" exists on tag "${tag}"`);

  const { sha256, size } = await hashReleaseAsset(asset);
  if (sha256 !== reportSha256)
    throw new Error(`VirusTotal report hash ${reportSha256} does not match release asset SHA-256 ${sha256}`);

  const note = renderReleaseReport({ releaseTag: tag, assetName, sha256, reportUrl });
  const body = replaceReleaseReport(release.body ?? '', note);
  const page = await readFile(indexFile, 'utf8');
  const updatedPage = replaceScanResult(page, renderLinkedScanResult({
    reportUrl, releaseTag: tag, assetName, sha256, size,
  }));

  await githubRequest(`${repositoryPath(repository)}/releases/${release.id}`, token, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  await writeFile(indexFile, updatedPage, 'utf8');
  console.log(`Published VirusTotal report for ${tag}/${assetName} (${sha256})`);
}

async function main() {
  const mode = process.argv[2];
  const repository = process.env.GITHUB_REPOSITORY ?? '';
  const token = process.env.GITHUB_TOKEN ?? '';
  if (!token) throw new Error('GitHub Actions did not provide a repository token');

  if (mode === 'prompt') {
    await promptForReport({
      repository,
      releaseId: process.env.GITHUB_RELEASE_ID ?? '',
      token,
      summaryPath: process.env.GITHUB_STEP_SUMMARY,
    });
    return;
  }

  if (mode !== 'publish') throw new Error('Usage: publish-release-report.mjs <prompt|publish> [index.html]');
  const [indexFile] = process.argv.slice(3);
  const tag = process.env.RELEASE_TAG ?? '';
  const assetName = process.env.RELEASE_ASSET_NAME ?? '';
  const reportUrl = process.env.VIRUSTOTAL_REPORT_URL ?? '';
  if (!indexFile || !assetName) throw new Error('Provide the index path and exact release asset filename');
  await publishReport({ repository, tag, assetName, reportUrl, token, indexFile });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
