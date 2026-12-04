import { TaskDeliveryPanel } from "./taskDelivery";
import { TaskRecoveryPanel } from "./taskRecovery";
import { useEffect, useState } from "react";
import * as api from "./api";
import { Button } from "./components/ui/button";
import { ChatStudioDiffPanel } from "./chatStudioDiff";
import { AsyncState } from "./asyncState";
import { redactSecrets } from "./sendContext";
import { classifyReviewChecks, type ReviewCheckState } from "./taskReviewModel";
import { TaskArtifactsPanel } from "./taskArtifacts";

const CHECK_LABEL: Record<ReviewCheckState, string> = {
  executed: "exécuté", not_run: "exécution non confirmée", manual: "manuel", failed: "échec",
};
type Props = {
  taskId: string;
  diff?: api.TaskStudioDiffPayload | null;
  projectId: string | null;
  gitBranch: string | null;
  acceptanceCriteria?: string;
  buildLog: string;
  onApplied?: () => void;
  onOpenEditor: (path: string) => void;
  onOpenPreview: () => void;
  onOpenBranches: () => void;
};

export function TaskReviewPanel({ taskId, diff: cachedDiff, projectId, gitBranch, acceptanceCriteria, buildLog, onApplied, onOpenEditor, onOpenPreview, onOpenBranches }: Props) {
  const [open, setOpen] = useState(false);
  const [task, setTask] = useState<api.TaskStatusResponse | null>(null);
  const [meta, setMeta] = useState<api.StudioProjectMeta | null>(null);
  const [fetchedDiff, setFetchedDiff] = useState<api.TaskStudioDiffPayload | null>(null);
  const [conflicts, setConflicts] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setTask(null); setMeta(null); setConflicts(null); setFetchedDiff(null);
    void Promise.allSettled([
      api.getTask(taskId),
      projectId ? api.getProjectMeta(projectId) : Promise.resolve(null),
      projectId ? api.getGitConflicts(projectId) : Promise.resolve(null),
      cachedDiff?.files.length ? Promise.resolve(cachedDiff) : api.getTaskStudioDiff(taskId),
    ]).then(([taskResult, metaResult, conflictResult, diffResult]) => {
      if (cancelled) return;
      const errors: string[] = [];
      if (taskResult.status === "fulfilled") setTask(taskResult.value); else errors.push(String(taskResult.reason));
      if (metaResult.status === "fulfilled") setMeta(metaResult.value); else errors.push(String(metaResult.reason));
      if (conflictResult.status === "fulfilled") setConflicts(conflictResult.value?.conflict_files ?? null); else errors.push(String(conflictResult.reason));
      if (diffResult.status === "fulfilled") setFetchedDiff(diffResult.value); else errors.push(String(diffResult.reason));
      if (errors.length) setLoadError(errors.join("\n"));
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [open, taskId, cachedDiff, projectId, retry]);

  const diff = fetchedDiff ?? cachedDiff;
  const hasDiff = Boolean(diff?.files.length);
  const capturedPaths = new Set(diff?.files.map(file => file.path));
  const localChanges = (meta?.git_worktree_lines ?? []).filter(({ path }) => !capturedPaths.has(path));
  const checks = classifyReviewChecks({
    progress: (task?.progress ?? []).filter(row => !row.task_id || row.task_id === taskId).map(row => row.message),
    missingManual: task?.acceptance_review?.missing ?? [],
    buildLog,
    outcome: task?.outcome,
  });
  return (
    <section className="task-review" aria-label="Revue des changements">
      <Button type="button" size="sm" variant="secondary" aria-expanded={open} onClick={() => { if (!open) setLoading(true); setOpen(value => !value); }}>
        Revue de la tâche {open ? "— masquer" : "— afficher"}
      </Button>
      {open ? <div className="task-review-body">
        <div className="task-review-actions">
          <Button type="button" size="sm" variant="ghost" onClick={() => onOpenEditor(diff?.files.find(file => file.status !== "deleted" && file.status !== "D")?.path ?? "")}>Ouvrir l'éditeur</Button>
          <Button type="button" size="sm" variant="ghost" onClick={onOpenPreview}>Ouvrir l’aperçu</Button>
          <Button type="button" size="sm" variant="ghost" onClick={onOpenBranches}>Ouvrir les branches</Button>
        </div>
        {loading ? <AsyncState kind="loading" title="Chargement des vérifications…" /> : null}
        {loadError ? <AsyncState kind="partial" title="Revue partielle" description="Certains résultats de la tâche sont indisponibles." detail={redactSecrets(loadError)} action={{ label: "Réessayer", onClick: () => setRetry(value => value + 1) }} /> : null}
        <h4>Vérifications</h4>
        {acceptanceCriteria?.trim() ? <pre className="build-pre">{redactSecrets(acceptanceCriteria)}</pre> : null}
        {!loading ? <ul className="task-review-checks">{checks.map((check, index) => (
          <li key={`${check.label}-${index}`}><strong>{check.label}</strong> · {CHECK_LABEL[check.state]} — {check.detail}</li>
        ))}</ul> : null}
        {diff?.files.length ? <ChatStudioDiffPanel key={taskId} diff={diff} projectId={projectId} onApplied={onApplied} disabled={loading} /> : null}
        {!loading && (!hasDiff || localChanges.length > 0) ? (
          <div className="task-review-local">
            {!hasDiff ? <p className="hint">Aucun diff de tâche disponible.</p> : null}
            {localChanges.length ? (
              <>
                <h4>{hasDiff ? "Modifications locales Git hors diff de la tâche" : "Modifications locales Git"}</h4>
                <p className="hint">Git recense toutes les modifications locales, y compris celles provenant d'autres opérations.</p>
                <ul>{localChanges.map(({ status, path }) => (
                  <li key={path}><code>{status}</code>{" "}
                    {/[DR]/.test(status) ? path : <Button type="button" size="sm" variant="ghost" onClick={() => onOpenEditor(path)}>{path}</Button>}
                  </li>
                ))}</ul>
              </>
            ) : null}
          </div>
        ) : null}
        <details className="task-review-details">
          <summary>Détails Git et livraison</summary>
          <p className="hint">Branche de la tâche {gitBranch || "inconnue"} · Branche actuelle {meta?.git_branch || "inconnue"} · Conflits {conflicts ? conflicts.join(", ") || "aucun" : "indisponibles"}</p>
          <TaskArtifactsPanel taskId={taskId} />
          <TaskRecoveryPanel taskId={taskId} />
          {projectId ? <TaskDeliveryPanel projectId={projectId} taskId={taskId} /> : null}
        </details>
      </div> : null}
    </section>
  );
}
