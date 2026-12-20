import { useCallback, useEffect, useState } from "react";
import { ApiError, getErrorMessage } from "../../api/ApiError";
import {
  getPendingLiquidationCounts,
  issueLiquidationResolutions,
  startLiquidationsJob,
} from "../../api/pdfJobs";
import type {
  LiquidationKind,
  PdfJob,
  PendingLiquidationCounts,
} from "../../api/pdfJobs";
import { listTaxRollImports } from "../../api/taxRoll";
import { ZipJobPanel } from "../../components/ui/ZipJobPanel";
import type { ZipJobNotice } from "../../components/ui/ZipJobPanel";
import {
  availableUntil,
  incompleteDocuments,
  pdfJobPhaseText,
} from "../../domain/pdfJob";
import { formatNumber } from "../../utils/formatCount";
import { usePdfJob } from "../../hooks/usePdfJob";

interface BulkZipPanelProps {
  refreshKey?: string | number;
}

const KIND_TEXT: Record<
  LiquidationKind,
  { label: string; running: string; generate: string }
> = {
  NORMAL: {
    label: "Liquidaciones actuales",
    running: "Generando liquidaciones actuales",
    generate: "Generar ZIP de liquidaciones actuales",
  },
  PRESCRIPTION_RISK: {
    label: "Riesgo de prescripción",
    running: "Generando liquidaciones con riesgo de prescripción",
    generate: "Generar ZIP de liquidaciones con riesgo de prescripción",
  },
};

const KINDS: LiquidationKind[] = ["NORMAL", "PRESCRIPTION_RISK"];

