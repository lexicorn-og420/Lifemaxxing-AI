import { BlobReader, BlobWriter, ZipReader, ZipWriter, type FileEntry } from '@zip.js/zip.js';

export type ArchiveFilterPlatform =
  | 'linkedin'
  | 'instagram'
  | 'facebook'
  | 'youtube'
  | 'threads'
  | 'x';

export interface ArchiveFilterStats {
  originalFileName: string;
  originalSizeBytes: number;
  filteredSizeBytes: number;
  totalEntriesScanned: number;
  keptCount: number;
  skippedMediaCount: number;
  skippedOtherCount: number;
  keptSamples: string[];
  wasFiltered: boolean;
}

export interface FilteredArchiveResult {
  file: File;
  stats: ArchiveFilterStats;
}

// Keep safely below server limits (MAX_ZIP_ENTRIES=250, MAX_UPLOAD_BYTES=20MB, MAX_ENTRY=15MB, MAX_TOTAL=45MB)
const MAX_KEPT_ENTRIES = 180;
const MAX_SINGLE_ENTRY_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;
const MAX_CLIENT_UPLOAD_BYTES = 19 * 1024 * 1024;
const MAX_SAFE_ENTRY_RATIO = 120;

const MEDIA_OR_BINARY_EXTS = new Set([
  'jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'avif', 'bmp', 'tif', 'tiff', 'svg', 'ico',
  'mp4', 'mov', 'm4v', 'avi', 'mkv', 'webm', '3gp', 'flv', 'wmv',
  'mp3', 'wav', 'ogg', 'opus', 'aac', 'm4a', 'flac', 'wma',
  'pdf', 'zip', 'tar', 'gz', 'rar', '7z', 'bin', 'dat', 'db', 'sqlite',
  'ttf', 'otf', 'woff', 'woff2', 'eot', 'srt', 'vtt', 'css', 'map',
]);

export function formatArchiveBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * Safely parse an API response as JSON, turning unexpected HTML error pages
 * (e.g. proxy 413 Request Entity Too Large, 502, 504) into readable error messages.
 */
export async function readApiJson<T>(res: Response, fallbackMessage = 'Request failed.'): Promise<T> {
  const raw = await res.text();
  if (!raw.trim()) {
    if (!res.ok) throw new Error(`${fallbackMessage} (HTTP ${res.status})`);
    return {} as T;
  }

  const contentType = res.headers.get('content-type') || '';
  const looksHtml = /^\s*</.test(raw) || contentType.includes('text/html');

  if (looksHtml) {
    if (res.status === 413) {
      throw new Error(
        'Upload payload exceeded the server size limit (HTTP 413). For large ZIP exports (1 GB+), please upload the .zip directly so we can filter out photos & videos in your browser first.'
      );
    }
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(`The server timed out or was temporarily unavailable (HTTP ${res.status}). Please retry in a moment.`);
    }
    throw new Error(`Server returned an unexpected HTML response (HTTP ${res.status}). Please retry or check your file format.`);
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(`${fallbackMessage} (HTTP ${res.status})`);
  }
}

function getExt(path: string): string {
  const base = path.split('/').pop() || path;
  const idx = base.lastIndexOf('.');
  return idx >= 0 ? base.slice(idx + 1).toLowerCase() : '';
}

function sanitizeZipPath(rawPath: string): string | null {
  if (!rawPath || rawPath.includes('\0')) return null;
  const normalized = rawPath.replace(/\\/g, '/').trim();
  if (!normalized || normalized.startsWith('/') || normalized.startsWith('~')) return null;
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  if (segments.some((s) => s === '..')) return null;
  if (normalized.startsWith('__MACOSX/') || segments.some((s) => s.startsWith('.'))) return null;
  return segments.join('/');
}

function getSupportedExts(platform: ArchiveFilterPlatform): Set<string> {
  if (platform === 'x') return new Set(['json', 'js', 'csv', 'html', 'htm']);
  return new Set(['json', 'csv', 'html', 'htm']);
}

/**
 * Score relevance so that when an export has hundreds of JSON/HTML files
 * (e.g. Instagram/Facebook/Takeout), we prioritize the exact signal-rich files
 * Lifemaxxing AI parses first and skip noisy logs / giant media folders.
 * Lower return value = skipped immediately; higher = kept with higher priority.
 */
