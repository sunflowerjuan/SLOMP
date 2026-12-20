import { useState } from "react";
import type { IncompleteDocument } from "../../domain/pdfJob";
import type { PdfJobState } from "../../hooks/usePdfJob";
import { formatNumber } from "../../utils/formatCount";
import { Banner } from "./Banner";
import { Button } from "./Button";
import { Card } from "./Card";
import { Dialog } from "./Dialog";
import { DownloadIcon } from "./DownloadIcon";
import { IncompleteDocumentList } from "./IncompleteDocumentList";
import { Notice } from "./Notice";
import { PdfJobProgress } from "./PdfJobProgress";
import {
  EXPIRED_MESSAGE,
  IN_PROGRESS_MESSAGE,
  failureMessage,
} from "./pdfJobMessages";
import { RetryNotice } from "./RetryNotice";
import { Reveal } from "./Reveal";
import "./ZipJobPanel.css";

export interface ZipJobRow {
  id: string;
  label: string;
  // PDFs its ZIP would hold.
  count: number;
  // Shown instead of the count when there is nothing to generate; without it
  // the row only has its label.
  emptyText?: string;
  // Accessible name of the row's "Generar ZIP" button.
  actionLabel: string;
  // Its job is being started: every row waits.
  starting?: boolean;
  onGenerate: () => void;
  // Its ZIP is ready: downloaded from the row without generating it again.
  // `upToDate` (nothing changed since it was made) locks "Generar ZIP".
  zip?: {
    // "disponible hasta las 4:35 p. m."
    availableText: string;
    upToDate: boolean;
    onDownload: () => void;
  };
  // Its job is running: the line under its name and the bar on its bottom
  // edge show it, so the row keeps its height.
  progress?: { text: string; percent: number };
}

// A button in the card's header, e.g. "Generar resoluciones".
export interface ZipJobHeaderAction {
  label: string;
  // Full name for screen readers and the tooltip, when `label` is short.
  description?: string;
  // Nothing to do: the button goes away.
  hidden?: boolean;
  disabled?: boolean;
  starting?: boolean;
  onClick: () => void;
}

// For counts the panel's owner fetches: placeholder rows on the first load,
// and the cause with "Reintentar" when they fail.
export interface ZipJobCountsRequest {
  loading: boolean;
  // Announces the placeholder rows, e.g. "Cargando liquidaciones pendientes".
  loadingLabel: string;
  placeholderRows: number;
  error: string;
  onRetry: () => void;
}

export interface ZipJobNotice {
  variant: "info" | "error";
  text: string;
  // Only for the 400 LIQUIDATION_DATA_INCOMPLETE of a new job.
  documents: IncompleteDocument[];
}

interface ZipJobPanelProps {
  title: string;
  // null while the counts aren't known.
  rows: ZipJobRow[] | null;
  countsRequest?: ZipJobCountsRequest;
  // No row can start, e.g. while a single document is being issued.
  locked?: boolean;
  headerAction?: ZipJobHeaderAction;
  // The job lives in the rows (progress, ready ZIP) and what it has to say
  // floats as a banner, so the panel is as tall as its rows, always.
  compact?: boolean;
  job: PdfJobState;
  // Heading while the job runs, e.g. "Generando mandamientos".
  runningTitle: string;
  // What the ready ZIP holds.
  readyLabel?: string | null;
  notice: ZipJobNotice | null;
  // Names the documents of a LIQUIDATION_DATA_INCOMPLETE notice.
  incompleteLabel: string;
}

interface BannerSource {
  // What it is about; closing it hides this one and not a later one.
  key: object;
  variant: "error" | "success" | "info";
  text: string;
  withDetail?: boolean;
}

