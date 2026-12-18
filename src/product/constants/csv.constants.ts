/**
 * CSV / Takeoff Ingestion Constants
 */

/** Column headers of the downloadable sample takeoff template (the AI reads any headers). */
export const CSV_COLUMNS = ['Trade', 'Item', 'Description', 'Quantity', 'Unit', 'Unit Price', 'Amount'];

export const EXCEL_EXTENSIONS = ['.xlsx', '.xls', '.xlsm', '.xlsb'];

export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15MB limit
export const MAX_FILE_SIZE_LABEL = '15 MB';

export const PRESETS_STORAGE_KEY = 'takeoff_engine_vendor_presets';
