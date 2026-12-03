# Campagne de recrutement

Page privée `/interne/recrutement`, accessible depuis Organisation.
Les fiches `PROS-…` sont des **contacts de prospection**, pas des candidatures
ni un décompte d’établissements. Aucun lien ni changement NocoDB automatique.

Migration additive `0031_recruitment_campaign.sql`, appliquée uniquement par
le circuit `docs/internal-migrations.md`. Aucun contact personnel dans Git.

## Import validé par Charlotte

Le manifeste JSON privé contient les 36 contacts marqués « Oui — campagne 20/11 »
dans `Suivi-commun-prospection-WISE-UP-2026-11-20.xlsx`, avec sept comptes rendus
d’appels sans date connue. Les 145 lignes sans envoi renseigné restent hors import.
Les libellés multi-établissements et coordonnées incertaines sont conservés et signalés.
Le fichier Excel reste inchangé.

`bun scripts/import-recruitment.ts /chemin/prive/contacts.json` valide le manifeste
sans réseau ni écriture. Après publication vérifiée de la migration et validation
de la page, ajouter `--confirmer`, avec les variables D1 locales déjà utilisées
par `scripts/calendrier.ts`. Ne jamais afficher ces variables.
L’import précontrôle tous les identifiants, refuse tout existant, puis crée et
relit chaque contact. Après interruption, réconcilier les lignes déjà enregistrées :
ne pas relancer le même lot à l’aveugle.

## Recette

### Étapes et statut visuels (0032)

Après précision de Charlotte : cinq étapes indépendantes, visibles sur chaque ligne,
`first_email`, `first_call`, `recall_requested`, `second_email`, `first_follow_up`.
Chaque étape vaut `yes` / `no` ; la valeur vide reste visuellement vide et ne signifie pas « non ».
Les étapes positives sont affichées avec une coche verte « ✅ Oui ».
Pour `first_call`, oui confirme une tentative d’appel, pas nécessairement un échange :
le compte rendu conserve le résultat (personne jointe, sans réponse, résultat incertain).
Le rappel demandé est un simple oui/non, **sans date requise**. Les dates historiques
restent disponibles et facultatives dans la fiche.

Le nouveau `campaign_status` est indépendant du `status` historique et de toute
candidature NocoDB : `to_contact` (jaune), `in_progress` (orange), `abandoned` (rouge),
vide (pas de statut manuel). Chaque statut est représenté par une pastille ronde de 20 px
minimum avec son libellé à côté, sur les fiches et les compteurs : jaune, orange,
rouge. Sans choix manuel, l’affichage propose une catégorie selon le suivi connu,
avec la règle de classement du 03/12 décrite ci-dessous ; il ne réécrit pas le champ.
Le motif de l’abandon se précise
dans les notes existantes.
La migration est strictement additive, sans requalification des données existantes.
Après demande de Charlotte du 03/12 : aucun « À vérifier » dans le tableau ; les
cases sans information restent vides. Les prochaines actions sont des propositions
fondées sur les étapes connues, pas la preuve qu’une étape inconnue n’a pas eu lieu.
Les instructions précises de l’équipe priment sur les propositions ; le texte
générique d’import « Attendre / vérifier la réponse » ne bloque pas la progression.
Ni une absence de date ni un envoi ne permettent de déduire une étape ou un intérêt.

La page affiche les cinq étapes, puis la prochaine action et enfin le statut.
Compteurs cliquables et filtres par statut et étape ; tous les filtres d’action
excluent les abandons et les anciens « Non intéressé ». Ces derniers restent rouges
sans réécriture du statut historique. « Ne plus solliciter » prime à l’écran sur
une ancienne prochaine action, conservée dans la fiche. Aucun envoi automatique.
Depuis la demande de Charlotte du 03/12, tri par groupes :
1. Contacts prioritaires explicitement désignés par Charlotte : `PROS-0006`, puis
   `PROS-0004` (vert). Ce choix de présentation n’est ni un intérêt confirmé par la
   direction ni une décision de candidature ; les abandons priment toujours.
2. Échanges en cours (orange) : choix manuel ou étape avancée connue. Un premier
   appel tenté sans échange établi ne suffit plus ; sans statut manuel, le suivi
   historique « À rappeler » et sans étape ultérieure reste jaune.
   Les retours attendus passent avant les appels ou envois restant à poursuivre.
3. Contacts à joindre avec un premier email confirmé (jaune).
4. Autres contacts à contacter (jaune), sans supposer un envoi depuis une date importée.
5. Abandons et anciens « Non intéressé » (rouge).

Chaque fiche conserve son fond blanc et porte un trait gauche de 5 px dans la
couleur du groupe, également indiquée par un libellé et une pastille. Les filtres
et compteurs incluent le groupe vert. Aucun schéma ni donnée n’est réécrit :
les deux priorités sont une configuration de présentation explicite par identifiant.
Dans chaque groupe hors priorités, tri par échéance facultative, sinon dernier
échange/envoi, sans date en dernier.
Les anciens clients qui omettent les nouveaux champs les préservent à l’enregistrement.

`bun test tests/recruitment.test.ts`, `bun run test`, `bun run build`.
`bun scripts/preview-recruitment.mjs` teste la page compilée avec des contacts
fictifs. `RECRUITMENT_MANIFEST` peut pointer vers le manifeste privé pour la
relecture locale ; `RECRUITMENT_OUTPUT` place les captures hors du dépôt.
`--serve` ouvre uniquement sur `127.0.0.1:4355`, avec une identité locale signée
et une base en mémoire. Ni accès distant ni exception d’authentification dans
le site déployé. Les modifications de cet aperçu ne sont pas persistées.
