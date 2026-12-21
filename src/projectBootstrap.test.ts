import {it, expect} from "vitest";
import {localFrontendBrief} from "./projectBootstrap";

it("scopes direct delivery to local UI work and retains the original brief", () => {
  const summary = "Carnet hors ligne avec localStorage";
  const brief = localFrontendBrief(summary,"vite_react_ts","build",false)!;
  expect(brief.ticket.description).toBe(summary);
  expect(brief.message).toContain("StrictMode");
  expect(brief.message).toContain("styles");
  expect(localFrontendBrief(summary,"vite_react_ts","plan",false)).toBeUndefined();
  expect(localFrontendBrief(summary,"vite_react_ts","build",true)).toBeUndefined();
  expect(localFrontendBrief(summary,"custom","build",false)).toBeUndefined();
  expect(localFrontendBrief(summary+" et API","vite_react_ts","build",false)).toBeUndefined();
  expect(localFrontendBrief("","vite_react_ts","build",false)).toBeUndefined();
});
import {frontendIssues} from "./projectBootstrap";

it("flags mount-time overwrites, missing labels and empty styling", () => {
  const brief = "localStorage. Filtres Ouverts, Fermés.";
  const broken = "useState<Item[]>([]); useEffect(() => { const a = localStorage.getItem('data') }, []); useEffect(() => { localStorage.setItem('data', data) }, [data])";
  expect(frontendIssues(brief, broken, "/* empty */")).toHaveLength(3);
  const eventOnly = broken.replace("useEffect(() => { localStorage.setItem", "const save = () => { localStorage.setItem").replace("}, [data])", "}");
  expect(frontendIssues("localStorage", eventOnly, "main {display: grid}")).toEqual([]);
  const fixed = "useState(() => JSON.parse(localStorage.getItem('data') || '[]')); // Ouverts Fermés";
  expect(frontendIssues(brief, fixed, "main {display: grid}")).toEqual([]);
});
import {projectTests, startupTest} from "./projectBootstrap";

it("only adds checklist assertions for the matching requested behavior", () => {
  expect(projectTests("Notes locales")).toBe(startupTest);
  expect(projectTests("Tâches par Entrée, sans vides, coche, localStorage et filtres Toutes Actives Terminées")).toContain("toBeChecked");
});
import {readyForReview, reviewDescription} from "./projectBootstrap";

it("requires both command receipts for review", () => {
  const result = {schema_version: 1, termination_reason: "success", result:"succeeded", acceptance_verified: true,
    verification: ["production", "regression"].map(id => ({kind:"acceptance", id, status:"passed", exit_code:0}))};
  expect(readyForReview(result)).toBe(true);
  expect(reviewDescription("brief", "id", result)).toContain("npm run build — code de sortie 0");
  expect(reviewDescription("brief", "id", {...result, acceptance_verified:false})).toBe("brief");
  expect(readyForReview({...result, acceptance_verified:false})).toBe(false);
  expect(readyForReview({...result, verification:result.verification.slice(1)})).toBe(false);
});
import {persistentStateHook} from "./projectBootstrap";

it("scopes storage by project when an origin is reused", () => {
  const code = persistentStateHook("alpha");
  expect(code).toContain('"studio:alpha:" + key');
  expect(code).toContain("getItem(storageKey)");
  expect(code).toContain("setItem(storageKey,");
  expect(code).not.toEqual(persistentStateHook("beta"));
});

import {isChecklist} from "./projectBootstrap";
import {checklistView} from "./checklistView";

it("keeps list logic in the generated app and checks removal and unchecking", () => {
  const request = "Tâches par Entrée, sans vides, coche, localStorage et filtres Toutes Actives Terminées";
  const brief = localFrontendBrief(request, "vite_react_ts", "free", false)!;
  expect(isChecklist(request)).toBe(true);
  expect(brief.message).toContain("onRemove");
  expect(brief.message).toContain("crypto.randomUUID()");
  expect(brief.message).toContain("usePersistentState");
  expect(checklistView).not.toContain("localStorage");
  expect(checklistView).not.toContain(".filter(");
  expect(projectTests(request)).toContain("not.toBeNull");
  expect(projectTests(request)).toContain("checked: true");
  expect(projectTests(request)).toContain('queryByText("Lire un roman")');
  expect(frontendIssues(request, "import {ChecklistView} from './ChecklistView'; usePersistentState()", "main {}")).toEqual([]);
});

