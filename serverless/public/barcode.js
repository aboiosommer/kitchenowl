const lengths = new Map([['EAN_8', 8], ['EAN_13', 13], ['UPC_A', 12], ['UPC_E', 8]]);
const code128 = /^[A-Za-z0-9_-][A-Za-z0-9._ -]{0,47}$/;
const asciiDigits = value => value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16));

function expandUpce(value) {
  const [system, a, b, c, d, e, mode, check] = value;
  if (system !== '0' && system !== '1') return '';
  if (mode <= '2') return system + a + b + mode + '0000' + c + d + e + check;
  if (mode === '3') return system + a + b + c + '00000' + d + e + check;
  if (mode === '4') return system + a + b + c + d + '00000' + e + check;
  return system + a + b + c + d + e + '0000' + mode + check;
}

export function barcodeKey(input, format = 'auto') {
  if (typeof input !== 'string') return null;
  const value = asciiDigits(input.trim());
  if (format === 'CODE_128') {
    if (!code128.test(value)) return null;
    const hex = Array.from(value, char => char.charCodeAt(0).toString(16).padStart(2, '0')).join('');
    return { id: 'c128-' + hex, value, format };
  }
  if (format !== 'auto' && lengths.get(format) !== value.length) return null;
  if (!/^(?:\d{8}|\d{12,14})$/.test(value)) return null;
  const expanded = format === 'UPC_E' ? expandUpce(value) : value;
  if (!expanded || /^0+$/.test(expanded)) return null;
  const canonical = expanded.padStart(14, '0');
  const checksum = Array.from(canonical).reduce((sum, digit, index) => sum + Number(digit) * (index % 2 === 0 ? 3 : 1), 0);
  if (checksum % 10 !== 0) return null;
  return { id: canonical, value: canonical, format: 'GTIN' };
}
