import type {StudioAcceptancePayload} from "./api";

export const serverAcceptance: StudioAcceptancePayload = {criteria:[
  {id:"server",kind:"file_exists",path:"server.mjs",text:"Serveur présent"},
  {id:"build",kind:"command_ok",argv:["npm","run","build"],text:"Compilation du module serveur"},
  {id:"startup",kind:"command_ok",argv:["npm","test"],text:"Syntaxe, démarrage HTTP et base SQLite sur disque"}
]};

export function serverObjective(summary: string) {
  return [
    summary,
    "Écris seulement server.mjs en Node.js ESM, moins de 8000 caractères. package.json et smoke.test.mjs existent déjà. Aucune dépendance externe.",
    "Importe { createServer } de node:http et { DatabaseSync } de node:sqlite. Crée const server = createServer(async (req,res)=>{ ... }); puis server.listen(Number(process.env.PORT || 3000),'127.0.0.1'). La méthode vient de req.method, le chemin de new URL(req.url,'http://localhost').pathname.",
    "SQLite synchrone new DatabaseSync(process.env.DB_PATH || './data.sqlite'). Crée les tables au démarrage avec db.exec. Utilise db.prepare(sql).all/get/run avec paramètres positionnels. Pas de callback ni de Promise SQLite.",
    "GET / sert une interface HTML française avec formulaire, libellés, Ajouter et Supprimer. Déclare une fonction client() autonome sans jamais la lancer côté Node. Insère dans le HTML la chaîne '<script>(' + client.toString() + ')()</script>'. Toutes les références à document ou window restent dans la fonction. Utilise des chaînes simples et la concaténation, évite les backticks échappés. Sers un <form> contenant des <input> natifs et un seul bouton submit. Lis les champs via .value, jamais contenteditable. Utilise textContent uniquement pour afficher du texte, fetch pour le JSON. Recharge la liste et les totaux après chaque mutation.",
    "Avant de répondre, simule deux insertions dans les deux ordres, la limite exacte, un dépassement et une suppression. Distingue les sous-ensembles du total pour ne jamais les compter deux fois. Pour des intervalles, vérifie les deux sens de chevauchement et les bornes adjacentes. Vérifie que chaque valeur demandée apparaît explicitement dans le DOM, au niveau de chaque ligne ou du récapitulatif selon la demande.",
    "GET /items retourne un tableau JSON avec id, name, qty (si quantité) et résultats par ligne calculés uniquement côté serveur. POST /items reçoit un objet JSON. Les quantités numériques doivent être des nombres JSON, y compris depuis le navigateur (input.valueAsNumber). Refuse côté serveur les nombres transmis comme chaînes avec HTTP 400, sans conversion implicite. DELETE /items/:id extrait pathname.split('/').pop(). Réponds 4xx sur JSON invalide (try/catch) ou saisie refusée.",
    "Valide côté serveur avant insertion. Nettoie les noms, vérifie les contraintes demandées, Number.isSafeInteger pour tout entier, lower(name) pour unicité insensible à la casse. Pour chaque agrégat SQLite utilise un alias explicite, par exemple SELECT COALESCE(SUM(qty),0) AS total puis .get().total pour les plafonds globaux.",
  ].join("\n");
}

