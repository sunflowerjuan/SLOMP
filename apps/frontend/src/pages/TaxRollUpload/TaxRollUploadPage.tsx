import { useEffect, useState } from "react";
import { getErrorMessage, isRetryable } from "../../api/ApiError";
import { importTaxRoll, listTaxRollImports } from "../../api/taxRoll";
import { BulkZipPanel } from "./BulkZipPanel";
import type {
  TaxRollImportHistoryEntry,
  TaxRollImportResult,
} from "../../api/taxRoll";
import { Button } from "../../components/ui/Button";
import { CloseIcon } from "../../components/ui/CloseIcon";
import { Card } from "../../components/ui/Card";
import { Notice } from "../../components/ui/Notice";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useSwipeToDismiss } from "../../hooks/useSwipeToDismiss";
import { MEDIA } from "../../styles/breakpoints";
import { Screen } from "../../components/ui/Screen";
import { ReplaceConfirmDialog } from "../../components/ui/ReplaceConfirmDialog";
import { RetryNotice } from "../../components/ui/RetryNotice";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Table } from "../../components/ui/Table";
import { TableRow } from "../../components/ui/TableRow";
import { UploadForm } from "../../components/ui/UploadForm";
import { UploadResult } from "../../components/ui/UploadResult";
import { conflictNotice, lockedNotice } from "../../domain/taxRoll";
import { countNoun, formatNumber } from "../../utils/formatCount";
import "./TaxRollUploadPage.css";

const DATE_FORMATTER = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "short",
  timeStyle: "short",
});

const HISTORY_PLACEHOLDERS = [0, 1, 2];

// The backend doesn't store a "status" per upload (tax_roll_imports only
// has counts); it's derived here, with the same criteria as the result
// section of a just-finished upload.
function historyEntryStatus(entry: TaxRollImportHistoryEntry) {
  if (entry.invalidRows > 0) {
    return { label: "Con filas inválidas", variant: "danger" as const };
  }
  if (entry.conflicts > 0) {
    return { label: "Con conflictos", variant: "warning" as const };
  }
  if (entry.warnings > 0) {
    return { label: "Con advertencias", variant: "warning" as const };
  }
  return { label: "Procesado", variant: "success" as const };
}