export function BulkZipPanel({ refreshKey }: BulkZipPanelProps) {
  const [counts, setCounts] = useState<PendingLiquidationCounts | null>(null);
  const [countsLoading, setCountsLoading] = useState(true);
  const [countsError, setCountsError] = useState("");
  // When the last tax roll was loaded: null if there is none, undefined while
  // it is not known (not read yet, or the history failed).
  const [lastImportAt, setLastImportAt] = useState<number | null | undefined>();
  const [startingKind, setStartingKind] = useState<LiquidationKind | null>(
    null,
  );
  const [notice, setNotice] = useState<ZipJobNotice | null>(null);
  const [issuing, setIssuing] = useState(false);
  // Loads finished when each job of this visit started (jobId -> count).
  const [startedAtLoads, setStartedAtLoads] = useState<Record<string, number>>(
    {},
  );
  const loads = typeof refreshKey === "number" ? refreshKey : 0;

  const loadCounts = useCallback(async (signal?: AbortSignal) => {
    setCountsLoading(true);
    setCountsError("");
    try {
      const [pending, imports] = await Promise.all([
        getPendingLiquidationCounts(signal),
        // Only decides whether a ZIP is still current: without it, the ZIP
        // just doesn't lock "Generar ZIP".
        listTaxRollImports().catch(() => null),
      ]);
      setCounts(pending);
      setLastImportAt(
        imports === null
          ? undefined
          : imports[0]
            ? Date.parse(imports[0].importedAt)
            : null,
      );
    } catch (caught) {
      if (!signal?.aborted) setCountsError(getErrorMessage(caught));
    } finally {
      if (!signal?.aborted) setCountsLoading(false);
    }
  }, []);

  const pdfJob = usePdfJob("LIQUIDACION", () => void loadCounts());
  const { job } = pdfJob;

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => void loadCounts(controller.signal), 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadCounts, refreshKey]);

  // What kept resolutions or a job from being generated, as the panel shows it.
  function showFailure(caught: unknown) {
    const code = caught instanceof ApiError ? caught.code : null;
    if (code === "NO_PENDING_LIQUIDATIONS") {
      setNotice({
        variant: "info",
        text: getErrorMessage(caught),
        documents: [],
      });
    } else if (code === "BULK_GENERATION_IN_PROGRESS") {
      // Started from another tab, by another Administrator or for payment
      // orders: show what is running.
      pdfJob.adoptRunning();
    } else {
      setNotice({
        variant: "error",
        text: getErrorMessage(caught),
        documents:
          caught instanceof ApiError ? incompleteDocuments(caught.details) : [],
      });
    }
  }

  async function handleGenerate(kind: LiquidationKind) {
    setNotice(null);
    pdfJob.discardFinished();
    setStartingKind(kind);
    try {
      const started = await startLiquidationsJob(kind);
      pdfJob.follow(started, kind);
      setStartedAtLoads((current) => ({ ...current, [started.jobId]: loads }));
    } catch (caught) {
      showFailure(caught);
      void loadCounts();
    } finally {
      setStartingKind(null);
    }
  }

  // Made in this visit: no load finished since. Brought back from an earlier
  // one (a reload, another tab): not older than the last load in the history.
  function isCurrent(made: PdfJob): boolean {
    const startedAt = startedAtLoads[made.jobId];
    if (startedAt !== undefined) return startedAt === loads;
    return !lastImportAt || Date.parse(made.createdAt) >= lastImportAt;
  }

  const countOf = (kind: LiquidationKind) =>
    counts && (kind === "NORMAL" ? counts.normal : counts.prescriptionRisk);

  // Issues the pending resolutions of every kind, with no PDF and no ZIP.
  async function handleIssueResolutions() {
    setNotice(null);
    pdfJob.discardFinished();
    setIssuing(true);
    let issued = 0;
    try {
      for (const kind of KINDS) {
        try {
          issued += (await issueLiquidationResolutions(kind)).resolutions;
        } catch (caught) {
          // A kind with nothing new to issue is not a failure.
          const none =
            caught instanceof ApiError &&
            caught.code === "NO_PENDING_LIQUIDATIONS";
          if (!none) throw caught;
        }
      }
      setNotice({
        variant: "info",
        text:
          issued > 0
            ? `Resoluciones generadas: ${formatNumber(issued)}.`
            : "No hay liquidaciones nuevas para generar.",
        documents: [],
      });
    } catch (caught) {
      showFailure(caught);
    } finally {
      setIssuing(false);
      void loadCounts();
    }
  }

  return (
    <ZipJobPanel
      title="Liquidaciones listas para generar"
      rows={
        counts &&
        KINDS.map((kind) => {
          const count = countOf(kind) ?? 0;
          // The ZIP of this kind is downloaded instead of generated again for
          // as long as it lasts, until a tax roll is loaded after it: it then
          // holds old data and stops being offered.
          const made = pdfJob.zips[kind];
          const ready = made && isCurrent(made) ? made : undefined;
          const zip = ready && {
            availableText: ready.expiresAt
              ? availableUntil(ready.expiresAt)
              : "",
            upToDate: true,
            onDownload: () => void pdfJob.download(ready),
          };
          // Its job is running: the row shows it, with the time left.
          const running = pdfJob.active && job?.kind === kind;
          const progress = running
            ? {
                text: [
                  pdfJobPhaseText(job, pdfJob.progress),
                  pdfJob.reconnecting
                    ? "Reintentando…"
                    : job.status === "RUNNING" && pdfJob.eta,
                ]
                  .filter(Boolean)
                  .join(" · "),
                percent: pdfJob.progress,
              }
            : undefined;
          return {
            id: kind,
            label: KIND_TEXT[kind].label,
            count,
            emptyText: "Sin liquidaciones",
            actionLabel: KIND_TEXT[kind].generate,
            starting: startingKind === kind,
            onGenerate: () => void handleGenerate(kind),
            zip,
            progress,
          };
        })
      }
      headerAction={{
        label: "Generar resoluciones",
        description: "Generar resoluciones sin descargar ZIP",
        // Only while there are resolutions left to create.
        hidden:
          !counts ||
          counts.toIssue.normal + counts.toIssue.prescriptionRisk === 0,
        starting: issuing,
        onClick: () => void handleIssueResolutions(),
      }}
      compact
      countsRequest={{
        loading: countsLoading,
        loadingLabel: "Cargando liquidaciones pendientes",
        placeholderRows: KINDS.length,
        error: countsError,
        onRetry: () => void loadCounts(),
      }}
      job={pdfJob}
      runningTitle={
        job?.kind ? KIND_TEXT[job.kind].running : "Generando liquidaciones"
      }
      readyLabel={job?.kind ? KIND_TEXT[job.kind].label : null}
      notice={notice}
      incompleteLabel="Liquidaciones con datos incompletos"
    />
  );
}
