/**
 * Normalize Indonesian phone input to international WhatsApp digit format (62...).
 * Returns empty string if input has fewer than 8 digits.
 */
export function normalizeWhatsAppNumber(raw?: string | null): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 8) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

/**
 * Build a safe wa.me link with prefilled message, or null when phone is invalid.
 */
export function buildWhatsAppUrl(
  rawPhone: string | null | undefined,
  message: string
): string | null {
  const normalized = normalizeWhatsAppNumber(rawPhone);
  if (!normalized) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
