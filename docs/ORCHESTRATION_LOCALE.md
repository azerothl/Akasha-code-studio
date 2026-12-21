# Orchestration locale des projets web

Le lanceur expose un mode opt-in pour un projet neuf. Le chat et la planification Kanban habituels conservent leur chemin d’exécution. Le démon Akasha crée le projet, puis le lanceur orchestre directement le modèle local. Ce mode ne consomme pas la configuration du routeur du démon.

## Démarrer

Utiliser Node 22, un démon local Akasha, Ollama sur le port 11434 et Docker en mode conteneurs Linux. Préparer l’image node:22-bookworm et le modèle gpt-oss:20b avant le premier essai. Définir STUDIO_LOCAL_MODEL pour choisir un autre modèle Ollama compatible et CODE_STUDIO_DAEMON_URL pour cibler un autre démon local. Le port du démon par défaut est 3876.

```powershell
node bin/akasha-code-studio.mjs --autonomous demande.txt suivi.json "Mon projet"
```

Le premier argument désigne un fichier texte UTF-8 contenant la demande. Le second est un chemin local réservé à ce projet. Conserver ce fichier en lieu sûr, hors du projet et de Git. Il contient la demande, les sources et les diagnostics. Ne jamais utiliser un fichier de suivi fourni par un tiers. Une nouvelle invocation avec les mêmes arguments reprend le travail. Un autre projet nécessite un chemin de suivi distinct.

## Fonctionnement

1. Le modèle établit le contrat HTTP, le schéma, les responsabilités et l’ordre des fichiers. Les environnements proposés sont Python 3.11 et Node 22, avec bibliothèques standard, SQLite et serveur HTTP sur le port 8080.
2. Chaque fichier forme une tâche. Les dépendances doivent apparaître avant leurs consommateurs dans le plan.
3. Le lanceur sauvegarde le plan et les versions acceptées par remplacement atomique du fichier de suivi.
4. Le contrôleur vérifie la syntaxe des modules et certains imports locaux. Après assemblage, une recette HTTP produite séparément s’exécute dans un conteneur temporaire sans réseau extérieur ni montage du projet. Elle rejoue le démarrage sans effacer la base. Pour les pages sans scripts, des contrôles supplémentaires examinent les formulaires et les liens.
5. Les corrections sont évaluées en mémoire. Les assertions précédentes doivent rester valides dans le même ordre. Un candidat refusé n’est pas écrit dans le projet.
6. Chaque tentative modifie un seul fichier, avec une sélection de texte unique ou une plage contrôlée. La boucle est bornée à six essais par invocation. Le lanceur conserve l’historique des versions intermédiaires.

La sortie published indique le chemin du projet. Lancer la commande donnée par plan.runtime et plan.entry depuis ce répertoire si le code a été revu. En cas d’échec, les sources restent dans le suivi et le projet Akasha peut être vide. Les fichiers existants différents sont préservés. Un projet validé reste à contrôler dans un navigateur. Les assertions générées peuvent manquer des exigences ou interpréter incorrectement un contrat.

## Vérifier le moteur

```powershell
npm run test:unit
node --test integration/autonomous.test.mjs
```