it("does not apply the checklist view to unrelated local projects", () => {
  const brief = localFrontendBrief("Journal personnel avec localStorage", "vite_react_ts", "free", false)!;
  expect(isChecklist(brief.ticket.description)).toBe(false);
  expect(brief.message).not.toContain("ChecklistView");
  expect(projectTests(brief.ticket.description)).toBe(startupTest);
});

it("checks filter restoration after every filter change and documents the reviewer action", () => {
  const request = "Tâches par Entrée, sans vides, coche, localStorage et filtres Toutes Actives Terminées";
  const brief = localFrontendBrief(request, "vite_react_ts", "free", false)!;
  expect(brief.message).toContain("usePersistentState<Filter>");
  expect(projectTests(request)).toMatch(/fireEvent\.click\(screen\.getByText\(name\)\);\s+view\.unmount\(\);\s+view = mount\(\);\s+expect.*aria-pressed/);
  const receipts = ["production", "regression"].map(id => ({kind:"acceptance", id, status:"passed", exit_code:0}));
  const outcome = {schema_version:1, termination_reason:"success", result:"succeeded", acceptance_verified:true, verification:receipts};
  const description = reviewDescription(request, "task", outcome);
  expect(description).toContain("src/usePersistentState.ts,");
  expect(description).toContain("studio_review_ticket");
  expect(reviewDescription(request, "task", {...outcome, verification:receipts.slice(1)})).toBe(request);
});

it("checks budget calculations, filtered deletion and storage only for matching briefs", () => {
  const request = "Crée une application de gestion de budget en français sans serveur. Formulaire Libellé, Montant en euros, Type (Revenu ou Dépense), Catégorie (Salaire, Courses, Loisirs), bouton Ajouter. Refuse les libellés vides et montants nuls ou négatifs. Liste des opérations avec bouton Supprimer pour chacune. Affiche Revenus, Dépenses et Solde globaux à deux décimales. Filtre la liste par catégorie (Toutes par défaut) sans modifier les totaux. Conserve les opérations et le filtre après rechargement via localStorage. Interface mobile.";
  const brief = localFrontendBrief(request,"vite_react_ts","build",false)!;
  expect(brief.message).toContain("LedgerView");
  expect(projectTests(request)).toContain("170.95");
  expect(projectTests(request.replace("Courses","Logement"))).not.toContain("170.95");
});

import {versionedBrief} from "./projectBootstrap";
it("attaches a fresh write version only for the initial scaffold", async () => {
  expect(await versionedBrief("build","my app")).toBe("build");
  const source = "Application en préparation";
  const first = await versionedBrief("build", source);
  expect(first).toMatch(/expected_version=[a-f0-9]{64}/);
  expect(first.split("expected_version=")[1]).not.toEqual((await versionedBrief("build",source+" ")).split("expected_version=")[1]);
});

import {integerRange} from "./projectBootstrap";
it("validates explicit integer intervals independently of the domain", () => {
  const request = "Saisir une quantité entière de 2 à 40 unités sans serveur";
  expect(integerRange(request)).toEqual({min:2,max:40});
  expect(projectTests(request)).toContain('min="2"');
  expect(localFrontendBrief(request,"vite_react_ts","build",false)?.message).toContain("Number.isSafeInteger");
  expect(integerRange("Enter integers between -5 and 15")).toEqual({min:-5,max:15});
  expect(integerRange("Saisir des entiers de 1 à 3 et de 5 à 8")).toBeUndefined();
  expect(integerRange("Saisir de 1 à 8 kg")).toBeUndefined();
  expect(integerRange("Saisir des entiers de 1 à 8,5")).toBeUndefined();
});

