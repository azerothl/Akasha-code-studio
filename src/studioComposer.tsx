import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { STUDIO_ACTIONS } from "./studioActions";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Select } from "./components/ui/select";
import * as api from "./api";

export type ComposerExecution = {
  model: string;
  criterionPath: string;
  criterionKind: "file_exists" | "command_ok";
  verifyArgv: string;
  cycles: number;
  seconds: number;
  tokens: number;
};
export const defaultExecution: ComposerExecution = {
  model: "",
  criterionPath: "",
  criterionKind: "file_exists",
  verifyArgv: '["npm","test"]',
  cycles: 4,
  seconds: 600,
  tokens: 50000,
};

export function StudioComposer({
  text,
  onText,
  options,
  onOptions,
  projectId,
  taskId,
  busy = false,
}: {
  text: string;
  onText: (text: string) => void;
  options: ComposerExecution;
  onOptions: Dispatch<SetStateAction<ComposerExecution>>;
  projectId: string | null;
  taskId?: string;
  busy?: boolean;
}) {
  const [catalog, setCatalog] = useState<api.StudioExecutionCatalog | null>(
    null,
  );
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [qualifying, setQualifying] = useState(false);
  const [qualificationNote, setQualificationNote] = useState("");
  const qualificationController = useRef<AbortController | null>(null);
  useEffect(() => {
    qualificationController.current?.abort();
    setQualifying(false);
    setQualificationNote("");
    return () => qualificationController.current?.abort();
  }, [options.model]);
  useEffect(() => {
    const controller = new AbortController();
    setCatalog(null);
    setError("");
    void api
      .getStudioExecutionCatalog(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setCatalog(value);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError(
            "Choix du modèle et objectifs indisponibles. Actualisez ou mettez le daemon à jour.",
          );
      });
    return () => controller.abort();
  }, [revision]);
  const actions = /^\/\w*$/.test(text)
    ? STUDIO_ACTIONS.filter((item) => item.name.startsWith(text.slice(1)))
    : [];
  const goal = /^\/goal(?:\s|$)/.test(text);
  const canPrepareVerifiedEdit = Boolean(catalog?.goals && projectId && !busy && !/^\s*\//.test(text));
  const selectedModel = options.model
    ? (() => {
        try {
          const selected = JSON.parse(options.model) as { provider?: string; model?: string };
          return catalog?.models.find(
            (item) => item.provider === selected.provider && item.model === selected.model,
          );
        } catch {
          return undefined;
        }
      })()
    : undefined;
  const choose = (name: string) => {
    onText(`/${name} `);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLTextAreaElement>(".chat-form textarea")
        ?.focus(),
    );
  };
  return (
    <div className="studio-composer-options">
      {actions.length ? (
        <div
          className="composer-palette"
          id="studio-action-list"
          aria-activedescendant={`studio-action-${actions[cursor % actions.length]?.name}`}
          role="listbox"
          aria-label="Actions de l’agent"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setCursor(
                (value) =>
                  (value +
                    (event.key === "ArrowDown" ? 1 : actions.length - 1)) %
                  actions.length,
              );
            }
            if (event.key === "Enter") {
              event.preventDefault();
              choose(actions[cursor % actions.length].name);
            }
            if (event.key === "Escape") onText("");
          }}
        >
          {actions.map((item, index) => (
            <button
              key={item.name}
              id={`studio-action-${item.name}`}
              tabIndex={-1}
              type="button"
              role="option"
              aria-selected={index === cursor % actions.length}
              disabled={item.name === "goal" && !catalog?.goals}
              onClick={() => choose(item.name)}
            >
              <strong>
                /{item.name} · {item.label}
              </strong>
              <span>{item.detail}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div className="composer-toolbar">
      <label className="composer-model">
        Modèle{" "}
        <Select
          aria-label="Modèle de la tâche"
          disabled={!catalog || !projectId}
          value={options.model}
          onChange={(event) =>
            onOptions((previous) => ({
              ...previous,
              model: event.target.value,
            }))
          }
        >
          <option value="">Automatique</option>
          {catalog?.models.map((item) => (
            <option
              key={`${item.provider}/${item.model}`}
              value={JSON.stringify({ provider: item.provider, model: item.model })}
            >
              {item.model} · {item.provider}
            </option>
          ))}
        </Select>
      </label>
      {canPrepareVerifiedEdit ? (
        <Button type="button" size="sm" variant="secondary" onClick={() => {
          onOptions(previous => ({ ...previous, criterionKind: "command_ok" }));
          onText(text.trimStart() ? `/goal ${text.trimStart()}` : "/goal ");
          requestAnimationFrame(() => document.getElementById("studio-goal-command")?.focus());
        }}>Modifier et tester</Button>
      ) : null}
      </div>
      {error ? (
        <p className="hint" role="status">
          {error}{" "}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setRevision((value) => value + 1)}
          >
            Actualiser les modèles
          </Button>
        </p>
      ) : null}
      {options.model ? (
        <details className="composer-model-note">
          <summary>À propos du modèle choisi</summary>
          <p className="hint">
          Route demandée : {JSON.parse(options.model).model}. Le daemon signale
          une erreur si elle est indisponible. Le modèle réellement observé
          apparaît dans le contexte.
          {selectedModel?.context_window_tokens
            ? ` Fenêtre Ollama effective : ${selectedModel.context_window_tokens.toLocaleString("fr-FR")} tokens.`
            : " Fenêtre de contexte fournie par la configuration du fournisseur."}
          </p>
          {selectedModel?.qualification ? <p className="hint">{selectedModel.qualification.status === "qualified" ? "Outils vérifiés" : "Modèle écarté temporairement"} : {selectedModel.qualification.detail}</p> : <p className="hint">Les outils de ce modèle seront vérifiés avant la première exécution.</p>}
          <Button size="sm" variant="ghost" disabled={!selectedModel || qualifying || busy} onClick={() => {
            if (!selectedModel) return;
            const controller = new AbortController();
            qualificationController.current?.abort();
            qualificationController.current = controller;
            setQualifying(true);
            setQualificationNote("Vérification du protocole d’outils, sans modifier les fichiers…");
            void api.qualifyStudioModel(selectedModel, controller.signal).then(result => {
              if (controller.signal.aborted) return;
              setQualificationNote(result.error ?? result.qualification?.detail ?? "Résultat de vérification indisponible.");
              if (result.qualification) setCatalog(previous => previous ? { ...previous, models: previous.models.map(model => model.provider === selectedModel.provider && model.model === selectedModel.model ? { ...model, qualification: result.qualification } : model) } : previous);
            }).catch((error: unknown) => {
              if (!controller.signal.aborted) setQualificationNote(String(error));
            }).finally(() => { if (!controller.signal.aborted) setQualifying(false); });
          }}>{qualifying ? "Vérification…" : "Vérifier les outils du modèle"}</Button>
          {qualificationNote ? <p className="hint" role="status">{qualificationNote}</p> : null}
        </details>
      ) : null}
      {goal ? (
        <fieldset className="composer-goal">
          <legend>Vérification de la modification</legend>
          <p className="hint">
            Choisissez comment vérifier le résultat. Si le contrôle échoue, l'agent peut corriger le code et réessayer dans les limites définies.
            Le daemon peut également exiger le build configuré pour le projet.
          </p>
          <label>
            Vérification
            <Select
              aria-label="Type de vérification de l’objectif"
              value={options.criterionKind}
              onChange={(event) =>
                onOptions((previous) => ({
                  ...previous,
                  criterionKind: event.target
                    .value as ComposerExecution["criterionKind"],
                }))
              }
            >
              <option value="file_exists">Présence d’un fichier</option>
              <option value="command_ok">Commande de test ou de build</option>
            </Select>
          </label>
          {options.criterionKind === "file_exists" ? (
            <label>
              Fichier attendu dans le projet
              <Input
                aria-label="Fichier attendu pour l’objectif"
                placeholder="ex. src/game.ts"
                value={options.criterionPath}
                onChange={(event) =>
                  onOptions((previous) => ({
                    ...previous,
                    criterionPath: event.target.value,
                  }))
                }
              />
            </label>
          ) : (
            <label>
              Commande exécutée dans le projet (arguments JSON)
              <Input
                id="studio-goal-command"
                aria-label="Commande de vérification de l’objectif"
                placeholder='Ex. ["npm","test"]'
                spellCheck={false}
                value={options.verifyArgv}
                onChange={(event) =>
                  onOptions((previous) => ({
                    ...previous,
                    verifyArgv: event.target.value,
                  }))
                }
              />
              <span className="hint">Exemples autorisés par le daemon : <code>["npm","test"]</code> ou <code>["cargo","test"]</code>.</span>
            </label>
          )}
          <details className="goal-limits-details">
          <summary>Limites d'exécution</summary>
          <div className="goal-limits">
            <label>
              Cycles maximum
              <Input
                type="number"
                min={1}
                max={20}
                value={options.cycles}
                onChange={(event) =>
                  onOptions((previous) => ({
                    ...previous,
                    cycles: Number(event.target.value),
                  }))
                }
              />
            </label>
            <label>
              Durée maximum (secondes)
              <Input
                type="number"
                min={30}
                max={3600}
                value={options.seconds}
                onChange={(event) =>
                  onOptions((previous) => ({
                    ...previous,
                    seconds: Number(event.target.value),
                  }))
                }
              />
            </label>
            <label>
              Budget de tokens
              <Input
                type="number"
                min={1000}
                max={1000000}
                value={options.tokens}
                onChange={(event) =>
                  onOptions((previous) => ({
                    ...previous,
                    tokens: Number(event.target.value),
                  }))
                }
              />
            </label>
          </div>
          </details>
          <Button type="button" size="sm" variant="ghost" onClick={() => {
            onText(text.replace(/^\/goal\s*/, ""));
            requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".chat-form textarea")?.focus());
          }}>Retirer la vérification</Button>
          {!catalog?.goals ? (
            <p role="alert">
              Ce daemon ne prend pas en charge les objectifs persistants.
            </p>
          ) : null}
        </fieldset>
      ) : null}
      {taskId ? <StudioGoalStatus key={taskId} taskId={taskId} /> : null}
    </div>
  );
}

