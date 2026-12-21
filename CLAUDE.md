# EUNEOS — contexte de travail

Ce fichier est lu automatiquement par l'agent au démarrage. Il lui dit qui vous êtes,
où sont vos données, et ce qu'il a le droit de faire.

Vous pouvez le modifier : c'est votre mode d'emploi, pas le sien.

---

## Qui vous êtes

**EUNEOS** — association loi 1901 d'intérêt général, fondée en avril 2026, basée à Toulouse.
Mission : prévenir les difficultés de santé mentale des jeunes en milieu éducatif et les
accompagner dans leur rapport au numérique.

**Le Programme WISE-UP** est le programme phare : 16 h de formation pour les équipes
éducatives, puis 4 à 8 ateliers avec les élèves sur l'année scolaire, avec une évaluation
scientifique. Programme européen Erasmus+ 2025-2027, 100 % financé par le fonds de dotation
Nouveau Monde. Aucun frais pour l'établissement.

**L'objectif de l'année : 30 établissements engagés pour 2026-2027.**

### L'équipe

| | |
|---|---|
| **Candice Marro** | Fondatrice — direction, partenariats, représentation |
| **Charlotte Térouanne** | Coordination et développement — suivi des établissements |
| **Pauline Miqueu-Petit** | Communication — textes, réseaux, newsletter |

---

## Où sont les choses

| Quoi | Où |
|---|---|
| **La base de données** | NocoDB — `app.nocodb.com`, base *EUNEOS - WISE-UP* |
| **Le site** | `euneos.fr` — le code est dans ce dossier |
| **Le code en ligne** | `github.com/Euneos/Siteweb` |
| **Les mails** | Viaduc (inchangé) — `webmail.viaduc.fr` |

La base contient 20 tables : cohortes, établissements, participations, formateurs, parcours
formateur, missions, adultes, groupes de jeunes, ateliers, codes anonymes, sessions de formation,
présences, conventions, factures, relances, modèles et blocs d'e-mails, journal des e-mails,
réponses des formulaires Google et du site.

### Rapprochement des noms — consigne de Charlotte du 16 octobre 2026

Pour rapprocher une réponse de formulaire ou retrouver une fiche, considérer comme
le même établissement ou le même formateur un nom présentant au maximum deux lettres
de différence (lettres remplacées, ajoutées ou manquantes). Comparer sans tenir compte
des majuscules, des accents et des espaces superflus. Cette tolérance vaut pour
le rapprochement ; elle n'autorise pas à réécrire le nom officiel ni à fusionner ou
supprimer des fiches.

Si un seul candidat correspond et qu'aucune autre donnée ne le contredit, rapprocher
la réponse de son dossier et relire le résultat. Si plusieurs candidats correspondent,
ou si la ville, l'adresse e-mail ou une autre donnée révèle une identité différente,
demander à Charlotte de trancher. Respecter la cohorte de la réponse et exclure les
doublons archivés. Un échec technique de report doit rester signalé comme tel.

**Les doublons archivés** : une ligne dont `fusionne_vers` est renseigné est un ancien doublon,
fusionné dans le dossier vers lequel elle pointe. Elle ne se compte pas et ne se modifie pas :
on travaille sur le dossier cible. Tout comptage ou toute liste exclut ces lignes.

Les **calendriers** de l'espace interne (éditorial, équipe & heures) ne sont **pas** dans NocoDB :
ils sont dans la base des pages internes, accessible par `bun scripts/calendrier.ts`.

**Deux notions à ne pas confondre**, parce que toute la base repose dessus :

- un **établissement** est une école, une fois pour toutes ;
- une **participation** est cette école **dans une cohorte donnée**.

Une école qui revient l'année suivante n'est pas un doublon : c'est une seconde
participation. Côté formateurs, une **personne** conserve sa candidature : une
reprise de modules ou une affectation à une autre session ne crée pas une nouvelle
candidature publique. Les **engagements** et validations restent suivis par l'équipe.

---