it("does not mistake accented word fragments for a service", () => {
  const local = (summary: string) => localFrontendBrief(summary,"vite_react_ts","build",false);
  expect(local("Préserver les notes hors ligne")).toBeDefined();
  expect(local("Préserver les notes hors ligne".normalize("NFD"))).toBeDefined();
  expect(local("localStorage avec server externe")).toBeUndefined();
  expect(local("sans serveur mais avec API")).toBeUndefined();
  expect(local("sans backend externe")).toBeDefined();
  expect(local("localStorage avec synchronisation")).toBeUndefined();
});

it("retains grouping in history requests without imposing it on unrelated briefs", () => {
  const local = (summary: string) => localFrontendBrief(summary,"vite_react_ts","build",false)!;
  expect(local("Historique des commandes hors ligne").message).toContain("enregistrement par action");
  expect(local("Carnet localStorage").message).not.toContain("enregistrement par action");
});

it("checks positive integer entry without inventing an upper bound or constraining decimal fields", () => {
  const request = "Formulaire hors ligne avec durée entière positive et distance décimale";
  const test = projectTests(request);
  expect(test).toContain('[min="1"]');
  expect(test).toContain('["0","1.5"]');
  expect(test).not.toContain('max=');
  expect(localFrontendBrief(request,"vite_react_ts","build",false)?.message).toContain("Number.isSafeInteger");
  expect(projectTests("Formulaire de masse positive décimale")).toBe(startupTest);
});

it("retains ordering requirements across languages", () => {
  const local = (summary: string) => localFrontendBrief(summary,"vite_react_ts","build",false)!;
  expect(local("Bibliothèque triée par titre hors ligne").message).toContain("Tri demandé");
  expect(local("Offline reading list sorted by author").message).toContain("Tri demandé");
  expect(local("Carnet de sorties hors ligne").message).not.toContain("Tri demandé");
});

it("combines requested accessible controls and separate integer constraints", () => {
  const summary = "Formulaire hors ligne avec heures entières et une case Urgent. Refuse les nombres non positifs.";
  expect(projectTests(summary)).toContain("getAllByRole");
  expect(projectTests(summary)).toContain("1.5");
  expect(projectTests("Catalogue sans case à cocher")).toBe(startupTest);
});

import { reviewChecklist } from "./projectBootstrap";
it("preserves individual acceptance clauses and decimal numbers for review", () => {
  const notes = reviewChecklist("Champ de 2.5 unités. Lister les résultats.\nEffacer.");
  expect(notes.slice(1,4)).toEqual(["1. Champ de 2.5 unités", "2. Lister les résultats", "3. Effacer."]);
  expect(notes.join(" ")).toContain("chemin de soumission");
});

it("checks explicit zero states without inferring them from an empty list", () => {
  expect(projectTests("Tableau hors ligne, total zéro si vide")).toContain("NaN|Infinity");
  expect(projectTests("Liste vide au démarrage")).toBe(startupTest);
});

it("does not introduce an unsolicited ordering rule in review", () => {
  expect(reviewChecklist("Journal personnel").join(" ")).not.toContain("Vérifie le tri");
  expect(reviewChecklist("Liste triée par titre").join(" ")).toContain("Vérifie le tri");
});

it("isolates per-line calculations from independent aggregate requirements", () => {
  expect(projectTests("Items with quantity, unit price and subtotal")).toContain("Sous-total absent");
  expect(projectTests("Quantité, prix unitaire et sous-total global")).toBe(startupTest);
});

it("remounts the checked filter only when persistence is requested", () => {
  expect(projectTests("Une case Actif. Conserve le filtre.")).toContain("again.checked");
  expect(projectTests("Une case Actif")).not.toContain("again.checked");
});

it("checks rendered output and persisted additions in explicit named lists", () => {
  expect(startupTest).toContain("checkDisplay(view.container)");
  expect(projectTests("Nom, bouton Ajouter, liste via localStorage")).toContain("checkDisplay(next.container)");
  expect(projectTests("Nom, bouton Ajouter, liste temporaire")).toBe(startupTest);
});

it("distinguishes missing numbers and explicit zero", () => {
  const request = "Nom, bouton Ajouter, liste via localStorage. Refuse les valeurs absentes.";
  expect(projectTests(request)).toContain("avant conversion en zéro");
  expect(localFrontendBrief(request,"vite_react_ts","build",false)?.message).toContain("Number('') vaut 0");
  expect(projectTests(request.replace("Refuse","Autorise"))).not.toContain("avant conversion en zéro");
});

