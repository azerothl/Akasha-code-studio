import type { StudioCodeMode } from "./api";

export function localFrontendBrief(summary: string, preset: string, mode: StudioCodeMode, hasServices: boolean) {
  if (preset !== "vite_react_ts" || mode === "plan" || hasServices || new TextEncoder().encode(summary).length > 4096) return;
  // JS word boundaries split accented words. Match only whole Unicode terms,
  // including when removing explicit exclusions from a local-only brief.
  const text = summary.normalize("NFC");
  if (!/(?<![\p{L}\p{M}\p{N}_])(?:localStorage|hors ligne|sans serveur|offline|sans backend)(?![\p{L}\p{M}\p{N}_])/iu.test(text)) return;
  const scope = text.replace(/(?<![\p{L}\p{M}\p{N}_])sans (?:serveur|backend)(?: externe)?(?![\p{L}\p{M}\p{N}_])/giu, "");
  if (/(?<![\p{L}\p{M}\p{N}_])(?:api|backend|serveur|server|database|authentification|synchronisation|cloud|multiutilisateur|supabase|firebase)(?![\p{L}\p{M}\p{N}_])/iu.test(scope)) return;
  const criteria = [
    summary,
    "Interface responsive et lisible avec styles réels, états visuels distincts et contrôles accessibles.",
    "Vérifier le parcours demandé et le build de production. Signaler tout contrôle non exécuté.",
  ];
  if (/localStorage/i.test(summary)) {
    criteria.push("Importer { usePersistentState } depuis './usePersistentState' (fichier fourni src/usePersistentState.ts). Pour chaque état persistant remplacer useState par usePersistentState<Type>('clé', valeurInitiale). Aucun effet de lecture ou écriture dans App.tsx. Vérifier le remontage sous StrictMode.");
  }
  const range = integerRange(summary);
  if (intervalChecks(summary)) {
    criteria.push("Calcule la durée avec une seule fonction sur une liste : somme des durées + Math.max(0, liste.length - 1) fois l’intervalle. Appelle-la sur la liste candidate pour le refus, et sur la liste actuelle pour les totaux affichés. Une seule entrée ne consomme aucun intervalle.");
  }
  if (/(?:^|\s)(?:tri(?:er|é(?:e)?s?|s?)|sort(?:ed|ing)?|ordonn(?:er|é(?:e)?s?))(?=\s|[.,;]|$)/iu.test(text)) {
    criteria.push("Tri demandé : construis la liste affichée par filtrage puis tri d’une copie selon la clé demandée, même sans filtre actif. Affiche cette liste triée. Vérifie deux ajouts dans l’ordre inverse et la suppression par id stable. Pour les totaux, respecte la portée demandée (globale ou filtrée).");
  }
  if (/(historique|archiv|history)/i.test(summary) && !isChecklist(summary)) {
    criteria.push("Pour une archive groupée, garde un enregistrement par action dans un tableau de groupes {id, items: copie des lignes} sans aplatir ni remplacer les détails par un total. Rendu imbriqué : affiche chaque groupe et dans celui-ci CHAQUE ligne avec ses champs d’origine. Calcule les cumuls sur toutes les lignes. Interdis les groupes vides.");
  }
  if (requiresLineProduct(summary)) {
    criteria.push("Le contrôle des produits par ligne utilise form avec button submit, labels Quantité et Prix unitaire (ou Quantity et Unit price), champs number, et lignes li ou tbody tr. Chaque ligne affiche distinctement le résultat numérique du produit de ses deux facteurs.");
  }
  if (visibleZero(summary)) {
    criteria.push("État vide : garde le résumé et les valeurs calculées visibles dès le premier rendu et après suppression du dernier élément. Affiche zéro avec la précision demandée et protège toute division par zéro.");
  }
  if (/(?:deux|2) décimales/iu.test(summary)) {
    criteria.push("Pour les résultats demandés à deux décimales, conserve la valeur numérique pour les calculs et affiche directement la chaîne de toFixed(2) dans le JSX. Vérifie les zéros finaux après suppression, même pour un résultat entier.");
  }
  if (/sans (?:changer|modifier|affecter)[^.]*totaux/i.test(summary)) {
    criteria.push("Calcule tous les agrégats globaux sur la collection complète avant filtre. Le filtre ne change que les lignes affichées. Vérifie les totaux avec deux lignes distinctes avant et après filtrage.");
  }
  if (/valeur absolue/i.test(summary)) {
    criteria.push("Conserve les différences signées par ligne. Pour chaque cumul demandé en valeur absolue, additionne les magnitudes positives avec Math.abs. Vérifie le signe du résultat final séparément des cumuls.");
  }
  if (/refuse[^.]*(?:sans (?!tenir compte|distinction|considérer)|moins de |dépassement)/i.test(summary)) {
    criteria.push("Traduis chaque refus en une condition avant insertion. Sans X ou moins de 1 X impose X >= 1 même si le total est positif. Vérifie aussi la capacité cumulée avant ajout et accepte sa borne exacte.");
  }
  if (integerGroup(summary) && /(?:liste|affiche) chaque [^.]*? avec (?:un |le |l['’])?(?:effectif|nombre (?:de |d['’])|quantité totale)[^.]*montant/iu.test(summary)) {
    criteria.push("Pour chaque ligne, affiche séparément le nombre total demandé (somme des deux quantités) et son montant. Vérifie que le JSX de la ligne montre leur somme même si les deux quantités sont déjà visibles.");
  }
  if (requiresCheckbox(summary)) {
    criteria.push("Case demandée : utilise un input type=checkbox avec label accessible et checked contrôlé, pas un texte statique. Si le filtre doit persister, lie son booléen à usePersistentState<boolean>. Vérifie les deux états.");
  }
  const minimum = integerMinimum(summary);
  const mixed = mixedIntegerBounds(summary);
  if (!range && mixed.length) {
    criteria.push("Respecte séparément les bornes inclusives des champs entiers. " + mixed.map(f =>
      f.subject + " >= " + f.min + (f.min === 0 ? " (zéro autorisé)" : " (zéro interdit)")).join(", ") + ". Les valeurs de chaque champ doivent être des entiers sûrs.");
  }
  if (!range && minimum !== undefined && !isChecklist(summary) && !isBudgetLedger(summary)) {
    const condition = minimum === 0 ? ">= 0 (zéro autorisé)" : "> 0";
    criteria.push(`Pour la saisie entière concernée, form onSubmit avec bouton type="submit", input type="number" min={${minimum}} step={1} required. Avant mutation : Number puis Number.isSafeInteger et ${condition}. Ne tronque jamais via parseInt. Les champs décimaux gardent leurs propres bornes et leur propre step.`);
  }
  if (range && !isChecklist(summary) && !isBudgetLedger(summary)) {
    criteria.push(`Saisie entière : utilise un form onSubmit avec preventDefault, bouton type="submit", label associé et input type="number" min={${range.min}} max={${range.max}} step={1}. Garde la saisie brute en string avec useState. Avant toute mutation, rejette le vide si requis, puis convertis par Number, vérifie Number.isSafeInteger et les deux bornes. Jamais parseInt ni arrondi. Le test vérifie les contraintes HTML et les valeurs invalides. Autres boutons type="button".`);
  }
  if (isBudgetLedger(summary)) {
    criteria.push("Vue contrôlée fournie src/EntryForm.tsx. Importe { LedgerView, type Entry, type Operation } depuis './EntryForm'. Entry = {label:string, cents:number, type:'Revenu'|'Dépense', category:string}. Operation = Entry & {id:string}. TOUT en centimes entiers, aucune conversion dans App. LedgerView gère la saisie et le formatage.");
    criteria.push("Rends uniquement LedgerView avec ces props obligatoires : categories (['Salaire','Courses','Loisirs']), items (Operation[] filtrées par catégorie), filter (string, initial Toutes), onFilter (setter), onAdd (Entry brute à valider, rejette espaces et cents <= 0, ajoute id crypto.randomUUID()), onRemove (id string), income, expenses, balance (trois nombres en centimes calculés AVANT filtrage sur toutes les opérations par type). Utilise usePersistentState<Operation[]> et usePersistentState<string>. Aucun autre composant ni fichier.");
  }
  if (isChecklist(summary)) {
    criteria.push("Restaurer le filtre actif après rechargement. Le test src/test/studio-startup.test.tsx vérifie les trois filtres après remontage, les tâches et la suppression.");
    criteria.push("Vérifier dans src/ChecklistView.tsx le formulaire avec onSubmit pour Entrée, des cases à cocher natives et des boutons de filtre dont les textes visibles sont exactement Toutes, Actives, Terminées. Garde le code TSX court et vérifie les balises fermantes.");
  }
  // Long local projects provision the same neutral infrastructure but
  // retain the initial tracker, four dependent tickets and separate reviews.
  const phased = summary.length > 600;
  if (phased && (isChecklist(summary) || isBudgetLedger(summary))) return;
  return {
    phased,
    message: isChecklist(summary) ? [
      summary,
      "Remplace uniquement src/App.tsx avec write_code. Exporte App par défaut et importe './App.css'.",
      "Vue contrôlée fournie, ne réécris pas son JSX. Import nommé { ChecklistView, type Item, type Filter } depuis './ChecklistView'.",
      "Utilise crypto.randomUUID() natif du navigateur pour chaque nouvel id, sans bibliothèque externe. Item = {id:string, text:string, completed:boolean}. Filter = 'Toutes' | 'Actives' | 'Terminées'.",
      "Props obligatoires de ChecklistView : title (français), items (Item[] filtrés), filter (Filter), onFilter (nouveau Filter), onAdd (texte brut), onToggle et onRemove (id string).",
      "Implémente l'état, les mutations, le rejet des espaces et le filtrage dans App. Importe { usePersistentState } depuis './usePersistentState'. Déclare const [items, setItems] = usePersistentState<Item[]>('items', []) et const [filter, setFilter] = usePersistentState<Filter>('filter', 'Toutes'). Le filtre doit survivre au rechargement. Passe onFilter={setFilter}.",
      "Les tests Vitest sont fournis, ne les modifie pas. Les dépendances sont prêtes. Le daemon vérifie le build et les tests."
    ].join("\n") : [
      "Ticket existant. Première action write_code sur src/App.tsx (simple placeholder à remplacer entièrement). Un seul fichier complet avec export default App. Importe React et tous les hooks utilisés en tête de fichier, puis './App.css' fourni. Pas de dépendance externe. Code compact. Listes typées avec id stable, résultats dérivés à chaque rendu. Pour les select natifs garde des string simples, sans cast TS dans le JSX. Labels associés. Libellés en langage courant avec les mots de la demande, sans variables ni expressions de calcul internes. En JSX écris les compteurs {n}/{max} sans dollar parasite. Vérifie le texte rendu, aucun NaN ni undefined. Sépare les valeurs voisines. Pour les nombres conserve la saisie en string initialement vide, refuse le vide avant conversion Number au submit.",
      ...(integerGroup(summary) ? [] : ["Pour les champs acceptant des décimales, utilise step='any'."]),
      "Avant écriture, associe chaque exigence à un élément visible ou à une règle vérifiable. Pour chaque ligne, écris dans le JSX la liste complète des valeurs demandées. Rends chaque total, taux, prix ou bilan demandé par élément directement dans le map, même si les opérandes sont visibles. Les agrégats globaux ne remplacent pas les calculs par ligne. Respecte les unités, seuils et arrondis. Utilise des champs natifs adaptés, rejette les chaînes vides après trim et valide les nombres avant mutation.",
      ...criteria,
      ...(integerGroup(summary) ? ["Tous les champs numériques du groupe sont entiers, du premier au dernier. Les décimales demandées à l'affichage concernent le résultat. Utilise step='1' et required pour chacun dans un formulaire natif. Vérifie Number.isInteger(Number(v)) et v.trim() avant insertion pour chaque champ. Ne tronque pas les fractions avec parseInt."] : []),
      ...(onlyLabel(summary) ? ["Libellé exact de la case : " + onlyLabel(summary) + ". Décochée au démarrage, cochée pour restreindre les résultats, sans inversion."] : []),
      "Texte JSX : jamais de signe inférieur ou supérieur brut dans un libellé, sinon TS1003. Utilise des mots, &lt; ou &gt;. Reprends mot pour mot le libellé demandé des cases à cocher, cohérent avec le sens du filtre.",
      ...(requiresPresentNumbers(summary) ? ["Attention Number('') vaut 0. Pour les nombres obligatoires, utilise required et vérifie avant toute conversion if (champs.some(v => v.trim() === '')) return. Un champ effacé doit rester vide. Zéro explicite est distinct du vide."] : []),
      "Dépendances installées. Garde src/test/studio-startup.test.tsx intact. Lance npm run build et npm test.",
    ].join("\n"),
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
  const labels = app.includes("from './ChecklistView'") || app.includes('from "./ChecklistView"') ? [] : summary.match(/\bfiltres?\s*:?\s*([^.;\n]+)/i)?.[1]?.split(/\s*,\s*|\s+et\s+/i) ?? [];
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

function checkDisplay(root: HTMLElement) {
  // A stray template marker in a JSX fraction renders as a dollar.
  expect(root.textContent).not.toMatch(/\\d\\s*\\/\\s*\\$\\s*\\d|\\b(?:NaN|undefined|Infinity)\\b|\\$\\{[^}]+\\}/);
}