export function TaxRollUploadPage() {
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isConfirmingReplace, setIsConfirmingReplace] = useState(false);
  const [isReplaceDialogOpen, setIsReplaceDialogOpen] = useState(false);
  const [result, setResult] = useState<TaxRollImportResult | null>(null);
  // Loads finished, replacements included: the side panel reads its counts
  // again after each one. The importId can't tell, since confirming a
  // replacement updates the same history entry.
  const [loadsDone, setLoadsDone] = useState(0);
  const [failure, setFailure] = useState<{
    message: string;
    retryable: boolean;
  } | null>(null);
  // Already processed, or refused for what it holds: sending it again would
  // change nothing. Another file enables the button again.
  const [spentFile, setSpentFile] = useState<File | null>(null);
  const [history, setHistory] = useState<TaxRollImportHistoryEntry[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [isHistoryLoading, setIsHistoryLoading] = useState(true);
  // The history only collapses below the wide layout, where it is closed
  // until asked for; the wide layout always shows it.
  const isWide = useMediaQuery(MEDIA.twoColumns);
  // Until the Administrator toggles it, the history is open when there is room.
  const [historyChoice, setHistoryChoice] = useState<boolean | null>(null);
  const isHistoryOpen = historyChoice ?? isWide;

  // isHistoryLoading starts true (useState above) for the first fetch; it's
  // not set back to true on later refreshes (after an import) so the table
  // already on screen doesn't get hidden.
  async function refreshHistory() {
    setHistoryError(null);
    try {
      setHistory(await listTaxRollImports());
    } catch (caught) {
      setHistoryError(getErrorMessage(caught));
    } finally {
      setIsHistoryLoading(false);
    }
  }

  function retryHistory() {
    setIsHistoryLoading(true);
    void refreshHistory();
  }

  useEffect(() => {
    // refreshHistory isn't reused here: this lint rule requires an effect
    // to not synchronously trigger a setState in its body, and
    // refreshHistory starts by synchronously clearing the error.
    listTaxRollImports()
      .then(setHistory)
      .catch((caught: unknown) => setHistoryError(getErrorMessage(caught)))
      .finally(() => setIsHistoryLoading(false));
  }, []);

  // How the result card leaves: faded by its close button, or swiped away
  // to one side. The card is removed once that exit animation ends.
  const [leaving, setLeaving] = useState<"fade" | 1 | -1 | null>(null);
  const { ref: resultRef, bind: swipeBind } =
    useSwipeToDismiss<HTMLDivElement>(setLeaving);

  function resetOutcome() {
    setResult(null);
    setFailure(null);
    setLeaving(null);
  }

  function handleFailure(caught: unknown) {
    const retryable = isRetryable(caught);
    setFailure({ message: getErrorMessage(caught), retryable });
    if (!retryable) setSpentFile(file);
  }

  async function handleProcess() {
    if (!file) {
      return;
    }

    resetOutcome();
    setIsProcessing(true);
    try {
      const response = await importTaxRoll(file, false);
      setResult(response);
      setLoadsDone((count) => count + 1);
      // refreshHistory() handles its own errors (historyError state) and
      // never rejects -- intentionally fire-and-forget.
      void refreshHistory();
      // The backend leaves properties/periods that already had a current
      // settlement untouched and reports them in `conflicts`: the file stays
      // selected, as confirming the replacement sends it again.
      if (response.persisted.conflicts.length > 0) {
        setSpentFile(file);
        setIsReplaceDialogOpen(true);
      } else {
        // Done: the upload area is free for the next one.
        setFile(null);
      }
    } catch (caught) {
      handleFailure(caught);
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleConfirmReplace() {
    if (!file) {
      return;
    }

    setFailure(null);
    setIsConfirmingReplace(true);
    try {
      // Passes the importId of the upload that reported the conflicts so
      // the backend updates that same history entry instead of leaving it
      // as "With conflicts" and creating a separate new one.
      setResult(await importTaxRoll(file, true, result?.importId));
      setLoadsDone((count) => count + 1);
      void refreshHistory();
      setIsReplaceDialogOpen(false);
      setFile(null);
    } catch (caught) {
      setIsReplaceDialogOpen(false);
      handleFailure(caught);
    } finally {
      setIsConfirmingReplace(false);
    }
  }

  const resultImportId = result?.importId;
  useEffect(() => {
    // Announce the outcome: move focus to the result region.
    if (resultImportId !== undefined) {
      resultRef.current?.focus({ preventScroll: true });
    }
  }, [resultImportId, resultRef]);

  const conflictCount = result?.persisted.conflicts.length ?? 0;
  const lockedCount = result?.persisted.locked.length ?? 0;

  // Beside the upload when there is room; after the result otherwise.
  const zipPanel = <BulkZipPanel refreshKey={loadsDone} />;

  return (
    <Screen
      className="tax-roll-upload-page"
      title="Cartera"
      input={
        <div className="ui-screen__input-row">
          <UploadForm
            file={file}
            onFileSelect={(selected) => {
              setFile(selected);
              resetOutcome();
            }}
            onClear={() => {
              setFile(null);
              resetOutcome();
            }}
            error={failure?.message}
            actionLabel={failure?.retryable ? "Reintentar" : "Procesar archivo"}
            actionDisabled={file === spentFile}
            busy={isProcessing}
            onSubmit={() => void handleProcess()}
          />
          {isWide && zipPanel}
        </div>
      }
      overlay={
        <ReplaceConfirmDialog
          open={isReplaceDialogOpen}
          isConfirming={isConfirmingReplace}
          onCancel={() => setIsReplaceDialogOpen(false)}
          onConfirm={handleConfirmReplace}
        />
      }
    >
      {result && (
        <div
          ref={resultRef}
          className="tax-roll-upload-page__result-reveal"
          data-leaving={leaving === null ? undefined : String(leaving)}
          onAnimationEnd={(event) => {
            if (event.animationName.startsWith("tax-roll-result-leave")) {
              resetOutcome();
            }
          }}
          {...swipeBind}
          role="region"
          aria-label="Resultado de la carga"
          tabIndex={-1}
        >
          <UploadResult
            className="tax-roll-upload-page__result"
            action={
              <button
                type="button"
                className="tax-roll-upload-page__close"
                aria-label="Cerrar resultado de la carga"
                onClick={() => setLeaving("fade")}
              >
                <CloseIcon />
              </button>
            }
            stats={[
              {
                value: result.persisted.settlements,
                label: countNoun(
                  result.persisted.settlements,
                  "liquidación generada",
                  "liquidaciones generadas",
                ),
              },
              {
                value: result.persisted.properties,
                label: countNoun(
                  result.persisted.properties,
                  "predio procesado",
                  "predios procesados",
                ),
              },
              {
                value: result.persisted.owners,
                label: countNoun(
                  result.persisted.owners,
                  "propietario procesado",
                  "propietarios procesados",
                ),
              },
            ]}
            invalidRows={result.invalidRows}
            warnings={result.warnings}
          >
            {conflictCount > 0 && (
              <Notice variant="info">
                {conflictNotice(result.persisted.conflicts)}{" "}
                {!isReplaceDialogOpen && (
                  <Button
                    variant="secondary"
                    onClick={() => setIsReplaceDialogOpen(true)}
                  >
                    Reemplazar
                  </Button>
                )}
              </Notice>
            )}
            {lockedCount > 0 && (
              <Notice variant="info">
                {lockedNotice(result.persisted.locked)}
              </Notice>
            )}
          </UploadResult>
        </div>
      )}
      {!isWide && zipPanel}

      {/* Outside the card: a closed history must not hide it. */}
      {historyError && (
        <RetryNotice onRetry={retryHistory}>
          No pudimos cargar el historial de cargas. {historyError}
        </RetryNotice>
      )}

      {(!historyError || history.length > 0) && (
        <Card
          title="Historial de cargas"
          className="tax-roll-upload-page__history"
          open={isHistoryOpen}
          onToggle={() => setHistoryChoice(!isHistoryOpen)}
        >
          {isHistoryLoading && (
            <div
              className="tax-roll-upload-page__skeleton"
              role="status"
              aria-label="Cargando historial"
            >
              {HISTORY_PLACEHOLDERS.map((row) => (
                <i key={row} aria-hidden="true" />
              ))}
            </div>
          )}

          {!isHistoryLoading && history.length === 0 && (
            <p className="tax-roll-upload-page__muted">
              Todavía no se ha procesado ningún archivo.
            </p>
          )}

          {history.length > 0 && (
            <Table
              columns={["Archivo", "Fecha de carga", "Registros", "Estado"]}
            >
              {history.map((entry) => {
                const status = historyEntryStatus(entry);
                return (
                  <TableRow
                    key={entry.id}
                    cells={[
                      entry.fileName,
                      DATE_FORMATTER.format(new Date(entry.importedAt)),
                      formatNumber(entry.validRows + entry.invalidRows),
                      <StatusBadge key="estado" variant={status.variant}>
                        {status.label}
                      </StatusBadge>,
                    ]}
                  />
                );
              })}
            </Table>
          )}
        </Card>
      )}
    </Screen>
  );
}