it("reminds the generator to escape JSX comparisons", () => {
  expect(localFrontendBrief("Catalogue sans serveur", "vite_react_ts", "build", false)?.message).toContain("&lt;");
});

it("binds a restrictive checkbox to its requested accessible name", () => {
  const tests = projectTests("Une case Actifs seulement pour filtrer. Conserve le filtre.");
  expect(tests.match(/name: "Actifs seulement"/g)).toHaveLength(2);
});

it("uses distinct example endpoints for numeric intervals", () => {
  const tests = projectTests("Nom, début et fin. Liste, bouton Ajouter, localStorage.");
  expect(tests).toContain(String.raw`/\b(fin|end)\b/i.test(label) ? 3 : 2`);
});

it("checks fractional submissions for an integer group, excluding mixed decimals", () => {
  const request = "Formulaire Nom, A et B entiers. Liste, bouton Ajouter, localStorage.";
  expect(projectTests(request)).toContain("Une fraction");
  expect(projectTests(request.replace("Nom,", "Nom, prix décimal,"))).not.toContain("Une fraction");
});

it("keeps integer input checks when only the output uses decimals", () => {
  const tests = projectTests("Formulaire Nom, A et B entiers obligatoires, bouton Ajouter. Liste avec résultat à deux décimales en euros. localStorage.");
  expect(tests).toContain("Une fraction");
  expect(tests).toContain("Un nombre obligatoire vide");
});

it("derives the exact fit and one-unit overflow from a fixed gap in matching units", () => {
  const spec = "Période de 80 secondes. Formulaire Nom et Durée en secondes de 1 à 80, bouton Ajouter. Refuse les dépassements. 5 secondes de transition entre entrées. Supprimer.";
  expect(projectTests(spec)).toContain('add("Beta", 74)');
  expect(projectTests(spec)).toContain('add("Gamma", 73)');
  expect(projectTests(spec)).toContain('add("Epsilon", 68)');
  expect(projectTests(spec)).toContain('add("Zeta", 67)');
  expect(projectTests(spec)).not.toContain("Durée restante après");
  expect(projectTests(spec + " Affiche le temps restant.")).toContain("Durée restante après");
  expect(projectTests(spec.replace("80 secondes", "9 secondes").replace("1 à 80", "1 à 9"))).not.toContain('add("Zeta"');
  expect(projectTests(spec.replace("5 secondes","5 minutes"))).not.toContain("submitInterval");
  expect(projectTests(spec.replace("entre","après"))).not.toContain("submitInterval");
});

it("distinguishes a requested line count from the monetary value", () => {
  const prompt = (line: string) => localFrontendBrief("Application sans serveur. Formulaire Nom, A et B entiers, bouton Ajouter. Liste chaque groupe avec " + line + " et bouton Supprimer.", "vite_react_ts", "build", false)!.message;
  expect(prompt("effectif et montant")).toContain("somme des deux quantités");
  expect(prompt("nombre d’objets et montant")).toContain("somme des deux quantités");
  expect(prompt("montant")).not.toContain("somme des deux quantités");
});

it("keeps the precision of results independent of integer input constraints", () => {
  const prompt = (kind: string) => localFrontendBrief("Application sans serveur. Formulaire Nom, A et B " + kind + ", bouton Ajouter. Affiche la moyenne à deux décimales.", "vite_react_ts", "build", false)!.message;
  expect(prompt("entiers")).toContain("step='1'");
  expect(prompt("entiers")).not.toContain("step='any'");
  expect(prompt("décimaux")).toContain("step='any'");
});

it("preserves trailing zeroes only when fixed precision is requested", () => {
  const prompt = (suffix: string) => localFrontendBrief("Application sans serveur. Affiche le total " + suffix, "vite_react_ts", "build", false)!.message;
  expect(prompt("à deux décimales.")).toContain("toFixed(2)");
  expect(prompt("à 2 décimales.")).toContain("zéros finaux");
  expect(prompt("en unités.")).not.toContain("zéros finaux");
});

