const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

/**
 * Formats an ISO YYYY-MM-DD date string into Indonesian long format (e.g. "14 Mei 2006")
 * without local-timezone off-by-one shifts.
 */
export function formatIndonesianBirthDate(isoDate?: string): string {
  const raw = String(isoDate || '').trim();
  if (!raw) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return raw;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const day = String(Number(match[3])).padStart(2, '0');
  const monthName = MONTHS_ID[monthIdx];
  if (!monthName) return raw;
  return `${day} ${monthName} ${year}`;
}

/**
 * Combines separate Tempat Lahir & Tanggal Lahir (ISO YYYY-MM-DD) into a single
 * display string ("Pekanbaru, 14 Mei 2006") for backwards-compatible fields.
 */
export function formatBirthPlaceDate(
  birthPlace?: string,
  birthDate?: string
): string {
  const place = String(birthPlace || '').trim();
  const formattedDate = formatIndonesianBirthDate(birthDate);
  if (place && formattedDate) return `${place}, ${formattedDate}`;
  return place || formattedDate || '';
}

/**
 * Extracts separate Tempat Lahir and Tanggal Lahir display values from a registration
 * record, gracefully falling back to splitting legacy combined `birthPlaceDate`.
 */
export function splitBirthPlaceDate(record: {
  birthPlace?: string;
  birthDate?: string;
  birthPlaceDate?: string;
}): { birthPlace: string; birthDateDisplay: string } {
  const explicitPlace = String(record.birthPlace || '').trim();
  const explicitDate = formatIndonesianBirthDate(record.birthDate);
  if (explicitPlace || explicitDate) {
    return {
      birthPlace: explicitPlace || '-',
      birthDateDisplay: explicitDate || '-',
    };
  }

  const combined = String(record.birthPlaceDate || '').trim();
  if (!combined) {
    return { birthPlace: '-', birthDateDisplay: '-' };
  }

  const commaIdx = combined.indexOf(',');
  if (commaIdx > 0) {
    const placePart = combined.slice(0, commaIdx).trim();
    const datePart = combined.slice(commaIdx + 1).trim();
    return {
      birthPlace: placePart || '-',
      birthDateDisplay: datePart || '-',
    };
  }

  return { birthPlace: combined, birthDateDisplay: '-' };
}
