export interface CountryCodeOption {
  code: string;
  label: string;
  short: string;
}

export const COUNTRY_CODES: CountryCodeOption[] = [
  { code: '+221', label: 'Sénégal (+221)', short: 'SN +221' },
  { code: '+33', label: 'France (+33)', short: 'FR +33' },
  { code: '+225', label: "Côte d'Ivoire (+225)", short: 'CI +225' },
  { code: '+223', label: 'Mali (+223)', short: 'ML +223' },
  { code: '+224', label: 'Guinée (+224)', short: 'GN +224' },
  { code: '+222', label: 'Mauritanie (+222)', short: 'MR +222' },
  { code: '+212', label: 'Maroc (+212)', short: 'MA +212' },
  { code: '+213', label: 'Algérie (+213)', short: 'DZ +213' },
  { code: '+216', label: 'Tunisie (+216)', short: 'TN +216' },
  { code: '+237', label: 'Cameroun (+237)', short: 'CM +237' },
  { code: '+32', label: 'Belgique (+32)', short: 'BE +32' },
  { code: '+41', label: 'Suisse (+41)', short: 'CH +41' },
  { code: '+1', label: 'Canada / USA (+1)', short: 'CA/US +1' },
  { code: '+44', label: 'Royaume-Uni (+44)', short: 'UK +44' },
];

export const DEFAULT_DIAL_CODE = '+221';

export function normalizePhone(dialCode: string, localInput: string): string {
  const trimmed = localInput.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('+')) {
    const digits = trimmed.replace(/\D/g, '');
    return digits ? `+${digits}` : '';
  }
  const dialDigits = dialCode.replace(/\D/g, '');
  let localDigits = trimmed.replace(/\D/g, '');
  if (localDigits.startsWith('00')) {
    return `+${localDigits.slice(2)}`;
  }
  // En Côte d'Ivoire (+225), le 0 initial fait partie du numéro
  if (localDigits.startsWith('0') && dialDigits !== '225') {
    localDigits = localDigits.replace(/^0+/, '');
  }
  if (!localDigits) return '';
  // Indicatif tapé sans le « + » (221 77 123 45 67) : ne pas l'ajouter une seconde fois
  if (localDigits.startsWith(dialDigits) && localDigits.length - dialDigits.length >= 8) {
    return `+${localDigits}`;
  }
  return `+${dialDigits}${localDigits}`;
}

export function isValidE164(phone: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(phone);
}

export function phoneToAuthEmail(e164: string): string {
  const digits = e164.replace(/\D/g, '');
  return `p${digits}@phone.alkamil.app`;
}

export function splitDialCode(e164: string): { dialCode: string; local: string } {
  const clean = e164.trim();
  if (!clean) {
    return { dialCode: DEFAULT_DIAL_CODE, local: '' };
  }
  // Match longest dial code first (e.g., +221 before +1)
  const sorted = [...COUNTRY_CODES].sort((a, b) => b.code.length - a.code.length);
  for (const opt of sorted) {
    if (clean.startsWith(opt.code)) {
      return { dialCode: opt.code, local: clean.slice(opt.code.length) };
    }
  }
  return { dialCode: DEFAULT_DIAL_CODE, local: clean };
}