export const serverFiles:Record<string,string>={
 "package.json": JSON.stringify({private:true,type:"module",scripts:{build:"node --check server.mjs",start:"node server.mjs",test:"node --check server.mjs && node smoke.test.mjs"}},null,2),
 "server.mjs":"// Point d’entrée HTTP à implémenter.\n",
 "smoke.test.mjs":`import {fileURLToPath} from 'node:url';
import {Script} from "node:vm";
import {spawn} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as wait} from "node:timers/promises";
import {once} from "node:events";
import {createServer} from "node:net";
import assert from "node:assert/strict";
const socket=createServer().listen(0,"127.0.0.1");
await once(socket,"listening");
const port=socket.address().port;
await new Promise(resolve=>socket.close(resolve));
const cwd=mkdtempSync(join(tmpdir(),"studio-server-"));
const db=join(cwd,"test.sqlite");
const child=spawn(process.execPath,[fileURLToPath(new URL("./server.mjs",import.meta.url))],{cwd,windowsHide:true,stdio:"inherit",env:{...process.env,PORT:String(port),DB_PATH:db}});
try{
 const base="http://127.0.0.1:"+port;
 let res;
 for(let i=0;i<50 && child.exitCode===null;i++){
   await wait(100);
   try{res=await fetch(base,{signal:AbortSignal.timeout(1000)});break}catch{}
 }
 assert(res?.ok,"GET / attendu sur PORT, reçu "+(res?.status ?? "aucune réponse")+". Vérifier req.method et server.listen sur le résultat de createServer.");
 const html=await res.text();
 assert(!html.trim().startsWith("<<") && !html.trim().endsWith(">>"),"Supprimer les délimiteurs parasites << et >> autour du document HTML");
 assert.match(html,/<(?:html|body|main|form|div)\\b/i);
 const markup=html.replace(/<script\\b[^>]*>[\\s\\S]*?<\\/script>/gi,"").replace(/<!--[\\s\\S]*?-->/g,"");
 assert.match(markup,/<form\\b[^>]*>(?:(?!<\\/form>)[\\s\\S])*?<input\\b/i,"GET / doit contenir un formulaire HTML avec champ input natif. Lire .value, éviter contenteditable.");
 const scripts=[...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script\\s*>/gi)];
 assert(scripts.length>0 && scripts.length===(html.match(/<script\\b/gi)||[]).length,"GET / doit contenir un script client complet avec sa balise fermante </script>.");
 if(scripts.length===1){
   const code=scripts[0][2].trim();
   if(/^(?:async\\s+)?function\\s+[A-Za-z_$][\\w$]*\\s*\\(/.test(code) && !/\\son\\w+\\s*=/i.test(markup)){
     // Parse, never evaluate. A lone declaration also parses as a function expression.
     let onlyDeclaration=false;
     try { new Script("("+code.replace(/;\\s*$/,"")+")"); onlyDeclaration=true; } catch {}
     assert(!onlyDeclaration,"Le script client déclare une fonction sans appel. Appeler explicitement la fonction après sa déclaration, pour activer le formulaire.");
   }
 }
 for(const [,attrs,code] of scripts){
   if(!/\\btype\\s*=/i.test(attrs)||/javascript/i.test(attrs))new Script(code,{filename:"interface.js"});
 }
 const list=await fetch(base+"/items",{signal:AbortSignal.timeout(3000)});
 const rows=await list.json();
 assert(list.ok && Array.isArray(rows),"GET /items doit répondre par un tableau JSON");
 const invalid=await fetch(base+"/items",{method:"POST",headers:{"Content-Type":"application/json"},body:"{",signal:AbortSignal.timeout(3000)});
 assert(invalid.status >= 400 && invalid.status < 500,"Une requête JSON mal formée doit renvoyer une erreur 4xx");
 assert.deepEqual(await (await fetch(base+"/items",{signal:AbortSignal.timeout(3000)})).json(),rows,"Une requête invalide ne doit pas modifier la liste");
 // A minimal payload is not valid for every domain. Exercise round-trip
 // consistency whenever accepted. A clean client refusal is also legitimate.
 const headers={"Content-Type":"application/json"};
 const send=(path,init={})=>fetch(base+path,{...init,signal:AbortSignal.timeout(3000)});
 const add=await send("/items",{method:"POST",headers,body:JSON.stringify({name:"StudioProbe",qty:2})});
 assert(add.ok || (add.status>=400 && add.status<500),"POST /items ne doit pas échouer en erreur serveur");
 if(rows.length===0 && add.status===409){
    assert.fail("Conflit HTTP 409 sur base vide. Vérifier la validation, la valeur liée à INSERT et les erreurs SQLite. DatabaseSync ne possède pas de méthode transaction(). Une saisie hors plage doit renvoyer 400 ou 422.");
 }
 if(add.ok){
    const after=await (await send("/items")).json();
    const item=after.find(row=>row.name==="StudioProbe");
    assert(after.length===rows.length+1 && item && item.id!=null,"Une création acceptée doit apparaître dans GET /items avec id et name");
    if(typeof item.qty==="number") assert.equal(item.qty,2,"La quantité stockée doit correspondre à la valeur envoyée, sans substitution par le résultat de validation");
    const del=await send("/items/"+encodeURIComponent(item.id),{method:"DELETE"});
    assert(del.ok,"DELETE /items/:id doit accepter un identifiant existant. Utiliser pathname.split('/').pop()");
    assert.deepEqual(await (await send("/items")).json(),rows,"La suppression doit retirer seulement la ligne créée");
    if(typeof item.qty==="number"){
      const typed=await send("/items",{method:"POST",headers,body:JSON.stringify({name:"StudioText",qty:"2"})});
      assert(typed.status>=400 && typed.status<500,"Exiger une quantité de type number côté serveur avant toute addition et utiliser input.valueAsNumber dans le navigateur.");
      assert.deepEqual(await (await send("/items")).json(),rows,"Une chaîne numérique ne doit pas créer de ligne");
    }
    // VALIDATION_PROBES
 }
 assert.equal(readFileSync(db).subarray(0,15).toString(),"SQLite format 3","Base SQLite attendue dans DB_PATH");
}finally{
 if(child.exitCode===null){const end=once(child,"exit");child.kill();await end}
 rmSync(cwd,{recursive:true,force:true});
}
`
};


// Only enable rejection checks when the brief explicitly requests them.
// No input from the brief is interpolated into executable JavaScript.
export function serverProjectFiles(brief: string): Record<string,string> {
  const cases: {name:string,qty:number}[] = [];
  if (/refus(?:e|er)? (?:des |les )?noms? vides?|rejet(?:te)? (?:des |les )?noms? vides?/i.test(brief)) {
    cases.push({name:"   ",qty:2});
  }
  if (/(?:refus(?:e|er)?|rejet(?:te)?)[^.!?\n]{0,60}\bfractions?\b/i.test(brief)) {
    cases.push({name:"StudioFraction",qty:2.5});
  }
  if (!cases.length) return serverFiles;
  const checks = `for(const payload of ${JSON.stringify(cases)}){
      const bad=await send("/items",{method:"POST",headers,body:JSON.stringify(payload)});
      assert(bad.status>=400 && bad.status<500,"Saisie interdite acceptée ou erreur serveur : "+JSON.stringify(payload)+". Vérifier trim et Number.isSafeInteger avant conversion.");
      assert.deepEqual(await (await send("/items")).json(),rows,"Une saisie refusée doit laisser la base inchangée");
    }`;
  const smoke = serverFiles["smoke.test.mjs"].replace("// VALIDATION_PROBES", checks);
  return {...serverFiles,"smoke.test.mjs":smoke};
}
