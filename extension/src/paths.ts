/**
 * Safe resolution of stack-frame file paths to workspace files.
 *
 * Stack traces come from arbitrary machines and builds, so frame paths are
 * untrusted input. This module resolves a frame path to a file inside one of
 * the open workspace folders, or returns null when it cannot be resolved
 * safely. It never opens, reads, or creates anything outside the workspace.
 */
import * as fs from 'fs';
import * as path from 'path';

/** Reject control characters and drive-less UNC-style oddities outright. */
function isSuspicious(input: string): boolean {
  // eslint-disable-next-line no-control-regex
  return /[\u0000-\u001f\u007f]/.test(input);
}

/** True when `candidate` is inside (or equal to) `root`. */
export function isInsideWorkspace(candidate: string, root: string): boolean {
  const relative = path.relative(root, candidate);
  return (
    relative === '' || // identical path counts as inside
    (!relative.startsWith('..') && !path.isAbsolute(relative))
  );
}

/**
 * Resolve a frame's file path against the open workspace folders.
 *
 * - Absolute paths that already point inside a workspace folder are used.
 * - Relative paths are tried against each workspace folder; the first
 *   existing match wins.
 * - Anything escaping the workspace (`..`), suspicious, or missing returns
 *   null so callers can show the path as plain text instead of navigating.
 */
export function resolveFramePath(
  frameFile: string | null | undefined,
  workspaceFolders: readonly string[],
  fileExists: (p: string) => boolean = fs.existsSync
): string | null {
  if (!frameFile || isSuspicious(frameFile)) {
    return null;
  }
  let candidate = frameFile.trim();
  // Stack frames sometimes carry file:// URLs (Node ESM traces).
  if (candidate.startsWith('file://')) {
    candidate = candidate.replace(/^file:\/\//, '');
    if (process.platform === 'win32' && /^\/[A-Za-z]:/.test(candidate)) {
      candidate = candidate.slice(1);
    }
  }
  if (isSuspicious(candidate) || candidate.length === 0) {
    return null;
  }

  const roots = workspaceFolders.filter((r) => typeof r === 'string' && r.length > 0);
  if (roots.length === 0) {
    return null;
  }

  if (path.isAbsolute(candidate)) {
    const normalized = path.normalize(candidate);
    for (const root of roots) {
      if (isInsideWorkspace(normalized, path.normalize(root))) {
        return fileExists(normalized) ? normalized : null;
      }
    }
    return null;
  }

  for (const root of roots) {
    const joined = path.resolve(root, candidate);
    if (!isInsideWorkspace(joined, path.normalize(root))) {
      continue; // escapes via .. — refuse
    }
    if (fileExists(joined)) {
      return joined;
    }
  }
  return null;
}