it("keeps global aggregates independent of sorting and distinguishes magnitude from sign", () => {
  const request = "Liste sans serveur. Trier par écart en valeur absolue. Filtrer sans modifier les totaux.";
  const message = localFrontendBrief(request, "vite_react_ts", "build", false)!.message;
  expect(message).toContain("collection complète avant filtre");
  expect(message).toContain("Math.abs");
  expect(message).not.toContain("calcule-le sur cette même liste");
});

it("keeps a zero-allowed count separate from a positive decimal measure", () => {
  const request = "Formulaire hors ligne Nom, Mesure décimale et Nombre de points entier obligatoires. Refuse les doublons sans tenir compte de la casse, mesure non positive et nombre négatif.";
  const message = localFrontendBrief(request, "vite_react_ts", "build", false)!.message;
  expect(message).toContain("min={0} step={1}");
  expect(message).toContain("zéro autorisé");
  expect(message).not.toContain("min={1}");
  expect(message).not.toContain("Sans X");
  const checks = projectTests(request);
  expect(checks).toContain('[min="0"]');
  expect(checks).toContain('["-1","0.5"]');
  expect(checks).toContain('expect(field.value).toBe("0")');
  expect(checks).not.toContain('[min="1"]');
});

it.each([
  ["les nombres non positifs", 1],
  ["les nombres nuls ou négatifs", 1],
  ["les nombres négatifs", 0],
  ["les valeurs non positives", 1],
  ["les valeurs négatives", 0],
  ["les quantités non positives et les longueurs négatives", 1],
  ["les longueurs non positives et les quantités négatives", 0],
] as const)("infers integer bounds for refusal of %s", (rule, min) => {
  const request = "Formulaire hors ligne, Longueurs décimales et Quantités entières. Refuse " + rule + ".";
  expect(projectTests(request)).toContain('[min="' + min + '"]');
  expect(localFrontendBrief(request,"vite_react_ts","build",false)!.message).toContain("min={" + min + "}");
});

it("does not invent a bound for an unrelated integer or an ambiguous group", () => {
  const form = "Formulaire hors ligne, longueur décimale et quantité entière. ";
  for (const request of [form + "Refuse une longueur non positive.", form + "Refuse les valeurs négatives et les nombres non positifs.", form]) {
    expect(projectTests(request)).not.toContain("[min=");
    expect(localFrontendBrief(request, "vite_react_ts", "build", false)!.message).not.toContain("min={");
  }
  expect(projectTests("Saisir des entiers non négatifs")).toContain('[min="0"]');
  expect(projectTests("Saisir des entiers strictement positifs")).toContain('[min="1"]');
});

it("binds different minima to the declared fields of one integer group", () => {
  const request = "Formulaire Nom, Hauteur, Largeur et Marge en nombres entiers obligatoires, bouton Ajouter. Refuse les marges négatives, hauteur non positive, largeur non positive et marge négative. Liste avec bouton Supprimer. Conserve via localStorage.";
  const message = localFrontendBrief(request,"vite_react_ts","build",false)!.message;
  expect(message).toContain("hauteur >= 1");
  expect(message).toContain("largeur >= 1");
  expect(message).toContain("marge >= 0");
  expect(message).not.toContain("min={0}");
  const checks=projectTests(request);
  expect(checks).toContain('"index":2,"subject":"marge","min":0');
  expect(checks).toContain('String(min-1)');
  expect(checks).toContain('interact.change(measures[index]');
});

it("keeps the phased board and the entire local brief for long projects", () => {
  const local = "Application hors ligne avec localStorage. ".padEnd(600, "x");
  const delivery = (s:string) => localFrontendBrief(s,"vite_react_ts","build",false);
  expect(delivery(local)?.phased).toBe(false);
  expect(delivery(local+"y")?.phased).toBe(true);
  expect(delivery(local+"y")?.ticket.description).toBe(local+"y");
  expect(delivery(local+" serveur")).toBeUndefined();
  expect(delivery(local+"é".repeat(1800))).toBeUndefined();
  expect(localFrontendBrief(local+"y","vite_react_ts","plan",false)).toBeUndefined();
});
