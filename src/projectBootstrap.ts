import type { StudioCodeMode } from "./api";

export function localFrontendBrief(summary: string, preset: string, mode: StudioCodeMode, hasServices: boolean) {
  if (preset !== "vite_react_ts" || mode === "plan" || hasServices || summary.length > 600) return;
  if (!/\b(localStorage|hors ligne|sans serveur|offline|sans backend)\b/i.test(summary)) return;
  if (/\b(api|backend|serveur|server|database|authentification|synchronisation|cloud|multiutilisateur|supabase|firebase)\b/i.test(summary.replace(/sans (serveur|backend)( externe)?/gi, ""))) return;
  const criteria = [
    summary,
    "Interface responsive et lisible avec styles réels, états visuels distincts et contrôles accessibles.",
    "Vérifier le parcours demandé et le build de production. Signaler tout contrôle non exécuté.",
  ];
  if (/localStorage/i.test(summary)) {
    criteria.push("Importer { usePersistentState } depuis './usePersistentState' (déjà fourni). Pour chaque état persistant remplacer useState par usePersistentState<Type>('clé', valeurInitiale). Aucun effet de lecture ou écriture dans App.tsx. Vérifier le remontage sous StrictMode.");
  }
  return {
    message: ["Le ticket existe déjà. Délègue à studio_frontend avec le résumé et TOUS les critères ci-dessous mot pour mot, sans créer de ticket supplémentaire. Implémente directement cette application dans le projet Vite existant avec les outils de fichiers. Remplace le contenu provisoire de src/App.tsx. Écris src/App.css puis importe-le dans src/App.tsx. Utilise du React standard sans styled-jsx.", ...criteria, "Déclare tous les hooks avant les calculs dérivés. Pour chaque filtre, vérifie les cas inclus et exclus. Le test Vitest est déjà fourni dans src/test/studio-startup.test.tsx. Conserve-le intact. Concentre les modifications sur src/App.tsx et src/App.css. Installe les dépendances si nécessaire. Le daemon vérifie npm run build et npm test."].join("\n"),
    ticket: {
      title: "Interface locale — " + summary.slice(0, 90),
      assigned_agent: "studio_frontend",
      creation_key: "bootstrap:local-frontend",
      description: summary,
      acceptance_criteria: criteria.map(text => ({text})),
    },
  };
}

export const planningInstructions = "Complète les quatre tickets existants avec studio_update_ticket en utilisant leurs identifiants. Ajoute à chacun des critères d’acceptation spécifiques au résumé, conserve les dépendances et vérifie le Kanban avant de conclure. Un tableau dans la réponse ne met pas à jour les tickets.";

// Static diagnostics only. A successful build alone cannot detect lost state.
export function frontendIssues(summary: string, app: string, css: string) {
  const issues: string[] = [];
  if (/Application en préparation/.test(app)) issues.push("Remplacer le contenu provisoire dans src/App.tsx.");
  if (/localStorage/i.test(summary)) {
    if (!/localStorage/.test(app) && !/use\w*(Storage|Persist)/i.test(app)) {
      issues.push("Vérifier que la sauvegarde et la restauration localStorage sont implémentées.");
    } else if (/useEffect\s*\(\s*\(\s*\)\s*=>\s*\{[^}]*localStorage\.getItem/.test(app) &&
               /useEffect\s*\(\s*\(\s*\)\s*=>\s*(?:\{\s*)?localStorage\.setItem/.test(app) && /useState[^;\n]*\(\s*\[\s*\]\s*\)/.test(app)) {
      issues.push("Perte de données probable sous StrictMode. Lire localStorage dans un initialiseur useState(() => ...) avec try/catch, supprimer l'effet de lecture, garder l'effet de sauvegarde. Tester un remontage après modification.");
    }
  }
  const labels = summary.match(/\bfiltres?\s*:?\s*([^.;\n]+)/i)?.[1]?.split(/\s*,\s*|\s+et\s+/i) ?? [];
  if (labels.length >= 2 && labels.slice(0, 2).every(label => !app.toLowerCase().includes(label.trim().toLowerCase()))) {
    issues.push("Vérifier les libellés visibles des filtres dans la langue et avec les noms du résumé.");
  }
  if (!css.includes("{") && !/style\s*=|<style|styled\.|className=.*\b(?:flex|grid|p-\d)/.test(app)) {
    issues.push("Ajouter des styles responsive réels dans le CSS importé ou dans le composant.");
  }
  return issues;
}
export const frontendAcceptance: import("./api").StudioAcceptancePayload = {
  criteria: [
    { id: "production", text: "Compiler le projet Vite et vérifier TypeScript", kind: "command_ok", argv: ["npm", "run", "build"] },
    { id: "regression", text: "Exécuter les tests Vitest du projet", kind: "command_ok", argv: ["npm", "test"] },
  ],
};

// Installed only in a freshly scaffolded project, before any agent can edit it.
export const startupTest = `import { StrictMode } from "react";
import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import App from "../App";

test("affiche une interface après démarrage et remontage sous StrictMode", () => {
  for (let pass = 0; pass < 2; pass++) {
    const view = render(<StrictMode><App /></StrictMode>);
    expect(view.container.firstElementChild).not.toBeNull();
    expect(view.container).not.toHaveTextContent("Application en préparation");
    view.unmount();
  }
});
`;

export function projectTests(summary: string) {
  const checklist = [/todo|tâches/i, /entrée/i, /vides?/i, /coch/i, /localStorage/i, /filtres/i, /toutes/i, /actives/i, /terminées/i];
  if (!checklist.every(pattern => pattern.test(summary))) return startupTest;
  return startupTest + `
import { screen, fireEvent } from "@testing-library/react";

test("liste à cocher : saisie, filtres et conservation après remontage", () => {
  localStorage.clear();
  const mount = () => render(<StrictMode><App /></StrictMode>);
  const view = mount();
  const add = (value: string) => {
    const field = screen.getAllByRole("textbox")[0] as HTMLInputElement;
    fireEvent.change(field, {target: {value}});
    const submit = fireEvent.keyDown(field, {key:"Enter", code:"Enter"});
    if (submit && field.form && field.value === value) fireEvent.submit(field.form);
  };
  add("   ");
  expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  add("Lire un roman");
  const box = screen.getByRole("checkbox");
  fireEvent.click(box);
  add("Faire les courses");
  view.unmount();
  mount();
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  const filter = (name: RegExp) => fireEvent.click(screen.getByText(name));
  filter(/^Actives/i);
  expect(screen.getByText("Faire les courses")).toBeVisible();
  expect(screen.queryByText("Lire un roman")).toBeNull();
  filter(/^Terminées/i);
  expect(screen.getByText("Lire un roman")).toBeVisible();
  expect(screen.getByRole("checkbox")).toBeChecked();
  filter(/^Toutes/i);
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);
});
`;
}

export const persistentStateHook = `import { useEffect, useState } from "react";

// One stable storage key per state for the lifetime of the component.
export function usePersistentState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return initial;
      const parsed = JSON.parse(raw);
      if (Array.isArray(initial) && !Array.isArray(parsed)) return initial;
      return parsed as T;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      console.warn("Stockage local indisponible. Modifications conservées en mémoire.");
    }
  }, [key, value]);
  return [value, setValue] as const;
}
`;
