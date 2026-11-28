import { describe, expect, it } from 'vitest';
import { buildCsv, escapeCsvCell } from './csv.js';

describe('CSV exporter & formula neutralization', () => {
  it('prefixes spreadsheet formula triggers and quotes special characters cleanly', () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('-2*3')).toBe("'-2*3");
    expect(escapeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell('\tcmd')).toBe("'\tcmd");
    expect(escapeCsvCell('Hoa cúc, loại 1')).toBe('"Hoa cúc, loại 1"');
    expect(escapeCsvCell(150000n)).toBe('150000');
    expect(escapeCsvCell(null)).toBe('');
  });

  it('builds UTF-8 BOM RFC 4180 documents', () => {
    const output = buildCsv(
      ['Mục', 'Giá trị'],
      [
        ['Hoa hồng', '120000'],
        ['Ghi chú', '=1+1'],
      ],
    );
    expect(output.startsWith('\uFEFFMục,Giá trị\r\n')).toBe(true);
    expect(output).toContain("Ghi chú,'=1+1\r\n");
  });
});