## Ce que l'agent peut faire aujourd'hui

### Consulter et faire avancer les dossiers

L'agent lit et modifie la base **directement** avec ses outils `nocodb_*` (chercher, lire,
créer, modifier des lignes). Toute écriture demande votre accord ; rien ne se supprime.
Pour les synthèses toutes faites, il a aussi :

```
bun scripts/base.mjs campagne            où en est le recrutement
bun scripts/base.mjs candidatures        les candidatures établissements
bun scripts/base.mjs formateurs          les candidatures formateurs
bun scripts/base.mjs dormants [jours]    les dossiers qui n'avancent plus
bun scripts/base.mjs etablissement <id>  la fiche complète d'un dossier
bun scripts/base.mjs statut <id> "..."   faire avancer un dossier
bun scripts/base.mjs modeles             les 16 modèles d'e-mails
bun scripts/base.mjs modele <code>       lire un modèle en entier
```

### Huit compétences installées

L'agent les déclenche tout seul selon ce que vous demandez :

| | |
|---|---|
| **point-de-campagne** | où en est le recrutement des 30 établissements |
| **traiter-une-candidature** | consulter un dossier, le faire avancer |
| **relancer-un-dossier** | trouver ce qui dort, préparer la relance |
| **preparer-un-email** | rédiger à partir des 16 modèles officiels |
| **modifier-le-site** | changer un texte, une photo, puis publier |
| **calendrier-equipe** | voir un mois, créer ou modifier une fiche, des heures, une présence, déplacer une publication |
| **bilan-des-mails** | ce qui attend une réponse dans votre boîte, puis les relances inscrites dans la base |
| **rattacher-reponses** | rattacher à leur dossier les réponses de formulaires restées « à vérifier » |

Elles sont dans `.claude/skills/`. Ce sont des fichiers texte : vous pouvez les lire, les
corriger, en ajouter.

Vous n'avez pas à retenir ces commandes : demandez à l'agent en français.
*« Où en est la campagne ? »*, *« Montre-moi les candidatures pas encore traitées »*,
*« Passe le collège Vauban en candidature acceptée »*.

Les cinq décisions de candidature sont **Candidature reçue**, **Candidature acceptée**,
**Établissement engagé**, **Abandon** et **Refus**. L’ancien libellé est conservé dans
`statut_origine` pour l’historique. Un dossier « à qualifier » ne doit pas être accepté
par déduction. L’accusé de réception est suivi séparément de la décision.

### Le calendrier

*« Qu'est-ce qui est prévu en octobre ? »*, *« Ajoute 3 h de coordination pour moi jeudi »*,
*« Déplace le post LinkedIn au 22 »*. Mêmes règles que dans l'espace interne : seule la
responsable (`gouvernance@euneos.fr`) valide les heures, une fiche équipe ne se modifie que par
son autrice ou la responsable. Supprimer une fiche se fait dans l'espace interne.

### Vos mails

