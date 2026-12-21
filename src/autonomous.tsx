import { useEffect, useRef, useState } from "react";
type Job = {
  ticketId: string;
  status: string;
  kind: string;
  step: number;
  total: number;
  message: string;
};
const headers = { "X-Studio-Run": "1", "Content-Type": "application/json" };
const route = (project: string) =>
  "/api/autonomous/" + encodeURIComponent(project);
export async function startRun(
  project: string,
  body: { brief?: string; ticketId?: string },
): Promise<Job> {
  const res = await fetch(route(project), {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  if (!res.headers.get("content-type")?.includes("json"))
    throw Error("Utilisez le lanceur local de Code Studio pour ce mode.");
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Échec du lancement");
  window.dispatchEvent(new Event("studio-run"));
  return result;
}
const labels: Record<string, string> = {
  plan: "Planification",
  generate: "Génération",
  checked: "Vérification",
  suite: "Tests HTTP",
  baseline: "Contrôle initial",
  patch: "Correction",
  rollback: "Régression écartée",
  rejected: "Nouvelle tentative",
  "invalid patch": "Correction écartée",
  published: "Livraison",
  verified: "Validation",
};
export function RunStatus({
  project,
  onChange,
}: {
  project: string;
  onChange?: (job: Job | null) => void;
}) {
  const [job, setJob] = useState<Job | null>(null);
  const notify = useRef(onChange);
  notify.current = onChange;
  useEffect(() => {
    let stopped = false,
      timer: number | undefined,
      running = false,
      sequence = 0;
    setJob(null);
    notify.current?.(null);
    const poll = async () => {
      const current = ++sequence;
      clearTimeout(timer);
      try {
        const r = await fetch(route(project), { headers });
        if (!r.ok) throw Error();
        const next: Job | null = await r.json();
        if (stopped || sequence !== current) return;
        setJob(next);
        notify.current?.(next);
        running = next?.status === "running";
      } catch {
        /* The standard daemon does not expose this optional route. */
      }
      if (!stopped && sequence === current)
        timer = window.setTimeout(poll, running ? 2500 : 10000);
    };
    window.addEventListener("studio-run", poll);
    window.addEventListener("focus", poll);
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("studio-run", poll);
      window.removeEventListener("focus", poll);
    };
  }, [project]);
  if (!job) return null;
  return (
    <div
      role="status"
      style={{ padding: "6px 0", overflowWrap: "anywhere", maxWidth: "100%" }}
    >
      Autonomie ·{" "}
      {job.status === "running"
        ? (labels[job.kind] || job.kind) +
          (job.total ? " · " + job.step + "/" + job.total + " fichiers" : "")
        : job.status === "interrupted"
          ? "Interrompu"
          : (job.status === "blocked" ? "Bloqué · " : "") + job.message}
    </div>
  );
}
