import type { APIRoute } from 'astro'
import { brevoEnv, envoyerEmail } from '../../lib/brevo'
import { aucunTexteTropLong, champsDansLesLimites, choixAutorises, donneesTexte, emailValide, modeApercu, origineAutorisee, urlHttpValide } from '../../lib/forms'
import { jeton } from '../../lib/nocodb'
import { CandidatureError, enregistrerCandidature, submissionDatabase } from '../../lib/candidature-store'
import { CANDIDATURE_YEARS } from '../../lib/candidature-years'

import { dispatchCandidatureMail, prepareAcknowledgement, registryEnabled, type CandidatureMailEnv } from '../../lib/candidature-mail'

export const prerender = false

/**
 * Candidature etablissement.
 *
 * Les champs reprennent les 23 questions du Google Form
 * « WISE-UP — 1. Candidature etablissement », avec le choix explicite de
 * l'année scolaire demandé en décembre 2026. L'identite de l'etablissement
 * va dans `etablissements`, tout ce qui decrit la DEMANDE (enjeux, calendrier,
 * conditions, consentement) va dans `participations` : c'est la candidature
 * dans une cohorte, pas une propriete de l'ecole.
 */

const ROUTE = '/candidater/etablissement'

/** Questions obligatoires, dont l'année choisie sur le formulaire du site. */
const REQUIS = [
  'nom_etab', 'type_etab', 'adresse', 'ville', 'cp', 'region', 'academie',
  'referent_nom', 'referent_fonction', 'referent_email',
  'besoin_partage', 'nb_professionnels', 'faisabilite', 'accord_direction',
  'annee_scolaire', 'demarrage_souhaite',
] as const

const CHOIX = {
  annee_scolaire: CANDIDATURE_YEARS,
  type_etab: ['École primaire', 'Collège', 'Lycée général et technologique', 'Lycée professionnel', 'Autre'],
  region: ['Auvergne-Rhône-Alpes', 'Bourgogne-Franche-Comté', 'Bretagne', 'Centre-Val de Loire', 'Corse', 'Grand Est', 'Guadeloupe', 'Guyane', 'Hauts-de-France', 'Île-de-France', 'La Réunion', 'Martinique', 'Mayotte', 'Normandie', 'Nouvelle-Aquitaine', 'Occitanie', 'Pays de la Loire', "Provence-Alpes-Côte d'Azur"],
  referent_fonction: ["Chef d'établissement", 'Direction adjointe', 'CPE', 'Enseignant·e', 'Enseignant·e référent·e', 'Personnel éducatif / vie scolaire', 'Personnel médico-social', 'Autre'],
  enjeux: ['Attention / concentration des élèves', 'Gestion du stress ou de la surcharge', 'Usages numériques', 'Climat scolaire / qualité des relations', 'Besoin de renforcer les compétences psychosociales', "Besoin d'outils concrets pour les équipes", 'Autre'],
  besoin_partage: ['Oui, clairement', 'Oui, partiellement', 'Pas encore vraiment', 'Je ne sais pas'],
  nb_professionnels: ['Moins de 10', '10 à 20', '21 à 40', 'Plus de 40', 'À préciser ultérieurement'],
  faisabilite: ['Facilement envisageable', 'Envisageable sous certaines conditions', 'Encore incertaine', 'Trop tôt pour le dire'],
  point_vigilance: ['Calendrier / disponibilité', 'Mobilisation des équipes', 'Arbitrage de direction', 'Organisation interne', 'Besoin de mieux comprendre le programme', 'Autre'],
  accord_direction: ['Oui', 'Non', 'En discussion'],
  demarrage_souhaite: ['Dans les 1 à 2 prochains mois', 'Dans le trimestre à venir', 'Au prochain semestre', 'À la prochaine rentrée', 'À définir'],
} as const

const vider = (v: string | undefined) => {
  const s = (v ?? '').trim()
  return s === '' ? undefined : s
}