test("affiche une interface après démarrage et remontage sous StrictMode", () => {
  for (let pass = 0; pass < 2; pass++) {
    const view = render(<StrictMode><App /></StrictMode>);
    checkDisplay(view.container);
    expect(view.container.firstElementChild).not.toBeNull();
    expect(view.container).not.toHaveTextContent("Application en préparation");
    view.unmount();
  }
});
`;

export function isChecklist(summary: string) {
  const checklist = [/todo|tâches/i, /entrée/i, /vides?/i, /coch/i, /localStorage/i, /filtres/i, /toutes/i, /actives/i, /terminées/i];
  return checklist.every(pattern => pattern.test(summary));
}

export function isBudgetLedger(summary: string) {
  const lower = summary.toLowerCase();
  return !/sans filtre|sans suppression|par catégorie uniquement|multi-devises/.test(lower) && ["budget","libellé","montant","revenus","dépenses","solde","globaux","décimales",
    "salaire","courses","loisirs","ajouter","supprimer","toutes","filtre","catégorie",
    "localstorage","négatifs","vides","rechargement"].every(word => lower.includes(word));
}

const ledgerTests = String.raw`
import { screen, fireEvent } from "@testing-library/react";

test("budget : saisie, totaux globaux, filtre persistant et suppression", () => {
  localStorage.clear();
  const mount = () => render(<StrictMode><App /></StrictMode>);
  let view = mount();
  const change = (el: Element, value: string) => fireEvent.change(el, {target:{value}});
  const select = (name: string, label: string) => {
    const field = screen.getByRole("combobox", {name});
    const option = Array.from(field.querySelectorAll("option")).find(o => o.text.trim() === label);
    expect(option).toBeDefined();
    change(field, option!.value);
  };
  const add = (name: string, value: string, type = "Revenu", category = "Salaire") => {
    change(screen.getByRole("textbox"), name);
    change(screen.getByRole("spinbutton"), value);
    select("Type", type);
    select("Catégorie", category);
    fireEvent.click(screen.getByRole("button", {name:"Ajouter"}));
  };
  const buttons = () => screen.queryAllByRole("button", {name:/supprimer/i});
  const totals = (expected: string[]) => {
    const text = view.container.textContent!.replace(/\s/g,"").replace(/,/g,".");
    ["Revenus","Dépenses","Solde"].forEach((label,i) =>
      expect(text.replace(/:/g,"")).toContain(label + expected[i]));
  };
  add("  ","3"); add("Invalide","0"); add("Invalide","-5");
  expect(buttons()).toHaveLength(0);
  add("Prime","201.10"); add("Marché","30.15","Dépense","Courses");
  expect(buttons()).toHaveLength(2);
  select("Filtre","Courses");
  view.unmount();
  view = mount();
  expect(screen.getByRole("combobox",{name:"Filtre"})).toHaveDisplayValue("Courses");
  expect(view.container).toHaveTextContent("Marché");
  expect(view.container).not.toHaveTextContent("Prime");
  totals(["201.10","30.15","170.95"]);
  expect(buttons()).toHaveLength(1);
  fireEvent.click(buttons()[0]);
  select("Filtre","Toutes");
  view.unmount();
  view = mount();
  expect(buttons()).toHaveLength(1);
  expect(view.container).toHaveTextContent("Prime");
  totals(["201.10","0.00","201.10"]);
  view.unmount();
});
`;

export function projectTests(summary: string) {
  if (isBudgetLedger(summary)) return startupTest + ledgerTests;
  if (!isChecklist(summary)) {
    const range = integerRange(summary);
    const tests = startupTest + interactionChecks(summary) + intervalChecks(summary) + (requiresCheckbox(summary) ? checkboxChecks(summary) : "") + (visibleZero(summary) ? emptyStateChecks : "") + (requiresLineProduct(summary) ? lineProductChecks : "");
    if (range) return tests + numericChecks(range);
    const min = integerMinimum(summary);
    return min === undefined ? tests : tests + numericChecks({ min });
  }
  return startupTest + `