const GOAL_STATES: Record<string, string> = {
  active: "En cours",
  paused: "En pause",
  interrupted: "Interrompu",
  completed: "Critères vérifiés",
  blocked: "Bloqué",
  cancelled: "Arrêté",
  budget_exhausted: "Limite atteinte",
  waiting_user_input: "Réponse attendue",
};

function StudioGoalStatus({ taskId }: { taskId: string }) {
  const [goal, setGoal] = useState<api.StudioGoalState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      try {
        const value = await api.getStudioGoal(taskId);
        if (stopped) return;
        setGoal(value);
        setError("");
        if (
          value &&
          ["active", "paused", "interrupted", "waiting_user_input"].includes(
            value.state,
          )
        )
          timer = setTimeout(() => void refresh(), 3000);
      } catch {
        if (!stopped) {
          setError("Le suivi de l’objectif est temporairement indisponible.");
          timer = setTimeout(() => void refresh(), 5000);
        }
      }
    };
    void refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [taskId]);
  async function control(action: "pause" | "resume" | "cancel") {
    setBusy(true);
    setError("");
    try {
      if (action === "pause") await api.pauseTask(taskId);
      else if (action === "resume") await api.resumeTask(taskId);
      else await api.cancelTask(taskId);
      setGoal(await api.getStudioGoal(taskId));
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }
  if (!goal) return null;
  return (
    <section className="goal-progress" aria-label="Objectif en cours">
      <strong>Objectif · {GOAL_STATES[goal.state] || "État inconnu"}</strong>
      <p>
        {goal.cycles}/{goal.max_cycles} cycles · {Math.round(goal.elapsed_ms / 1000)}/{goal.max_seconds} s
      </p>
      <details>
        <summary>Consigne et diagnostic</summary>
        <p>{goal.objective}</p>
        {goal.detail ? <p className="hint">{goal.detail}</p> : null}
        <p className="hint">{goal.tokens_used}/{goal.max_tokens} jetons</p>
      </details>
      <div className="project-actions-row">
        {["active", "waiting_user_input"].includes(goal.state) ? (
          <Button
            size="sm"
            disabled={busy}
            onClick={() => void control("pause")}
          >
            Mettre en pause
          </Button>
        ) : ["paused", "interrupted"].includes(goal.state) ? (
          <Button
            size="sm"
            disabled={busy}
            onClick={() => void control("resume")}
          >
            Reprendre l’objectif
          </Button>
        ) : null}
        {["active", "paused", "interrupted", "waiting_user_input"].includes(
          goal.state,
        ) ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => void control("cancel")}
          >
            Arrêter l’objectif
          </Button>
        ) : null}
      </div>
      {error ? <p role="alert">{error}</p> : null}
    </section>
  );
}