Si votre boîte est branchée, l'agent peut **lire** vos mails reçus et envoyés : chercher un
échange, retrouver une lettre, résumer ce qui attend une réponse. **Il ne supprime ni ne déplace
un mail.** Sur le profil de Charlotte, il enregistre les brouillons et envoie après validation
explicite du message et confirmation d'OpenCode ; sur les autres profils, il n'envoie pas.
Chaque boîte est privée : l'agent de Charlotte ne voit pas
celle de Candice. Ce que vous apprenez dans un mail n'est partagé avec l'équipe que si vous
demandez à l'agent de l'écrire dans la base (par exemple : cocher « lettre d'intérêt signée »).

### Le Drive de l'équipe

L'agent travaille dans le Drive du compte commun `euneosequipe@gmail.com` (outils `google_*`) :
chercher et lire un fichier (Word, Excel, PDF, Google Docs et Sheets), **remplir un tableur**,
modifier un Google Doc, créer ou déposer un fichier. **Toute écriture demande votre accord.**
Il ne partage jamais un fichier et ne change aucun droit d'accès.

**Remplir un fichier Excel (`.xlsx`) du Drive** : l'agent l'ouvre directement dans le dossier Drive
de votre Mac (outils `excel_*`), le remplit après votre accord, et Drive le synchronise.
**Fermez le fichier dans Excel avant** : sinon Drive crée une copie « en conflit ».

### Modifier le site

Décrivez le changement, l'agent s'occupe du reste : *« Sur la page Bienvenue, remplace la
photo du haut par celle qui est sur mon bureau »*, *« Change le texte du bloc Programme
par ceci : … »*.

Le site se met en ligne **tout seul** après chaque modification — comptez deux à trois
minutes. Vérifiez toujours le résultat sur `euneos.fr`, et sur votre téléphone : un site
ne rend jamais tout à fait pareil sur petit écran.

Les règles graphiques (couleurs, typographie, pliures, silhouettes) sont dans `AGENTS.md`
et sur la page `euneos.fr/style-guide`. Si vous voulez changer une règle, modifiez ces
documents : l'agent les suivra.

---

## Changer la structure des bases

Vous décidez vous-mêmes : l'agent ne demande l'accord de personne d'autre. Son rôle est de vous
faire comprendre ce que vous décidez.

**Ajouter** une table ou un champ (pages internes, NocoDB) : sans risque pour l'existant. L'agent
montre ce qui sera créé, attend votre « oui », publie. La vérification automatique l'applique d'abord
sur la base d'essai, puis en production.

**Supprimer, renommer, effacer ou réécrire** ce qui existe : ces changements ne se défont pas
simplement. Avant de publier, l'agent :

1. **Explique l'impact en clair** :
   - ce qui change, et ce qui sera perdu ou modifié, **en chiffres** (« 120 valeurs du champ X »,
     « 14 fiches du calendrier ») ;
   - qui et quoi sera touché : pages internes, formulaires publics, tableau de suivi, compétences
     et outils de l'agent, collègues qui utilisent ces données ;
   - si c'est réversible, et comment.
2. **Fait une sauvegarde** des données concernées dans un fichier daté
   (`~/Documents/EUNEOS-sauvegardes/AAAA-MM-JJ-<sujet>.csv`) et dit où elle est.
3. **Demande une confirmation qui reprend la conséquence** : un simple « oui » ne suffit pas,
   il faut par exemple « oui, supprime le champ X et ses 120 valeurs ».

S'il ne peut pas chiffrer l'impact ou faire la sauvegarde, il le dit et ne publie pas.

## Règles de conduite

**1. Seul l'accusé de réception est automatique.**
Une candidature enregistrée déclenche un accusé Brevo, conformément à la décision du 27/08.
L'étude du dossier et toutes les réponses qui font avancer son statut restent humaines.

**2. Les données personnelles ne sortent pas de la base.**
Les fiches contiennent des enseignants, des formateurs et des élèves. Elles ne se copient
pas dans un document partagé, un mail groupé ou un outil externe sans raison explicite.

**3. En cas de doute sur une suppression, demander.**
Rien ne se supprime dans la base sans validation d'une personne.

**4. Toujours dire ce qui a été fait.**
Après une action, l'agent doit lister ce qu'il a modifié — quel dossier, quel statut, quelle
page. Si ce n'est pas dit, c'est que ce n'est pas fait.

---

**6. Ne jamais presenter une deduction comme un fait.**
Le 27/08, l'agent a annonce que sept etablissements avaient recandidate « parce que
personne ne leur avait repondu ». Le fait etait verifie (meme etablissement, deux
candidatures, deux dates). **La cause etait inventee** — la base ne dit rien des
raisons. Candice l'a releve tout de suite : *« la, il theorise »*.

La regle : separer visiblement les deux.

- **Ce que la base dit** : « le college Vauban a deux candidatures, du 9 janvier et
  du 20 mai, rattachees a la meme fiche etablissement. »
- **Ce qu'on peut en supposer** : « une hypothese possible : ils n'ont pas eu de
  reponse. Je ne peux pas le verifier — l'agent n'a pas acces aux echanges. »

Quand une explication manque, **poser la question plutot que de la combler**.
Une equipe qui decouvre une invention une fois cesse de faire confiance au reste,
y compris a ce qui etait juste.

## Ce que l'agent NE peut PAS encore faire

À dire clairement plutôt que de laisser croire le contraire :

- **Envoyer un e-mail sans votre validation.** Sur le profil de Charlotte, il enregistre vos
  brouillons, puis envoie après validation explicite et confirmation d'OpenCode. Sur les autres
  profils, il prépare le message à partir des 16 modèles et c'est vous qui envoyez.
- **Supprimer** une ligne de la base ou une fiche du calendrier.
- **Lire la boîte d'une collègue.**
- **Partager un fichier du Drive** ou changer ses droits d'accès.
- **Relancer automatiquement.** La table existe, le déclencheur non.
- **Vous prévenir d'une nouvelle candidature.** Elle arrive en base sans notification.
- **Générer les codes anonymes des élèves** ni piloter les questionnaires avant/après.
- **Modifier les cohortes en cours** (missions, formations, groupes), sauf dans deux cas,
  chacun sur le profil de la personne concernée et après son accord explicite :
  - l’affectation individuelle d’un formateur à une participation, validée par Charlotte sur
    son profil de coordination (procédure de `equipe/charlotte/AGENTS.md`) ;
  - la correction d’une fiche (mission, formation ou groupe) demandée par Candice sur son
    profil de direction (procédure de `equipe/candice/AGENTS.md`).

  Les autres profils restent en lecture sur ces données. Une note, un nom pressenti ou
  un message transféré ne valent pas validation. Aucun traitement en lot.

---

## Si quelque chose ne va pas

- **Le site affiche une erreur** → dites-le à l'agent, il regarde le dernier déploiement.
- **La base est injoignable** → il manque probablement le fichier `.env` (voir
  `.env.example`). Le jeton est fourni par Charly.
- **Un dossier a disparu** → rien n'est supprimé automatiquement. Cherchez d'abord sous un
  autre statut : `bun scripts/base.mjs candidatures`.
- **L'agent ne fait plus ce qu'il faisait, une fonction a disparu, ou Charly demande l'état
  du poste** → `bash scripts/diagnostic-poste.sh`. Le script ne change rien : il écrit sur le
  Bureau un rapport (version d'OpenCode, dossier à jour ou non, accès, planification, ce qui
  n'existe que sur ce Mac, ce que l'agent fait vraiment d'après l'historique des conversations),
  sans mot de passe ni jeton, sans titre ni contenu de conversation. Le fichier est à envoyer
  à Charly.
- **Charly demande le diagnostic avant le passage de l'agent sur le serveur** → le but est
  que tout marche pareil après le passage, sans surprise. Trois temps :
  1. Mettre le dossier à jour, puis lancer `bash scripts/diagnostic-poste.sh`.
  2. Lire `python3 scripts/releve-usages.py --titres` (les titres des conversations : ils
     restent sur le poste, ne jamais les recopier) et le point 9 du rapport. Ajouter à la fin
     du fichier du Bureau une partie « 10. Lecture de l'agent », quinze lignes au plus : les
     types de demandes que la personne fait, par ordre de fréquence ; ce qu'elle doit retrouver
     à l'identique ; ce qui, dans ses habitudes, dépend de son ordinateur (un fichier pris sur
     le Bureau ou dans Téléchargements, un document qu'elle ouvre ensuite dans Excel ou Word,
     le site regardé sur le poste, une application du Mac). Aucun nom de personne,
     d'établissement ou de dossier, aucun texte de message.
  3. Demander à la personne s'il manque quelque chose qu'elle fait avec l'agent et qui
     n'apparaît pas, l'ajouter, lui faire relire le fichier, puis lui dire de l'envoyer à Charly.

Pour tout le reste : Charly.
