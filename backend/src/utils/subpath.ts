import { HttpError } from './errors';

/**
 * Validates and normalizes a relative destination subpath.
 * Rejects leading slashes, backslashes, and `..` path traversal segments.
 */
export function normalizeSubpath(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return '';
  }

  if (trimmed.startsWith('/') || trimmed.startsWith('\\')) {
    throw new HttpError(400, 'INVALID_SUBPATH', 'Subpath must be relative and cannot start with "/"');
  }

  const normalized = trimmed.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/+$/, '');
  const segments = normalized.split('/');

  if (segments.some((seg) => seg === '..' || seg === '.')) {
    throw new HttpError(400, 'INVALID_SUBPATH', 'Subpath cannot contain "." or ".." segments');
  }

  return normalized;
}