function scoreEntryRelevance(platform: ArchiveFilterPlatform, cleanPath: string): number {
  const lower = cleanPath.toLowerCase();
  const ext = getExt(lower);

  if (MEDIA_OR_BINARY_EXTS.has(ext)) return -1;
  if (!getSupportedExts(platform).has(ext)) return -1;

  // Always skip pure asset subtrees; do NOT skip `media/` because Meta stores
  // posts_1.json, reels.json, and stories.json inside `your_instagram_activity/media/`.
  // Actual photos/videos/audio are already excluded above by MEDIA_OR_BINARY_EXTS.
  if (/(^|\/)(stickers|avatars|gifs|thumbnails|fonts)(\/|$)/.test(lower)) {
    return -1;
  }

  // Prefer structured JSON/CSV/JS over HTML duplicates (Meta exports sometimes include both)
  const formatBonus = ext === 'json' || ext === 'csv' || ext === 'js' ? 20 : 5;

  if (platform === 'instagram') {
    // Skip low-value device/telemetry/ad plumbing files
    if (/(^|\/)(security_and_login_information|device_information|autofill|ads_information|apps_and_websites_off_of_instagram|logging_settings|past_instagram_insights\/audience|monetization\/|shopping\/)/.test(lower)) {
      return -1;
    }
    // High-signal core files
    if (/(posts_|posts\.json|reels\.json|stories\.json|archived_posts|profile_information|personal_information|account_information)/.test(lower)) {
      return 100 + formatBonus;
    }
    if (/(post_comments|reels_comments|comments_|liked_posts|liked_comments|saved_posts|saved_collections|followers_|following\.json|close_friends|recently_unfollowed|pending_follow)/.test(lower)) {
      return 85 + formatBonus;
    }
    if (/(your_instagram_activity|content\/|connections\/|personal_information\/|logged_information\/)/.test(lower)) {
      // Deprioritize individual DM thread files so posts/comments/likes/connections always win space
      if (/messages\/(inbox|message_requests|e2ee_cutover|filtered_threads)\//.test(lower)) {
        return 15 + formatBonus;
      }
      return 60 + formatBonus;
    }
    if (/(search|topics|events|notes|threads)/.test(lower)) {
      return 45 + formatBonus;
    }
    return 25 + formatBonus;
  }

  if (platform === 'facebook' || platform === 'threads') {
    if (/(^|\/)(security_and_login_information|ads_information|off_facebook_activity|device_information)/.test(lower)) {
      return -1;
    }
    if (/(your_posts|posts_|threads_and_replies|profile_information|personal_information|events)/.test(lower)) {
      return 100 + formatBonus;
    }
    if (/(comments|likes_and_reactions|liked_threads|saved_|friends|followers|following)/.test(lower)) {
      return 80 + formatBonus;
    }
    if (/messages\/inbox\//.test(lower)) {
      return 15 + formatBonus;
    }
    return 40 + formatBonus;
  }

  if (platform === 'youtube') {
    if (/(watch-history|search-history|subscriptions|comments|videos|playlists|channels)/.test(lower)) {
      return 100 + formatBonus;
    }
    return 35 + formatBonus;
  }

  if (platform === 'x') {
    if (/(data\/)?(tweets|tweet|profile|account|like|follower|following|note-tweet|community-tweet)/.test(lower)) {
      return 100 + formatBonus;
    }
    if (/(direct-messages|ad-impressions|ad-engagements|ip-audit|connected-application)/.test(lower)) {
      return -1;
    }
    return 35 + formatBonus;
  }

  // LinkedIn
  if (/(profile|positions|education|shares|posts|comments|reactions|connections|skills|certifications|honors|projects|recommendations)/.test(lower)) {
    return 100 + formatBonus;
  }
  return 40 + formatBonus;
}

/**
 * Filter a ZIP export (including 1 GB+ ZIP64 Instagram archives) right in the browser
 * using random-access BlobReader (File.slice) so photos/videos are never loaded into RAM
 * or uploaded to the server. Only relevant text/metadata entries are repacked into a tiny ZIP.
 */
