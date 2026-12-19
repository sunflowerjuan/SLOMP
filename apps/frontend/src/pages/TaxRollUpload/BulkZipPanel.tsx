import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, getErrorMessage } from "../../api/ApiError";
import {
  getPendingLiquidationCounts,
  startLiquidationsJob,
} from "../../api/pdfJobs";
import type {
  LiquidationKind,
  PendingLiquidationCounts,
} from "../../api/pdfJobs";
import { listTaxRollImports } from "../../api/taxRoll";
import { ZipJobPanel } from "../../components/ui/ZipJobPanel";
import type { ZipJobNotice } from "../../components/ui/ZipJobPanel";
import { availableUntil, incompleteDocuments } from "../../domain/pdfJob";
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
  // When the last tax roll was loaded; null while unknown.
  const [lastImportAt, setLastImportAt] = useState<number | null>(null);
  const [startingKind, setStartingKind] = useState<LiquidationKind | null>(
    null,
  );
  const [notice, setNotice] = useState<ZipJobNotice | null>(null);
  // Kinds still to generate after the running job, for "sin descargar ZIP".
  const queueRef = useRef<LiquidationKind[]>([]);
  const startNextRef = useRef<() => void>(() => undefined);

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
      setLastImportAt(imports?.[0] ? Date.parse(imports[0].importedAt) : null);
    } catch (caught) {
      if (!signal?.aborted) setCountsError(getErrorMessage(caught));
    } finally {
      if (!signal?.aborted) setCountsLoading(false);
    }
  }, []);

  const pdfJob = usePdfJob("LIQUIDACION", (settled) => {
    void loadCounts();
    if (settled.status === "DONE") startNextRef.current();
    else queueRef.current = [];
  });
  const { job } = pdfJob;

  useEffect(() => {
    startNextRef.current = () => {
      const next = queueRef.current.shift();
      if (next) void handleGenerate(next, false);
    };
  });

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => void loadCounts(controller.signal), 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadCounts, refreshKey]);

  async function handleGenerate(kind: LiquidationKind, autoDownload = true) {
    setNotice(null);
    pdfJob.discardFinished();
    setStartingKind(kind);
    try {
      pdfJob.follow(await startLiquidationsJob(kind), kind, autoDownload);
    } catch (caught) {
      queueRef.current = [];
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
            caught instanceof ApiError
              ? incompleteDocuments(caught.details)
              : [],
        });
      }
      void loadCounts();
    } finally {
      setStartingKind(null);
    }
  }

  const countOf = (kind: LiquidationKind) =>
    counts && (kind === "NORMAL" ? counts.normal : counts.prescriptionRisk);

  // Generates every pending kind one after the other, none of them downloads.
  function handleGenerateWithoutZip() {
    queueRef.current = KINDS.filter((kind) => (countOf(kind) ?? 0) > 0);
    startNextRef.current();
  }

  return (
    <ZipJobPanel
      title="Liquidaciones listas para generar"
      rows={
        counts &&
        KINDS.map((kind) => {
          const count = countOf(kind) ?? 0;
          // The ZIP of this kind is downloaded instead of generated again for
          // as long as it lasts, until a new tax roll is loaded.
          const ready = pdfJob.zips[kind];
          const zip = ready && {
            availableText: ready.expiresAt
              ? availableUntil(ready.expiresAt)
              : "",
            upToDate:
              lastImportAt !== null &&
              Date.parse(ready.createdAt) >= lastImportAt,
            onDownload: () => void pdfJob.download(ready),
          };
          return {
            id: kind,
            label: KIND_TEXT[kind].label,
            count,
            emptyText: "Sin liquidaciones",
            actionLabel: KIND_TEXT[kind].generate,
            starting: startingKind === kind,
            onGenerate: () => void handleGenerate(kind),
            zip,
          };
        })
      }
      extraAction={
        counts
          ? {
              label: "Generar resoluciones sin descargar ZIP",
              disabled: KINDS.every((kind) => (countOf(kind) ?? 0) === 0),
              starting: startingKind !== null && queueRef.current.length > 0,
              onClick: handleGenerateWithoutZip,
            }
          : undefined
      }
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
