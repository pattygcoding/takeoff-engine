/**
 * Takeoffs & Ingestion API Client
 */
import { ApiError } from '@/types/api';
import type {
  AiAssistResult,
  AiAssistUsage,
  AiClarificationAnswer,
  DeterministicParseResult,
} from '@/types/models';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const getAuthHeaders = () => {
  return {
    'Content-Type': 'application/json',
  };
};

export const takeoffsApi = {
  /**
   * Parse a spreadsheet with the AI parser.
   *
   * The server reads the sheet mechanically, sends it to the model and returns the complete parse
   * result (items, columns, preview rows, quote facts, settings). Throws `ApiError` carrying the
   * backend `code` (`AI_PARSE_UPGRADE_REQUIRED`, `AI_PARSE_QUOTA_EXCEEDED`, `AI_PARSE_NO_TABLE`, ...)
   * so the UI can branch on the reason.
   */
  async aiAssist({
    fileContent,
    fileBase64,
    fileName,
    sheetName,
    tableId,
    explicitSheetSelection,
    explicitTableSelection,
    matrix,
    sheetNames,
    activeSheetName,
    headerRowIndex,
    currentRates,
    clarifications,
    language,
  }: {
    fileContent?: string | null;
    fileBase64?: string | null;
    fileName?: string | null;
    sheetName?: string | null;
    tableId?: string | null;
    explicitSheetSelection?: boolean;
    explicitTableSelection?: boolean;
    /** A sheet matrix the client already holds, so Step 2 can remap without re-uploading. */
    matrix?: string[][] | null;
    sheetNames?: string[];
    activeSheetName?: string;
    headerRowIndex?: number;
    /** Active workspace pricing/rate settings so the AI can audit & override them from the sheet. */
    currentRates?: Record<string, unknown> | null;
    /** Answers to a previous AI clarification-question round. */
    clarifications?: AiClarificationAnswer[] | null;
    /** The user's selected UI language; the AI writes its questions and notes in it. */
    language?: string | null;
  }): Promise<AiAssistResult> {
    const res = await fetch(`${API_BASE_URL}/takeoffs/ai-assist`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        fileContent,
        fileBase64,
        fileName,
        sheetName,
        tableId,
        explicitSheetSelection,
        explicitTableSelection,
        matrix,
        sheetNames,
        activeSheetName,
        headerRowIndex,
        currentRates,
        ...(clarifications && clarifications.length > 0 ? { clarifications } : {}),
        ...(language ? { language } : {}),
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(err.error || 'The AI could not map this sheet.', {
        code: err.code,
        status: res.status,
      });
    }

    return res.json();
  },

  /**
   * Parse a spreadsheet with the deterministic (non-AI) parser.
   *
   * Returns the same dynamic contract as {@link aiAssist} (`columns`, `items`, `calculation`) but
   * runs the server's rule-based pipeline with no AI allowance involved. Throws `ApiError` carrying
   * the backend `code` (`MISSING_FILE_DATA`, `FILE_TOO_LARGE`, `PARSE_TIMEOUT`, ...).
   */
  async parseSpreadsheet({
    fileContent,
    fileBase64,
    fileName,
    sheetName,
    tableId,
  }: {
    fileContent?: string | null;
    fileBase64?: string | null;
    fileName?: string | null;
    sheetName?: string | null;
    tableId?: string | null;
  }): Promise<DeterministicParseResult> {
    const res = await fetch(`${API_BASE_URL}/takeoffs/parse`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ fileContent, fileBase64, fileName, sheetName, tableId }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(err.error || 'The spreadsheet could not be parsed.', {
        code: err.code,
        status: res.status,
      });
    }

    return res.json();
  },

  /**
   * Current AI mapping allowance for the signed-in user.
   */
  async getAiAssistUsage(): Promise<{ enabled: boolean; model: string; usage: AiAssistUsage }> {
    const res = await fetch(`${API_BASE_URL}/takeoffs/ai-assist/usage`, { headers: getAuthHeaders() });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(err.error || 'Could not read the AI mapping allowance.', {
        code: err.code,
        status: res.status,
      });
    }

    return res.json();
  },

  /**
   * Record takeoff export and authorize format tier
   */
  async recordExport(formatId: string | null) {
    const res = await fetch(`${API_BASE_URL}/takeoffs/record-export`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ formatId }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(err.error || 'Failed to record export', {
        code: err.code,
        requiredTier: err.requiredTier,
        status: res.status,
      });
    }

    return res.json();
  },
};