import { screen, fireEvent } from "@testing-library/react";

test("liste à cocher : saisie, filtres et conservation après remontage", () => {
  localStorage.clear();
  const mount = () => render(<StrictMode><App /></StrictMode>);
  let view = mount();
  const add = (value: string) => {
    const field = screen.getAllByRole("textbox")[0] as HTMLInputElement;
    fireEvent.change(field, {target: {value}});
    const enter = {key:"Enter", code:"Enter", keyCode:13};
    const proceed = fireEvent.keyDown(field, enter);
    if (proceed && field.value === value) {
      const submit = fireEvent.keyPress(field, {...enter, charCode:13});
      if (submit && field.form && field.value === value) fireEvent.submit(field.form);
    }
    fireEvent.keyUp(field, enter);
  };
  add("   ");
  expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  add("Lire un roman");
  const box = screen.getByRole("checkbox");
  fireEvent.click(box);
  add("Faire les courses");
  view.unmount();
  view = mount();
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  const filter = (name: RegExp) => {
    fireEvent.click(screen.getByText(name));
    view.unmount();
    view = mount();
    expect(screen.getByText(name)).toHaveAttribute("aria-pressed", "true");
  };
  filter(/^Actives/i);
  expect(screen.getByText("Faire les courses")).toBeVisible();
  expect(screen.queryByText("Lire un roman")).toBeNull();
  filter(/^Terminées/i);
  expect(screen.getByText("Lire un roman")).toBeVisible();
  expect(screen.getByRole("checkbox")).toBeChecked();
  filter(/^Toutes/i);
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  const checked = screen.getByRole("checkbox", {checked: true});
  fireEvent.click(checked);
  expect(screen.queryByRole("checkbox", {checked: true})).toBeNull();
  const row = screen.getByText("Lire un roman").closest("li");
  expect(row).not.toBeNull();
  fireEvent.click(row!.querySelector("button")!);
  view.unmount();
  mount();
  expect(screen.queryByText("Lire un roman")).toBeNull();
  expect(screen.getByText("Faire les courses")).toBeVisible();
  expect(screen.getByRole("checkbox")).not.toBeChecked();
});
`;
}

export function persistentStateHook(projectId: string) {
  return `import { useEffect, useState } from "react";

