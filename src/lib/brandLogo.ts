export const DEFAULT_LOGO_SVG_SOURCE = `
<svg viewBox="0 0 120 120" width="360" height="360" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M34 92C20 82 14 66 16 48C17 38 21 30 26 24" stroke="#D97706" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M86 92C100 82 106 66 104 48C103 38 99 30 94 24" stroke="#D97706" stroke-width="3.5" stroke-linecap="round"/>
  <ellipse cx="20" cy="40" rx="5.5" ry="3" transform="rotate(-35 20 40)" fill="#F59E0B"/>
  <ellipse cx="16" cy="53" rx="5.5" ry="3" transform="rotate(-15 16 53)" fill="#F59E0B"/>
  <ellipse cx="18" cy="67" rx="5.5" ry="3" transform="rotate(10 18 67)" fill="#F59E0B"/>
  <ellipse cx="25" cy="80" rx="5.5" ry="3" transform="rotate(30 25 80)" fill="#F59E0B"/>
  <ellipse cx="100" cy="40" rx="5.5" ry="3" transform="rotate(35 100 40)" fill="#F59E0B"/>
  <ellipse cx="104" cy="53" rx="5.5" ry="3" transform="rotate(15 104 53)" fill="#F59E0B"/>
  <ellipse cx="102" cy="67" rx="5.5" ry="3" transform="rotate(-10 102 67)" fill="#F59E0B"/>
  <ellipse cx="95" cy="80" rx="5.5" ry="3" transform="rotate(-30 95 80)" fill="#F59E0B"/>
  <rect x="34" y="24" width="52" height="54" rx="10" fill="#0F4C81" stroke="#38BDF8" stroke-width="2.5"/>
  <rect x="40" y="30" width="40" height="42" rx="6" fill="#0EA5E9" fill-opacity="0.22" stroke="#BAE6FD" stroke-width="1.5"/>
  <path d="M44 58C44 55 50 54 60 57C70 54 76 55 76 58V67C76 64 70 63 60 66C50 63 44 64 44 67V58Z" fill="#FFFFFF"/>
  <path d="M60 57V66" stroke="#0F4C81" stroke-width="1.5"/>
  <path d="M60 34L62.6 41.2L70.2 41.5L64.2 46.2L66.3 53.5L60 49.3L53.7 53.5L55.8 46.2L49.8 41.5L57.4 41.2L60 34Z" fill="#FBBF24" stroke="#FFFBEB" stroke-width="1"/>
  <path d="M22 90C36 84 84 84 98 90L94 103C81 98 39 98 26 103L22 90Z" fill="#0F4C81" stroke="#F59E0B" stroke-width="1.5"/>
  <text x="60" y="97" text-anchor="middle" fill="#FFFFFF" font-size="7.2" font-weight="700" font-family="Arial, Helvetica, sans-serif" letter-spacing="0.4">BINTANG CENDEKIA</text>
</svg>
`.trim();

export const DEFAULT_LOGO_DATA_URI = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  DEFAULT_LOGO_SVG_SOURCE
)}`;

export function sanitizeLogoUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/jpeg;base64,') ||
    trimmed.startsWith('data:image/webp;base64,') ||
    trimmed.startsWith('data:image/svg+xml') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/')
  ) {
    return trimmed.slice(0, 250000);
  }
  return undefined;
}

let activeBrandLogoUrl: string | undefined = undefined;
const listeners = new Set<() => void>();

export function getActiveBrandLogoUrl(): string | undefined {
  return activeBrandLogoUrl;
}

export function subscribeBrandLogo(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function applyWebsiteFavicon(logoUrl?: string): void {
  if (typeof document === 'undefined' || !document.head) return;
  const safeUrl = sanitizeLogoUrl(logoUrl);
  const href = safeUrl || DEFAULT_LOGO_DATA_URI;
  const iconType = href.startsWith('data:image/svg+xml')
    ? 'image/svg+xml'
    : href.startsWith('data:image/jpeg')
    ? 'image/jpeg'
    : href.startsWith('data:image/webp')
    ? 'image/webp'
    : 'image/png';

  const upsertLink = (rel: string) => {
    let link = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (!link) {
      link = document.createElement('link');
      link.rel = rel;
      document.head.appendChild(link);
    }
    link.type = iconType;
    link.href = href;
  };

  upsertLink('icon');
  upsertLink('shortcut icon');
  if (safeUrl && !safeUrl.startsWith('data:image/svg+xml')) {
    upsertLink('apple-touch-icon');
  }
}

export function setActiveBrandLogoUrl(logoUrl?: string): void {
  const normalized = sanitizeLogoUrl(logoUrl);
  const changed = activeBrandLogoUrl !== normalized;
  activeBrandLogoUrl = normalized;
  applyWebsiteFavicon(normalized);
  if (changed) {
    listeners.forEach((fn) => fn());
  }
}
