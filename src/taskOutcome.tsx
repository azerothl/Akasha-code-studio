import type { TaskOutcome } from "./api";
import { redactSecrets } from "./sendContext";
import { looksLikeContextWindowFailure, unconfirmedProjectBuildMessage } from "./studioUiModel";

const REASONS: Record<string, string> = {
  success: "Exécution terminée",
  model_empty: "Réponse du modèle vide",
  tool_loop: "Répétition d’outils détectée",
  tool_error: "Aucune opération d’outil n’a abouti",
  budget_exhausted: "Budget ou quota atteint",
  provider_error: "Erreur du fournisseur de modèle",
  timeout: "Délai dépassé",
  inactivity_timeout: "Aucun signal de progression reçu",
  tool_round_limit: "Limite de tours d’outils atteinte",
  verification_failed: "Vérification en échec",
  context_unavailable: "Règles ou skills du projet indisponibles",
  subtask_failed: "Sous-tâche non aboutie",
  missing_deliverables: "Livrables manquants",
  failed: "Échec enregistré par le daemon",
  cancelled: "Annulée",
  paused: "En pause",
  interrupted: "Interrompue",
  waiting_user_input: "Réponse utilisateur attendue",
};

export function outcomeLabel(outcome: TaskOutcome): string {
  if (outcome.termination_reason === "verification_failed" && unconfirmedProjectBuildMessage(outcome)) {
    return "Build non confirmé";
  }
  if (outcome.result === "succeeded") {
    if (outcome.planning_verified && !outcome.acceptance_verified) return "Planification vérifiée";
    return outcome.acceptance_verified ? "Critères d'acceptation vérifiés" : "Vérification requise";
  }
  const reason = REASONS[outcome.termination_reason] ?? `Fin : ${outcome.termination_reason}`;
  return outcome.result === "partial" ? `Résultat partiel · ${reason}` : reason;
}

/** Only trust the version whose evidence contract this client understands. */
export function supportedOutcome(outcome: TaskOutcome | null | undefined): TaskOutcome | null {
  return outcome?.schema_version === 1 && typeof outcome.termination_reason === "string"
    && typeof outcome.result === "string" && (outcome.reason == null || typeof outcome.reason === "string")
    && Array.isArray(outcome.verification) ? outcome : null;
}

export function taskFeedbackKind(status: string, raw?: TaskOutcome | null): "partial" | "error" | "success" {
  const outcome = supportedOutcome(raw);
  if (outcome?.result === "partial") return "partial";
  if (status === "failed" || status === "interrupted") return "error";
  return status === "completed" && outcome?.result === "succeeded" && outcome.acceptance_verified === true ? "success" : "partial";
}

export function taskFeedbackTitle(status: string, raw?: TaskOutcome | null): string | null {
  const outcome = supportedOutcome(raw);
  if (status === "failed" && looksLikeContextWindowFailure(outcome?.reason)) {
    return "Contexte trop volumineux pour le modèle";
  }
  return outcome ? outcomeLabel(outcome) : status === "completed" ? "Vérification requise" : null;
}

export function TaskOutcomeSummary({ outcome: raw, status }: { outcome?: TaskOutcome | null; status?: string }) {
  const outcome = supportedOutcome(raw);
  if (!outcome) return <p className="hint">{status === "completed" ? "Vérification requise. " : ""}Résultat structuré indisponible pour cette tâche.</p>;
  return <div className={`task-outcome task-outcome--${taskFeedbackKind(status ?? "", outcome)}`}>
    <p><strong>{outcomeLabel(outcome)}</strong></p>
    <p className="hint">{outcome.acceptance_verified === true
      ? "Critères configurés vérifiés par le daemon."
      : outcome.verification.length === 0 && status !== "completed" ? "Aucune vérification du résultat n’a pu être exécutée."
      : outcome.planning_verified ? "Le plan a été contrôlé. La validation du code reste à faire."
      : "Passez en revue les changements et exécutez les tests du projet."}
      {typeof outcome.successful_tool_calls === "number" ? ` Outils : ${outcome.successful_tool_calls} opération(s) réussie(s), ${outcome.failed_tool_calls ?? 0} en échec.` : ""}
    </p>
    {outcome.result === "partial" ? <p className="hint">Des étapes ont réussi. Consultez les fichiers et le diff avant de relancer la demande.</p> : null}
    {outcome.reason && !unconfirmedProjectBuildMessage(outcome, outcome.reason) ? <details><summary>Motif de terminaison</summary><pre className="build-pre">{redactSecrets(outcome.reason)}</pre></details> : null}
  </div>;
}