// One stable storage key per state for the lifetime of the component.
export function usePersistentState<T>(key: string, initial: T) {
  const storageKey = ${JSON.stringify('studio:' + projectId + ':')} + key;
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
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
      localStorage.setItem(storageKey, JSON.stringify(value));
    } catch {
      console.warn("Stockage local indisponible. Modifications conservées en mémoire.");
    }
  }, [storageKey, value]);
  return [value, setValue] as const;
}
`;
}

export const baseStyles = `
*, *::before, *::after { box-sizing: border-box }
body { margin: 0; background: #f3f6fa; color: #172338; font: 1rem/1.5 system-ui, sans-serif; overflow-wrap: anywhere }
#root { max-width: 44rem; margin: 5vh auto; padding: 1rem }
#root > :first-child { background: white; border: 1px solid #dfe5ec; border-radius: 1rem; padding: clamp(1rem, 4vw, 2rem); box-shadow: 0 6px 24px #2040680d }
h1 { margin-top: 0; font-size: 1.65rem }
input, button, select, textarea { max-width: 100%; font: inherit; border-radius: .5rem; border: 1px solid #acbacc; padding: .5rem .75rem }
input:not([type=checkbox]) { flex: 1; min-width: 0; width: 100% }
input[type=checkbox] { width: 1.15rem; height: 1.15rem; accent-color: #165bb6 }
button { cursor: pointer; color: #164983; background: #fff }
button:hover { background: #edf5ff }
button[aria-pressed=true], button.active, button[type=submit] { background: #154e9c; color: white; border-color: #154e9c }
button:focus-visible, input:focus-visible { outline: 3px solid #3980db; outline-offset: 2px }
form, nav, .filters, .input-group, li, label { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap }
ul { padding: 0; list-style: none }
li { padding: .65rem 0; border-bottom: 1px solid #e1e7ee }
li button { margin-left: auto }
@media (max-width: 46rem) {
  table { display:block; min-width:0; max-width:100%; overflow-x:auto; overflow-wrap:normal; border-spacing:0 }
  th, td { padding:.5rem; border-bottom:1px solid #e1e7ee; text-align:start }
  th { background:#edf3fa }
  td button { white-space:nowrap; max-width:none }
}
.ledger-totals {display:flex; flex-wrap:wrap; gap:.75rem; margin-bottom:1.25rem}
:where(div, article, section, li) > span + :where(span,button) { margin-inline-start:.6rem }
:where(div, article, section, li) > span { overflow-wrap:anywhere }
.ledger-totals p {flex:1; padding:.75rem; margin:0; border-radius:.6rem; background:#edf3fa}
.ledger-totals strong {display:block; white-space:nowrap}
li.completed label, li.completed span { text-decoration: line-through; color: #546478 }
`;
export function readyForReview(outcome?: import("./api").TaskOutcome | null) {
  return outcome?.acceptance_verified === true && outcome.result === "succeeded"
    && frontendAcceptance.criteria.every(({id}) => outcome.verification.some(check =>
      check.kind === "acceptance" && check.id === id && check.status === "passed" && check.exit_code === 0));
}

export function reviewDescription(description: string, taskId: string, outcome?: import("./api").TaskOutcome | null) {
  if (!readyForReview(outcome)) return description;
  return [
    description,
    "Vérifications du daemon pour la tâche " + taskId,
    ...frontendAcceptance.criteria.map(c => (c.argv ?? []).join(" ") + " — code de sortie 0"),
    ...(isChecklist(description) ? [
      "Fichiers à examiner : src/App.tsx, src/ChecklistView.tsx, src/usePersistentState.ts, src/App.css et src/test/studio-startup.test.tsx.",
      "Le champ de saisie est temporaire. Vérifier la persistance des tâches et du filtre après remontage, ainsi que le rejet des espaces, le changement de statut et la suppression.",
    ] : isBudgetLedger(description) ? ["Consulter src/EntryForm.tsx, src/App.tsx, src/usePersistentState.ts et src/test/studio-startup.test.tsx. Le test vérifie les totaux, le filtre et la suppression après remontage."] : reviewChecklist(description)),
    "Utilise les codes de sortie ci-dessus pour le build et les tests. Un label associé par htmlFor et id ou englobant suffit sans aria-label. Vérifie les scénarios non testés dans le code. Motive chaque demande de changement par un écart concret au besoin. Réponds en JSON compact, sans blocs de code ni retours ligne dans les chaînes.",
    "Reviewer : vérifier les preuves sur le projet actuel. Appeler studio_review_ticket avec le ticket courant et le verdict motivé avant de répondre. Un verdict en texte seul ne modifie pas le Kanban.",
  ].join("\n");
}

export async function versionedBrief(message: string, app?: string) {
  if (!app || !app.includes("Application en préparation") || !globalThis.crypto?.subtle) return message;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(app));
  const version = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  return [
    message,
    "Lecture initiale de src/App.tsx (fourni par le générateur) :",
    app,
    "Première opération write_code path=src/App.tsx expected_version=" + version,
    "Ce fichier existe. Écris tout le module en un appel, imports, types, export default function App et JSX complet. Pas de fragments. Cette version ne vaut que pour la première écriture. Si le fichier change, relis-le avant correction.",
  ].join("\n");
}
// Only infer a numeric contract for an unambiguous, explicitly integral interval.
export function integerRange(summary: string) {
  const ranges = [...summary.matchAll(/\b(?:de|entre|from|between)\s+(-?\d+)\s+(?:à|et|to|and)\s+(-?\d+)\b(?![.,]\d)/gi)];
  if (!/\b(?:saisir|saisie|entrer|input|enter)\b/i.test(summary)) return;
  if (ranges.length !== 1 || !/\b(?:entiers?|entières?|integers?|whole numbers?)\b/i.test(summary)) return;
  const min = Number(ranges[0][1]), max = Number(ranges[0][2]);
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min >= max) return;
  return { min, max };
}

// Exercise explicit add-and-list briefs without assuming a business domain.
function integerGroup(summary: string) {
  // Decimals in output formatting do not change the type of the input fields.
  const inputs = summary.match(/(?:formulaire|saisie)[^.]{1,180}/iu)?.[0] ?? "";
  return /\bet\b[^.,]{1,48}\b(?:entiers|entières)\b/iu.test(inputs)
    && !/(?:décima|fraction|prix|montant|pourcentage|euros?)/iu.test(inputs);
}

function requiresPresentNumbers(summary: string) {
  return (integerGroup(summary) && /obligatoires?/iu.test(summary)) || /(?:refus|rejet|interdi)[^.]{0,100}(?:absent|manquant)|(?:nombres?|valeurs?|champs?) (?:numériques? )?obligatoires?/iu.test(summary);
}

// A fixed interval between entries consumes capacity only from the second
// entry on. Infer the boundary only when the total and units are unambiguous.
function intervalChecks(summary: string) {
  const capacity = summary.match(/\b(?:de|sur|limité[e]? à) (\d+) (minutes?|secondes?|heures?)\b/iu);
  const gap = summary.match(/\b(\d+) (minutes?|secondes?|heures?) (?:de |d['’])(?:pause|transition|intervalle|battement|marge|délai) entre\b/iu);
  const form = summary.match(/formulaire (?:titre|nom|libellé) et durée en (minutes?|secondes?|heures?)[^.,]*? de 1 à (\d+)\b/iu);
  if (!capacity || !gap || !form || !/refuse[^.]*dépassement/iu.test(summary)
    || !/bouton ajouter/iu.test(summary) || !/supprimer/iu.test(summary)) return "";
  const unit = (s: string) => s.toLowerCase().replace(/s$/, "");
  const max = Number(capacity[1]), interval = Number(gap[1]);
  if (unit(form[1]) !== unit(capacity[2]) || unit(gap[2]) !== unit(capacity[2])
    || max !== Number(form[2]) || !Number.isSafeInteger(max) || interval < 1 || max < interval + 3) return "";
  return `
import { fireEvent as submitInterval } from "@testing-library/react";
test("capacité cumulée avec un intervalle entre deux entrées", () => {
  localStorage.clear();
  const view = render(<StrictMode><App /></StrictMode>);
  const add = (name:string, duration:number) => {
    const button = view.getByRole("button", {name:/^Ajouter$/i}) as HTMLButtonElement;
    const form = button.form ?? view.container;
    const inputs = Array.from(form.querySelectorAll<HTMLInputElement>("input"));
    submitInterval.change(inputs.find(f => f.type === "text")!, {target:{value:name}});
    submitInterval.change(inputs.find(f => f.type === "number")!, {target:{value:String(duration)}});
    submitInterval.click(button);
  };
  const entries = () => view.queryAllByRole("button", {name:/Supprimer/i}).length;
  ${/restant/iu.test(summary) ? `
  const checkRemaining = (used:number) => {
    const text = document.createTreeWalker(view.container, NodeFilter.SHOW_TEXT);
    const numbers:number[] = [];
    while (text.nextNode()) {
      if (text.currentNode.parentElement?.closest("button, [hidden], script, style")) continue;
      const values = text.currentNode.textContent?.match(/-?[0-9]+(?:[.,][0-9]+)?/g) ?? [];
      numbers.push(...values.map(v => Number(v.replace(",", "."))));
    }
    expect(numbers, "Durée restante après ajout. Compter uniquement les intervalles entre entrées").toContain(${max} - used);
  };` : "const checkRemaining = (_used:number) => {};"}
  try {
    add("Alpha", 2);
    expect(entries()).toBe(1);
    checkRemaining(2);
    add("Beta", ${max-interval-1});
    expect(entries(), "Refuser un dépassement : compter aussi le nouvel intervalle de ${interval} dans la durée après ajout").toBe(1);
    add("Gamma", ${max-interval-2});
    expect(entries(), "Accepter la capacité exacte de ${max} sans intervalle final").toBe(2);
    checkRemaining(${max});
    ${max >= 2*interval+4 ? `
    submitInterval.click(view.getAllByRole("button", {name:/Supprimer/i})[1]);
    add("Delta", 1);
    expect(entries()).toBe(2);
    checkRemaining(${interval+3});
    add("Epsilon", ${max-2*interval-2});
    expect(entries(), "Refuser un dépassement : trois entrées exigent DEUX intervalles de ${interval}").toBe(2);
    add("Zeta", ${max-2*interval-3});
    expect(entries(), "Accepter trois entrées à la capacité exacte de ${max}").toBe(3);` : ""}
  } finally { view.unmount(); localStorage.clear(); }
});
`;
}

function interactionChecks(summary: string) {
  const action = summary.match(/bouton\s+["«]?(Ajouter|Inscrire|Créer|Enregistrer)\b/iu)?.[1];
  if (!action || !/localStorage/i.test(summary) || !/\b(?:nom|titre|désignation|libellé|variété|étape|référence)(?!\p{L})/iu.test(summary)
    || !/list|chaque|par ligne|tableau/i.test(summary)) return "";
  return `
import { fireEvent as interact } from "@testing-library/react";

test("ajout visible et persistant après remontage", () => {
  localStorage.clear();
  const mount = () => render(<StrictMode><App /></StrictMode>);
  const view = mount();
  try {
    const button = Array.from(view.container.querySelectorAll("button"))
      .find(b => b.textContent?.trim().toLowerCase() === "${action.toLowerCase()}");
    expect(button).toBeDefined();
    const scope = button!.form ?? view.container;
    let n = 0;
    for (const field of scope.querySelectorAll<HTMLInputElement>("input")) {
      if (field.disabled || field.readOnly || field.type === "search") continue;
      if (field.type === "text") interact.change(field, {target:{value:"Exemple" + (++n)}});
      if (field.type === "number") {
        const label = Array.from(field.labels ?? [], l => l.textContent).join(" ") + " " + (field.getAttribute("aria-label") ?? "");
        const sample = /\\b(fin|end)\\b/i.test(label) ? 3 : 2;
        const value = Math.max(field.min ? +field.min : -Infinity, Math.min(field.max ? +field.max : Infinity, sample));
        interact.change(field, {target:{value:String(value)}});
      }
    }
    for (const select of scope.querySelectorAll("select")) {
      const option = Array.from(select.options).find(o => o.value && !o.disabled);
      if (option) interact.change(select,{target:{value:option.value}});
    }
    ${integerGroup(summary) ? `
    for (const field of scope.querySelectorAll<HTMLInputElement>('input[type=number]')) {
      const previous = field.value;
      interact.change(field, {target:{value:String(Number(previous) + 0.5)}});
      interact.click(button!);
      expect(view.container.textContent, "Une fraction ne doit pas être enregistrée dans un champ entier").not.toMatch(/Exemple[0-9]/i);
      interact.change(field, {target:{value:previous}});
    }` : ""}
    ${requiresPresentNumbers(summary) ? `
    const numberField = scope.querySelector<HTMLInputElement>('input[type=number]');
    if (numberField) {
      const previous = numberField.value;
      interact.change(numberField, {target:{value:""}});
      interact.click(button!);
      expect(view.container.textContent, "Un nombre obligatoire vide doit bloquer l’ajout avant conversion en zéro").not.toMatch(/Exemple[0-9]/i);
      interact.change(numberField, {target:{value:previous}});
    }` : ""}
    ${mixedBoundaryChecks(summary)}
    interact.click(button!);
    expect(view.container.textContent).toMatch(/Exemple[0-9]/i);
    checkDisplay(view.container);
    view.unmount();
    const next = mount();
    expect(next.container.textContent).toMatch(/Exemple[0-9]/i);
    checkDisplay(next.container);
    next.unmount();
  } finally { localStorage.clear(); }
});
`;
}

function requiresCheckbox(summary: string) {
  return /\b(?:une case|case à cocher|checkbox)\b/i.test(summary)
    && !/\b(?:sans|pas de|no) (?:case|checkbox)\b/i.test(summary);
}

function onlyLabel(summary: string) {
  return summary.match(/\b(?:une case(?: à cocher)?|checkbox)\s+["«]?([\p{L}\p{M} -]{1,48}?\s+(?:seulement|uniquement|only))\b/iu)?.[1];
}

function checkboxChecks(summary: string) {
  const label = onlyLabel(summary);
  const persist = /(?:persist|conserv|sauvegard|restore|remember)[^.]{0,80}(?:filtre|filter|checkbox|case à cocher)/iu.test(summary);
  const remount = persist ? `
  view.unmount();
  const restored = render(<StrictMode><App /></StrictMode>);
  const again = restored.getAllByRole("checkbox", { name: ${label ? JSON.stringify(label) : "/\\S/"} })[boxes.indexOf(box)] as HTMLInputElement;
  expect(again.checked).toBe(!before);
  act(() => again.click());
  expect(again.checked).toBe(before);
  restored.unmount();` : `
  act(() => box.click());
  expect(box.checked).toBe(before);
  view.unmount();`;
  return String.raw`
test("une case demandée est interactive et accessible", () => {
  const view = render(<StrictMode><App /></StrictMode>);
  const boxes = view.getAllByRole("checkbox", { name: ${label ? JSON.stringify(label) : "/\\S/"} });
  const box = boxes.find(b => b instanceof HTMLInputElement && !b.disabled) as HTMLInputElement;
  expect(box).toBeDefined();
  const before = box.checked;
  act(() => box.click());
  expect(box.checked).toBe(!before);
${remount}
});
import { act } from "@testing-library/react";
`;
}

// Bind a lower bound to the integer field or an explicit rule for all
// numbers. In a mixed form, a neighbouring decimal can have another sign rule.
// A plural declaration can cover several integer inputs whose lower
// bounds differ. Only bind explicit, unambiguous names in the form.
function mixedIntegerBounds(summary: string) {
  if (!integerGroup(summary)) return [];
  const text = summary.normalize("NFC").toLowerCase();
  const form = text.match(/formulaire (?:nom|titre|libellé)[, ]+([^.]+?)\s*,?\s*bouton/u)?.[1];
  if (!form) return [];
  const inputs: string[][] = form.split(/,\s*| et /u).map(input => input.match(/\p{L}+/gu) ?? []);
  const bounds = new Map<number, { index: number; subject: string; min: number }>();
  for (const [rule] of text.matchAll(/\b(?:refus|rejet|interdi)\p{L}*[^.;!?]*/gu)) {
    for (const [,subject,condition] of rule.matchAll(/(\p{L}+)\s+(non[- ]positi(?:fs?|ves?)|négati(?:fs?|ves?))\b/gu)) {
      const match = inputs.flatMap((words,i) => words.includes(subject) ? [i] : []);
      if (match.length !== 1) continue;
      const index = match[0], min = condition.startsWith("non") ? 1 : 0;
      if (bounds.has(index) && bounds.get(index)?.min !== min) return [];
      bounds.set(index, {index, subject, min});
    }
  }
  const fields = [...bounds.values()];
  return new Set(fields.map(f => f.min)).size === 2 ? fields : [];
}

function mixedBoundaryChecks(summary: string) {
  const fields = mixedIntegerBounds(summary);
  if (!fields.length) return "";
  return `
    const measures = Array.from(scope.querySelectorAll<HTMLInputElement>('input[type=number]'));
    for (const {index,subject,min} of ${JSON.stringify(fields)}) {
      const field = measures[index];
      expect(field, subject).toBeDefined();
      const previous = field.value;
      interact.change(field, {target:{value:String(min-1)}});
      interact.click(button!);
      expect(view.container.textContent, subject + " hors limite").not.toMatch(/Exemple[0-9]/i);
      interact.change(field, {target:{value:previous}});
    }
    for (const {index,min} of ${JSON.stringify(fields)}) {
      if (min === 0) interact.change(measures[index], {target:{value:"0"}});
    }`;
}

function integerMinimum(summary: string): 0 | 1 | undefined {
  if (mixedIntegerBounds(summary).length) return;
  const text = summary.normalize("NFC").toLowerCase();
  const integer = /\b(?:entiers?|entières?|integers?)\b/u;
  if (!integer.test(text) || !/\b(?:formulaire|saisir|saisie|entrer|input|enter|form)\b/u.test(text)) return;

  const bounds = new Set<0 | 1>();
  if (/\b(?:entiers?|entières?)\s+(?:strictement\s+)?positi(?:fs?|ves?)\b|(?<!non[- ])\bpositive integers?\b/u.test(text)) bounds.add(1);
  if (/\b(?:entiers?|entières?)\s+non[- ]négati(?:fs?|ves?)\b|\bnon[- ]?negative integers?\b/u.test(text)) bounds.add(0);

  const declarations = text.split(/[.,;!?]|\b(?:et|and)\b/u).filter(field => integer.test(field));
  for (const [rule] of text.matchAll(/\b(?:refus|rejet|interdi|reject)\p{L}*[^.;!?]*/gu)) {
    for (const [, subject, constraint] of rule.matchAll(/(\p{L}+)\s+(non[- ]positi(?:fs?|ves?)|(?:nul(?:le)?s?\s+(?:ou|et)\s+)?négati(?:fs?|ves?))\b/gu)) {
      if (!/^(?:nombres?|valeurs?|entiers?|entières?)$/u.test(subject)
          && !declarations.some(field => field.match(/\p{L}+/gu)?.includes(subject))) continue;
      bounds.add(constraint.startsWith("non") || constraint.startsWith("nul") ? 1 : 0);
    }
    if (/\bnon[- ]positive (?:integers?|numbers?)\b/u.test(rule)) bounds.add(1);
    if (/\bnegative (?:integers?|numbers?)\b/u.test(rule)) bounds.add(0);
  }
  return bounds.size === 1 ? [...bounds][0] : undefined;
}

function numericChecks({min, max}: {min: number; max?: number}) {
  const zeroAllowed = min === 0 ? `
    fireEvent.change(field, {target: {value: "0"}});
    expect(field.value).toBe("0");
    expect(field.checkValidity()).toBe(true);` : "";
  const upper = max === undefined ? "" : `[max="${max}"]`;
  const invalid = [min - 1, min + 0.5];
  if (max !== undefined) invalid.push(max + 1);
  return `
import { fireEvent, within } from "@testing-library/react";

test("un champ entier refuse les entrées invalides sans créer de ligne", () => {
  localStorage.clear();
  const view = render(<StrictMode><App /></StrictMode>);
  const inputs = Array.from(view.container.querySelectorAll<HTMLInputElement>('input[type="number"][min="${min}"]${upper}')).filter(field => !field.step || Number(field.step) === 1);
  expect(inputs.length).toBeGreaterThan(0);
  for (const field of inputs) {
    expect(Number(field.step || "1")).toBe(1);
    const form = field.closest("form");
    expect(form).not.toBeNull();
    const submit = within(form!).getAllByRole("button").find(b => (b as HTMLButtonElement).type === "submit");
    expect(submit).toBeDefined();${zeroAllowed}
    for (const value of ${JSON.stringify(invalid.map(String))}) {
      const count = () => view.container.querySelectorAll("li, tbody tr").length;
      const before = count();
      fireEvent.change(field, {target: {value}});
      if (field.value === value) {
        expect(field.checkValidity()).toBe(false);
        fireEvent.click(submit!);
        expect(count()).toBe(before);
        expect(view.container.textContent).not.toContain("NaN");
      }
    }
  }
  view.unmount();
});
`;
}

export function reviewChecklist(description: string) {
  const clauses = description.split(/(?:[.!?;]\s+|\n+)/u).map(s => s.trim()).filter(Boolean);
  return [
    "Audit de conformité. Compare dans l’ordre chaque exigence au code observé.",
    ...clauses.map((clause, i) => (i + 1) + ". " + clause),
    "Dans review_notes, groupe les numéros conformes et résume les preuves dans App.tsx en quelques phrases courtes. Pour tout manque, identifie le numéro et le défaut. Pour les listes, simule une ligne avec des valeurs distinctes et énumère ses sorties visibles. Des opérandes affichés ne prouvent pas que leur résultat est affiché. Distingue données par ligne, groupes et agrégats.",
    ...(/(?:deux|2) décimales/iu.test(description)
      ? ["Vérifie les zéros finaux sur un résultat entier après suppression. Une conversion numérique après formatage peut les supprimer."] : []),
    ...(/(?:^|\s)(?:tri(?:er|é(?:e)?s?|s?)|sort(?:ed|ing)?)(?=\s|[.,;]|$)/iu.test(description)
      ? ["Vérifie le tri avec deux insertions inversées."] : []),
    "Avant tout verdict, simule un refus et deux ajouts avec des valeurs différentes puis une suppression. Contrôle les résultats par ligne, les bornes, le signe et la portée des cumuls. Les tests de montage ou d’ajout ne prouvent pas ces calculs. Identifie un contre-exemple chiffré si le résultat est faux.",
    "Seules les exigences numérotées ci-dessus sont obligatoires. Pour refuser, cite littéralement la phrase demandée, ce qui est observé et un contre-exemple reproductible. Écarte les préférences et exigences non demandées. N’exige pas de tests supplémentaires comme condition de validation. Distingue limite de couverture et défaut de réalisation.",
    "Vérifie le chemin de soumission réel avant de déclarer un défaut. Un input number dans un form validé nativement a un pas de 1 par défaut, relatif à min. Ne recommande pas de tronquer une saisie invalide. Cite la portée réelle de studio-startup.test.tsx. Ne confonds pas absence de couverture et défaut prouvé.",
  ];
}

function visibleZero(summary: string) {
  return /(?:zéro|\b0|zero)\s+(?:si vide|if empty|when empty)/iu.test(summary);
}

const emptyStateChecks = String.raw`
test("la valeur zéro demandée est affichée au démarrage", () => {
  localStorage.clear();
  const view = render(<StrictMode><App /></StrictMode>);
  const content = view.container.cloneNode(true) as HTMLElement;
  content.querySelectorAll("input,select,button,textarea,script,style").forEach(el => el.remove());
  expect(content.textContent).toMatch(/(?:^|[^0-9])0(?:[.,]0+)?(?![0-9.,])/);
  expect(content.textContent).not.toMatch(/NaN|Infinity/);
  view.unmount();
});
`;

function requiresLineProduct(summary: string) {
  return /quantité|quantity/iu.test(summary) && /prix unitaire|unit price/iu.test(summary)
    && /(?:lignes?|rows?|items?)[^.]{0,40}(?:sous[- ]total|subtotal)|(?:sous[- ]total|subtotal)[^.]{0,30}(?:ligne|row|item)/iu.test(summary);
}

const lineProductChecks = String.raw`
import { fireEvent as inputEvent } from "@testing-library/react";

test("le sous-total est visible dans sa propre ligne", () => {
  localStorage.clear();
  const view = render(<StrictMode><App /></StrictMode>);
  const fill = (el: HTMLElement, value: string) => inputEvent.change(el, {target: {value}});
  const qty = view.getByRole("spinbutton", {name: /quantité|quantity/i});
  const price = view.getByRole("spinbutton", {name: /prix unitaire|unit price/i});
  const form = qty.closest("form")!;
  expect(form).not.toBeNull();
  const name = form.querySelector<HTMLInputElement>('input[type="text"], input:not([type])');
  for (const [label, count, unit] of [["Alpha", 2, 4.25], ["Beta", 3, 5.25]] as const) {
    if (name) fill(name, label);
    fill(qty, String(count));
    fill(price, String(unit));
    inputEvent.click(form.querySelector<HTMLButtonElement>('button[type="submit"],button:not([type])')!);
    const rows = Array.from(view.container.querySelectorAll("li,tbody tr,[role=listitem]"));
    const expected = (count * unit).toFixed(2);
    expect(rows.some(row => {
      const text = (Array.from(row.children).map(c => c.textContent).join(" ") || row.textContent || "").replace(/,/g, ".");
      return (!name || text.includes(label)) && text.split(/[^0-9.]+/).some(x => x && Number(x) === Number(expected));
    }), "Sous-total absent dans la ligne " + label + " : " + expected).toBe(true);
  }
  view.unmount();
});
`;