export const POST: APIRoute = async ({ request, redirect, locals }) => {
  if (!origineAutorisee(request)) return new Response('origine non autorisée', { status: 403 })

  const form = await request.formData()
  if (form.get('website')) return redirect(`${ROUTE}?ok=1`, 303)
  if (
    !aucunTexteTropLong(form) ||
    !champsDansLesLimites(form, { referent_email: 254, apporteur_email: 254, document_lien: 2000 }) ||
    !choixAutorises(form, CHOIX)
  ) {
    return redirect(`${ROUTE}?erreur=champs`, 303)
  }
  const d = donneesTexte(form)
  // Les cases a cocher arrivent en plusieurs exemplaires : fromEntries n'en
  // garde qu'un. NocoDB stocke un MultiSelect en liste separee par virgules.
  const enjeux = form.getAll('enjeux').map(String).filter(Boolean)

  const vide = REQUIS.filter((k) => !vider(d[k]))
  if (!enjeux.length) vide.push('enjeux' as never)
  if (vide.length) {
    return redirect(`${ROUTE}?erreur=champs&manquants=${vide.join(',')}`, 303)
  }
  const referentEmail = d.referent_email.trim().toLowerCase()
  const apporteurEmail = vider(d.apporteur_email)?.toLowerCase()
  if (!emailValide(referentEmail) || (apporteurEmail && !emailValide(apporteurEmail))) {
    return redirect(`${ROUTE}?erreur=email`, 303)
  }
  const documentLien = vider(d.document_lien)
  if (documentLien && !urlHttpValide(documentLien)) {
    return redirect(`${ROUTE}?erreur=champs`, 303)
  }
  if (d.consentement !== 'Oui, je confirme') {
    return redirect(`${ROUTE}?erreur=consentement`, 303)
  }

  if (modeApercu(request)) return redirect(`${ROUTE}?ok=1&preview=1`, 303)

  const token = jeton(locals)
  const db = submissionDatabase(locals)
  if (!token || !db) {
    // On refuse plutot que de perdre la candidature en silence — le mode de
    // defaillance qui a coute des mois au systeme precedent.
    console.error('[candidature-etab] Configuration d’enregistrement absente, candidature NON enregistree', d.nom_etab)
    return redirect(`${ROUTE}?erreur=indisponible`, 303)
  }

  const mailEnv = brevoEnv(locals) as CandidatureMailEnv
  const managedMail = registryEnabled(mailEnv) && mailEnv.CANDIDATURE_ACK_REGISTRY_ENABLED === 'true'
  let mailId: string | undefined
  try {
    const result = await enregistrerCandidature({
      db, token, kind: 'etablissement', schoolYear: d.annee_scolaire,
      ...(managedMail ? { beforeComplete: async (receipt: { submissionKey: string; participationId: number; schoolId: number; cohortId: number }) => {
        mailId = await prepareAcknowledgement({ db, env: mailEnv, ...receipt, school: d.nom_etab.trim(), email: referentEmail })
      } } : {}),
      identity: {
        nom: d.nom_etab.trim(),
        type_etab: d.type_etab,
        adresse: vider(d.adresse),
        cp: d.cp.trim(),
        ville: d.ville.trim(),
        region: vider(d.region),
        academie: vider(d.academie),
        referent_nom: d.referent_nom.trim(),
        referent_fonction: vider(d.referent_fonction),
        referent_email: referentEmail,
        referent_telephone: vider(d.referent_telephone),
      },
      application: {
        statut: 'Candidature reçue',
        date_candidature: new Date().toISOString().slice(0, 10),
        enjeux: enjeux.join(','),
        besoin_partage: d.besoin_partage,
        nb_professionnels: d.nb_professionnels,
        faisabilite: d.faisabilite,
        point_vigilance: vider(d.point_vigilance),
        accord_direction: d.accord_direction,
        document_lien: documentLien,
        demarrage_souhaite: d.demarrage_souhaite,
        contrainte_calendrier: vider(d.contrainte_calendrier),
        apporteur_nom: vider(d.apporteur_nom),
        apporteur_email: apporteurEmail,
        consentement: true,
      },
    })
    if (result.duplicate) return redirect(`${ROUTE}?ok=deja`, 303)

    let emailEnvoye = false
    try {
      if (managedMail) {
        // A stopped worker leaves the durable queue available to the internal
        // dispatch action. Never fall back to a second untracked send.
        if (mailId) emailEnvoye = (await dispatchCandidatureMail({ db, token, env: mailEnv, id: mailId })).state === 'accepted'
      } else emailEnvoye = await envoyerEmail(brevoEnv(locals), {
        to: referentEmail,
        subject: 'EUNEOS a bien reçu votre candidature WISE-UP',
        text: `Bonjour,\n\nLa candidature de ${d.nom_etab.trim()} au Programme WISE-UP a bien été enregistrée. Notre équipe va l’étudier et reviendra vers vous dans les prochaines semaines.\n\nEUNEOS`,
      })
    } catch (emailError) {
      console.error('[candidature-etab-email]', { managedMail, error: emailError instanceof Error ? emailError.name : 'UnknownError' })
    }
    return redirect(`${ROUTE}?ok=1${emailEnvoye ? '&email=1' : ''}`, 303)
  } catch (e) {
    console.error('[candidature-etablissement]', e instanceof Error ? e.message : 'Unknown error')
    return redirect(`${ROUTE}?erreur=${e instanceof CandidatureError ? e.code : 'technique'}`, 303)
  }
}
