// /Users/a.ciorcero/bingo-pro/src/utils/csvExport.ts

export function escapeCsvCell(value: unknown): string {
    if (value === null || value === undefined) {
        return '';
    }
    const strValue = String(value);
    const escapedValue = strValue.replace(/"/g, '""');
    if (escapedValue.includes(';') || escapedValue.includes(',') || escapedValue.includes('"') || escapedValue.includes('\n') || escapedValue.includes('\r')) {
        return `"${escapedValue}"`;
    }
    return escapedValue;
}

export function buildCsvContent(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
    const headerRow = headers.map(escapeCsvCell).join(';');
    const dataRows = rows.map(row => row.map(escapeCsvCell).join(';'));
    return '\uFEFF' + [headerRow, ...dataRows].join('\r\n');
}

export function downloadCsvFile(filename: string, csvContent: string): void {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}
