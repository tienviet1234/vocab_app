/** Read a spreadsheet in the browser (the file never leaves the device). */

export const SPREADSHEET_ACCEPT = '.xlsx,.xls,.csv,.ods'
export const MAX_FILE_BYTES = 5 * 1024 * 1024

export interface SheetData { name: string; rows: unknown[][] }

export async function readSpreadsheet(file: File): Promise<SheetData[]> {
  if (file.size > MAX_FILE_BYTES) throw new Error('File lớn quá 5 MB. Chỉ giữ lại bảng từ vựng rồi thử lại.')
  // Loaded only when needed — keeps the app's first load small.
  const XLSX = await import('xlsx')
  let wb
  try {
    wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false, dense: true })
  } catch {
    throw new Error('Không đọc được file này. Hãy dùng file Excel (.xlsx, .xls), .csv hoặc .ods.')
  }
  return wb.SheetNames.map((name) => ({
    name,
    rows: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: false, defval: '', blankrows: false }),
  }))
}

/** Write sheets to an .xlsx file and download it (made on the device, nothing is uploaded). */
export async function downloadWorkbook(sheets: { name: string; rows: (string | number)[][]; widths?: number[] }[], fileName: string): Promise<void> {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows)
    if (s.widths) ws['!cols'] = s.widths.map((wch) => ({ wch }))
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31))
  }
  XLSX.writeFile(wb, fileName)
}
