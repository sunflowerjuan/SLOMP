import type { PdfJobState } from "../../hooks/usePdfJob";
import { availableUntil, pdfJobPhaseText } from "../../domain/pdfJob";
import { formatNumber } from "../../utils/formatCount";
import { Button } from "./Button";
import { Notice } from "./Notice";
import {
  EXPIRED_MESSAGE,
  IN_PROGRESS_MESSAGE,
  failureMessage,
} from "./pdfJobMessages";
import { Reveal } from "./Reveal";
import "./PdfJobProgress.css";

interface PdfJobProgressProps {
  state: PdfJobState;
  // Heading while the job runs, e.g. "Generando mandamientos".
  runningTitle: string;
  // What the ready ZIP holds, e.g. "Liquidaciones actuales".
  readyLabel?: string | null;
}

// A bulk job as the panels show it (SL-121): progress while it runs, the
// ready ZIP with its expiry and download, what happened when it failed or
// expired, and a job of the other document type that holds the municipality.
export function PdfJobProgress({
  state,
  runningTitle,
  readyLabel,
}: PdfJobProgressProps) {
  const { job, active, ready, expired, failed, progress } = state;
  const showJob = active || ready;
  const showsZip = job?.status === "DONE" || job?.status === "EXPIRED";

  return (
    <>
      {job && showJob && (
        <Reveal>
          {!showsZip && (
            <div className="ui-pdf-job__status" role="status">
              <strong>{runningTitle}</strong>
              <div
                className="ui-pdf-job__progress"
                role="progressbar"
                aria-label="Progreso de la generación del ZIP"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
                aria-valuetext={pdfJobPhaseText(job, progress)}
              >
                <span style={{ transform: `scaleX(${progress / 100})` }} />
              </div>
              <p aria-live="off">
                {[
                  pdfJobPhaseText(job, progress),
                  state.reconnecting
                    ? "No se pudo actualizar el progreso. Reintentando…"
                    : job.status === "RUNNING" && state.eta,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p>Puedes seguir trabajando mientras se genera.</p>
            </div>
          )}
          {showsZip && (
            <div className="ui-pdf-job__ready" role="status">
              <div>
                <strong>ZIP listo</strong>
                <span>
                  {[
                    readyLabel,
                    `${formatNumber(job.totalDocuments)} PDF`,
                    job.expiresAt && availableUntil(job.expiresAt),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              <Button
                type="button"
                loading={state.downloading}
                onClick={() => void state.download(job)}
              >
                Descargar ZIP
              </Button>
            </div>
          )}
        </Reveal>
      )}
      {state.message && (
        <Reveal>
          <Notice
            variant={state.message.variant === "success" ? "success" : "error"}
          >
            {state.message.text}
          </Notice>
        </Reveal>
      )}
      {job && failed && (
        <Reveal>
          <Notice>{failureMessage(job)}</Notice>
        </Reveal>
      )}
      {expired && (
        <Reveal>
          <Notice variant="info">{EXPIRED_MESSAGE}</Notice>
        </Reveal>
      )}
      {state.otherJob && (
        <Reveal>
          <Notice variant="info">{IN_PROGRESS_MESSAGE}</Notice>
        </Reveal>
      )}
    </>
  );
}