// The bulk ZIP of one screen (liquidations, payment orders): a row per kind
// of document with its count and button, the job's progress and ready ZIP,
// and what kept a job from starting. Knows nothing of where the counts come
// from or how a job starts.
export function ZipJobPanel({
  title,
  rows,
  countsRequest,
  locked = false,
  headerAction,
  compact = false,
  job,
  runningTitle,
  readyLabel,
  notice,
  incompleteLabel,
}: ZipJobPanelProps) {
  const [detailOpen, setDetailOpen] = useState(false);
  const [closed, setClosed] = useState<ReadonlySet<object>>(new Set());
  // The municipality runs one bulk job at a time.
  const busy =
    job.active ||
    job.otherJob !== null ||
    job.downloading ||
    locked ||
    (rows ?? []).some((row) => row.starting);

  const source: BannerSource | null = !compact
    ? null
    : notice
      ? {
          key: notice,
          variant: notice.variant,
          text: notice.text,
          withDetail: notice.documents.length > 0,
        }
      : job.message
        ? { key: job.message, ...job.message }
        : job.job && job.failed
          ? { key: job.job, variant: "error", text: failureMessage(job.job) }
          : job.job && job.expired
            ? { key: job.job, variant: "info", text: EXPIRED_MESSAGE }
            : job.otherJob
              ? {
                  key: job.otherJob,
                  variant: "info",
                  text: IN_PROGRESS_MESSAGE,
                }
              : null;
  const banner = source && !closed.has(source.key) ? source : null;

  const action =
    headerAction && !headerAction.hidden ? (
      <Button
        type="button"
        variant="secondary"
        disabled={busy || headerAction.disabled}
        loading={headerAction.starting}
        aria-label={headerAction.description}
        title={headerAction.description}
        onClick={headerAction.onClick}
      >
        {headerAction.label}
      </Button>
    ) : undefined;

  return (
    <Card title={title} action={action} className="ui-zip-panel">
      {/* First load only: the placeholder rows keep the panel's height, so the
          real rows replace them without moving anything. */}
      {countsRequest?.loading && !rows && (
        <div
          className="ui-zip-panel__rows"
          role="status"
          aria-label={countsRequest.loadingLabel}
        >
          {Array.from({ length: countsRequest.placeholderRows }, (_, row) => (
            <div
              className="ui-zip-panel__row ui-zip-panel__row--skeleton"
              key={row}
              aria-hidden="true"
            >
              <div>
                <i />
                <i />
              </div>
              <b />
            </div>
          ))}
        </div>
      )}
      {countsRequest && !countsRequest.loading && countsRequest.error && (
        <RetryNotice onRetry={countsRequest.onRetry}>
          {countsRequest.error}
        </RetryNotice>
      )}
      {rows && (
        <div
          className={
            countsRequest
              ? "ui-zip-panel__rows ui-zip-panel__enter"
              : "ui-zip-panel__rows"
          }
        >
          {rows.map((row) => (
            <div className="ui-zip-panel__row" key={row.id}>
              <div>
                <strong>{row.label}</strong>
                {row.progress ? (
                  <span aria-live="off">{row.progress.text}</span>
                ) : (
                  row.count > 0 && (
                    <span>
                      {[
                        `${formatNumber(row.count)} PDF`,
                        row.zip?.availableText,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )
                )}
                {!row.progress && row.count === 0 && row.emptyText && (
                  <span>{row.emptyText}</span>
                )}
              </div>
              <div className="ui-zip-panel__actions">
                <Button
                  type="button"
                  disabled={row.count === 0 || busy || row.zip?.upToDate}
                  loading={row.starting}
                  aria-label={row.actionLabel}
                  onClick={row.onGenerate}
                >
                  Generar ZIP
                </Button>
                {row.zip && (
                  <Button
                    type="button"
                    variant="secondary"
                    className="ui-zip-panel__download"
                    disabled={job.downloading}
                    loading={job.downloading}
                    aria-label={`Descargar ZIP: ${row.label}`}
                    title="Descargar ZIP"
                    onClick={row.zip.onDownload}
                  >
                    <DownloadIcon />
                  </Button>
                )}
              </div>
              {row.progress && (
                <div
                  className="ui-zip-panel__progress"
                  role="progressbar"
                  aria-label={`Progreso: ${row.label}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={row.progress.percent}
                  aria-valuetext={row.progress.text}
                >
                  <span
                    style={{
                      transform: `scaleX(${row.progress.percent / 100})`,
                    }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {!compact && (
        <>
          <PdfJobProgress
            state={job}
            runningTitle={runningTitle}
            readyLabel={readyLabel}
          />
          {notice && (
            <Reveal>
              <Notice variant={notice.variant}>{notice.text}</Notice>
              {notice.documents.length > 0 && (
                <IncompleteDocumentList
                  documents={notice.documents}
                  label={incompleteLabel}
                />
              )}
            </Reveal>
          )}
        </>
      )}
      {banner && (
        <Banner
          variant={banner.variant}
          message={banner.text}
          action={
            banner.withDetail
              ? { label: "Ver detalle", onClick: () => setDetailOpen(true) }
              : undefined
          }
          onClose={() =>
            setClosed((current) => new Set(current).add(banner.key))
          }
        />
      )}
      {compact && notice && notice.documents.length > 0 && (
        <Dialog
          open={detailOpen}
          title={incompleteLabel}
          onClose={() => setDetailOpen(false)}
        >
          <IncompleteDocumentList
            documents={notice.documents}
            label={incompleteLabel}
          />
          <div className="ui-dialog__actions">
            <Button variant="secondary" onClick={() => setDetailOpen(false)}>
              Cerrar
            </Button>
          </div>
        </Dialog>
      )}
    </Card>
  );
}
