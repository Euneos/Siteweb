---
name: preparer-un-email
description: Rédiger un e-mail à partir des modèles officiels d'EUNEOS (accusé de réception, invitation, confirmation, refus, liste d'attente, lettre d'intérêt). À utiliser quand l'équipe veut écrire à un établissement, à un formateur ou à un candidat.
---

# Préparer un e-mail

EUNEOS a **16 modèles rédigés**, stockés dans la base. Ils ne s'inventent pas : on part
toujours du modèle existant.

```
bun scripts/base.mjs modeles          # la liste
bun scripts/base.mjs modele <code>    # le contenu complet d'un modèle
```

## Les modèles disponibles

**Formateurs** — `accuse_formateur` · `invitation_reunion` · `confirmation_formation` ·
`liste_attente` · `refus_formateur` · `equipe_cand_formateur`

**Établissements** — `accuse_etab` · `lettre_interet` · `fiche_contact` ·
`form_deploiement` · `liste_participants` · `bilan_etab` · `equipe_cand_etab`

**Évaluation** — `questionnaire_pre` · `questionnaire_post` · `questionnaire_j45`

## Méthode

1. Lire le modèle.
2. Ouvrir la fiche de la personne ou de l'établissement pour avoir les vraies valeurs :
   `bun scripts/base.mjs etablissement <id>`.
3. Remplacer les variables — `{{prenom}}`, `{{nom}}`, `{{etablissement}}`, `{{cohorte}}`,
   `{{date}}` — par les valeurs réelles. **Ne jamais laisser une variable non remplie** dans
   un texte destiné à partir : le système précédent a envoyé des e-mails contenant
   littéralement `[URL Web App]`.
4. Présenter le message final. Sur un profil où l'envoi est activé : si un brouillon est demandé,
   l'enregistrer avec `mail_imap_save_draft` ; si un envoi est demandé, faire valider le message puis
   utiliser l'outil d'envoi avec la confirmation d'OpenCode. Sur les autres profils, le remettre prêt à copier.

## Règles

- **Consigne Charlotte / Candice — 24 novembre 2026 :** dans chaque nouveau mail ou
  brouillon destiné aux formatrices et formateurs, inclure le lien de leur espace :
  https://euneos.fr/interne/ressources. Leur rappeler de s’y connecter pour retrouver
  les documents, liens et informations, de consulter la fiche « Comment trouver
  rapidement un doc ou une info », et d’enregistrer ce lien dans leurs favoris.
  Garder Candice (`wiseup@euneos.fr`) en copie. Ne pas modifier les messages déjà
  envoyés ni envoyer un rappel sans validation. Pour une personne dont l’accès
  n’est pas établi, ne pas promettre un accès actif : le vérifier séparément.

- **Brouillons et envois : activés sur le profil de Charlotte.** Sur ce profil, enregistrer les
  brouillons demandés ; envoyer uniquement après validation explicite du message et confirmation
  d'OpenCode. Sur un profil où l'envoi n'est pas activé, rien ne part d'ici : le message est remis à
  la personne, qui l'envoie depuis sa messagerie, et il faut le lui dire. Ne jamais déclarer un envoi
  réussi sans succès de l'outil.
- **Ne pas réécrire le fond d'un modèle** sans le demander. Ces textes ont été pesés : ils
  engagent l'association auprès d'établissements scolaires.
- Si un modèle doit changer durablement, il se modifie **dans NocoDB**, table
  `templates_emails` — pas dans le message du jour.
- Si aucun modèle ne convient, le dire, et proposer d'en créer un plutôt que d'improviser
  au coup par coup.
