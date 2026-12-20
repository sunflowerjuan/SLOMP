import { ApiError, getErrorMessage } from "../../api/ApiError";
import type { PdfJob } from "../../api/pdfJobs";

// A FAILED job carries its cause in errorCode; same catalog as HTTP errors.
export function failureMessage(job: PdfJob): string {
  return getErrorMessage(
    new ApiError(500, "Bulk job failed", job.errorCode, job.errorDetails ?? {}),
    { document: job.documentType },
  );
}

export const EXPIRED_MESSAGE = getErrorMessage(
  new ApiError(410, "Bulk job expired", "BULK_JOB_EXPIRED"),
);

export const IN_PROGRESS_MESSAGE = getErrorMessage(
  new ApiError(409, "Bulk job in progress", "BULK_GENERATION_IN_PROGRESS"),
);
