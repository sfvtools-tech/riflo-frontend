import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import { navigate } from "../../app/navigation";
import { ApiError, errorMessage, isAbortError, type StudioApi } from "../../shared/api/client";
import { isRecord } from "../../shared/lib/validate";
import { Icon } from "../../shared/ui/Icon";
import { sourceLabel, type Project } from "./project-response";
import { readOutputs } from "./generation-response";
import { pluralize } from "../../shared/lib/format";

/** Read once by the library after a deletion lands there. */
export const deletedProjectKey = "riflo:project-deleted";

export function DeleteProject({ api, project, className }: { api: StudioApi; project: Project | null; className?: string }) {
  const [selected, setSelected] = useState<Project | null>(null);
  const target = selected ?? project;
  const operation = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [setupRequired, setSetupRequired] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => () => operation.current?.abort(), []);
  // Runs after ConfirmDialog closes its native dialog, so focus returns to the trigger.
  useEffect(() => {
    if (wasOpen.current && !selected) trigger.current?.focus();
    wasOpen.current = !!selected;
  }, [selected]);

  // Cached only: the workspace already read this project's outputs.
  const drafts = target && api.snapshot(`/v1/projects/${target.id}/outputs`, value => readOutputs(value, target.id))?.length;

  async function remove() {
    if (operation.current || !target || setupRequired) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setError("");
    try {
      const result = await api<unknown>(`/v1/projects/${target.id}`, controller.signal, { method: "DELETE" });
      if (!isRecord(result) || result.deleted !== true || result.cleanup !== "pending") throw new Error("Could not confirm deletion. Try again to check and finish deleting this project.");
      try { sessionStorage.setItem(deletedProjectKey, target.source.name); } catch { /* Feedback only. */ }
      navigate("/projects", true);
    } catch (cause) {
      if (!isAbortError(cause, controller.signal)) {
        const needsSetup = cause instanceof ApiError && cause.code === "intake_not_configured";
        setSetupRequired(needsSetup);
        setError(needsSetup ? "Project deletion is awaiting setup by the Riflo team. Your project has not been deleted. Close this dialog and try again later." : cause instanceof ApiError && cause.status === 503 ? "Project deletion is temporarily unavailable. Try again in a moment." : errorMessage(cause));
      }
    } finally {
      if (!controller.signal.aborted) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

  return <>
    {project && <Button ref={trigger} aria-haspopup="dialog" variant="destructive-subtle" className={cn("gap-2 rounded-sm text-body-sm md:max-lg:h-11 lg:h-[42px]", className)} onClick={() => {
      setSelected(project);
      setSetupRequired(false);
      setError("");
    }}><Icon name="trash" />Delete project</Button>}
    <ConfirmDialog
      open={!!selected}
      destructive
      busy={busy}
      canConfirm={!setupRequired}
      title="Delete project?"
      description={<>
        <p className="m-0">This permanently removes <strong className="font-medium text-ink [overflow-wrap:anywhere]">{target?.source.name ?? "this project"}</strong> and {drafts ? pluralize(drafts, "saved draft") : "its saved drafts"} from Riflo. Your original video stays untouched in {target ? sourceLabel(target.source) : "its source"}.</p>
        {error && <p className="mt-3 mb-0 text-destructive" role="alert">{error}</p>}
        <span className="sr-only" role="status">{busy ? "Deleting project" : ""}</span>
      </>}
      cancelLabel={setupRequired ? "Close" : "Cancel"}
      confirmLabel={busy ? "Deleting..." : error ? "Retry deletion" : "Delete project"}
      onCancel={() => { if (!operation.current) setSelected(null); }}
      onConfirm={() => void remove()}
    />
  </>;
}