export async function filterArchiveInBrowser(
  file: File,
  platform: ArchiveFilterPlatform,
  onProgress?: (message: string) => void
): Promise<FilteredArchiveResult> {
  const ext = getExt(file.name);

  if (ext !== 'zip') {
    if (file.size > MAX_CLIENT_UPLOAD_BYTES) {
      throw new Error(
        `"${file.name}" is ${formatArchiveBytes(file.size)}, exceeding the 19 MB single-file limit. Please upload a smaller export file or ZIP archive.`
      );
    }
    return {
      file,
      stats: {
        originalFileName: file.name,
        originalSizeBytes: file.size,
        filteredSizeBytes: file.size,
        totalEntriesScanned: 1,
        keptCount: 1,
        skippedMediaCount: 0,
        skippedOtherCount: 0,
        keptSamples: [file.name],
        wasFiltered: false,
      },
    };
  }

  onProgress?.(`Scanning ${formatArchiveBytes(file.size)} archive in your browser (skipping media)...`);

  const zipReader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  try {
    const entries = await zipReader.getEntries();

    let totalEntriesScanned = 0;
    let skippedMediaCount = 0;
    let skippedOtherCount = 0;

    const candidates: Array<{
      entry: FileEntry;
      cleanPath: string;
      score: number;
      uncompressedSize: number;
    }> = [];

    for (const entry of entries) {
      if (entry.directory) continue;
      totalEntriesScanned++;

      const cleanPath = sanitizeZipPath(entry.filename);
      if (!cleanPath) {
        skippedOtherCount++;
        continue;
      }

      const entryExt = getExt(cleanPath);
      if (MEDIA_OR_BINARY_EXTS.has(entryExt)) {
        skippedMediaCount++;
        continue;
      }

      const score = scoreEntryRelevance(platform, cleanPath);
      if (score < 0) {
        if (/(^|\/)(media|photos|videos|stories_media|audio|stickers|avatars|gifs)(\/|$)/i.test(cleanPath)) {
          skippedMediaCount++;
        } else {
          skippedOtherCount++;
        }
        continue;
      }

      // Skip excessively large individual JSON/HTML blobs or suspicious zip-bomb ratios
      const uncompressedSize = entry.uncompressedSize ?? 0;
      const compressedSize = entry.compressedSize ?? 0;
      if (uncompressedSize > MAX_SINGLE_ENTRY_BYTES) {
        skippedOtherCount++;
        continue;
      }
      if (
        compressedSize > 0 &&
        uncompressedSize > 5 * 1024 * 1024 &&
        uncompressedSize / compressedSize > MAX_SAFE_ENTRY_RATIO
      ) {
        skippedOtherCount++;
        continue;
      }

      candidates.push({ entry, cleanPath, score, uncompressedSize });
    }

    // Prioritize highest-signal files first, then smaller files within same priority
    candidates.sort((a, b) => b.score - a.score || a.uncompressedSize - b.uncompressedSize);

    // Avoid keeping HTML duplicates when the matching JSON exists (common in Meta archives)
    const jsonBaseNames = new Set(
      candidates
        .filter((c) => getExt(c.cleanPath) === 'json')
        .map((c) => c.cleanPath.replace(/\.json$/i, '').toLowerCase())
    );

    const selected: typeof candidates = [];
    let selectedBytes = 0;

    for (const cand of candidates) {
      const candExt = getExt(cand.cleanPath);
      if (candExt === 'html' || candExt === 'htm') {
        const base = cand.cleanPath.replace(/\.(html|htm)$/i, '').toLowerCase();
        if (jsonBaseNames.has(base)) {
          skippedOtherCount++;
          continue;
        }
      }
      if (selected.length >= MAX_KEPT_ENTRIES) {
        skippedOtherCount++;
        continue;
      }
      if (selectedBytes + cand.uncompressedSize > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        skippedOtherCount++;
        continue;
      }
      selected.push(cand);
      selectedBytes += cand.uncompressedSize;
    }

    if (selected.length === 0) {
      throw new Error(
        `No relevant text/activity files were found inside "${file.name}" (${skippedMediaCount} media files and ${skippedOtherCount} other files skipped). If your export was split into multiple ZIP parts, upload the part containing JSON/CSV/HTML data files.`
      );
    }

    onProgress?.(
      `Extracting ${selected.length} relevant file${selected.length === 1 ? '' : 's'} (skipping ${skippedMediaCount.toLocaleString()} media files)...`
    );

    const blobWriter = new BlobWriter('application/zip');
    const zipWriter = new ZipWriter(blobWriter);
    const keptSamples: string[] = [];
    let writtenCount = 0;
    let totalWrittenBytes = 0;

    for (let i = 0; i < selected.length; i++) {
      const item = selected[i];
      if (!item.entry.getData) continue;
      if (i % 10 === 0 || i === selected.length - 1) {
        onProgress?.(
          `Packing relevant data ${i + 1}/${selected.length} (skipped ${skippedMediaCount.toLocaleString()} media files)...`
        );
      }

      // Guard actual decompressed blob size in case entry metadata was inaccurate
      const rawBlob = await item.entry.getData(new BlobWriter());
      if (rawBlob.size > MAX_SINGLE_ENTRY_BYTES) {
        skippedOtherCount++;
        continue;
      }
      if (totalWrittenBytes + rawBlob.size > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        skippedOtherCount++;
        continue;
      }

      await zipWriter.add(item.cleanPath, new BlobReader(rawBlob), { level: 1 });
      writtenCount++;
      totalWrittenBytes += rawBlob.size;
      if (keptSamples.length < 6) {
        keptSamples.push(item.cleanPath);
      }
    }

    if (writtenCount === 0) {
      throw new Error(
        `No readable data files remained after filtering "${file.name}". Please ensure this is an official ${platform} export archive.`
      );
    }

    const filteredBlob = await zipWriter.close();

    if (filteredBlob.size > MAX_CLIENT_UPLOAD_BYTES) {
      throw new Error(
        `Even after removing ${skippedMediaCount.toLocaleString()} media files, the extracted data is ${formatArchiveBytes(filteredBlob.size)} (over 19 MB). Try exporting a shorter date range or uploading individual JSON/CSV files.`
      );
    }

    const filteredFileName = file.name.toLowerCase().endsWith('.zip')
      ? file.name
      : `${file.name}.zip`;
    const filteredFile = new File([filteredBlob], filteredFileName, {
      type: 'application/zip',
    });

    return {
      file: filteredFile,
      stats: {
        originalFileName: file.name,
        originalSizeBytes: file.size,
        filteredSizeBytes: filteredFile.size,
        totalEntriesScanned,
        keptCount: writtenCount,
        skippedMediaCount,
        skippedOtherCount,
        keptSamples,
        wasFiltered: true,
      },
    };
  } finally {
    await zipReader.close().catch(() => undefined);
  }
}
