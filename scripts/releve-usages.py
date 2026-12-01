#!/usr/bin/env python3
# Relevé des usages d'un poste EUNEOS : ce que l'agent fait vraiment, d'après l'historique
# des conversations d'OpenCode sur ce Mac.
#
# Sert avant un passage de l'agent sur le serveur : tout ce qui est relevé ici doit y
# fonctionner pareil. Le script lit, il ne change rien et n'envoie rien.
#
# Ce qu'il sort : des comptes et des noms techniques — outils appelés, connexions utilisées,
# dossiers et types de fichiers lus ou écrits, programmes lancés, types de pièces jointes.
# Ce qu'il ne sort jamais : le texte d'un message, le titre d'une conversation, le nom d'un
# fichier, le contenu d'un fichier, un mot de passe ou un jeton.
#
#   python3 scripts/releve-usages.py                  le relevé (appelé par diagnostic-poste.sh)
#   python3 scripts/releve-usages.py --titres         les titres des conversations, pour l'agent
#                                                     seulement : ils ne vont pas dans le rapport
#
# Python 3.9 (celui de macOS), bibliothèque standard seulement.
import collections
import datetime
import json
import os
import re
import subprocess
import sys
import urllib.parse

CLI = os.environ.get("EUNEOS_CLI") or "/Applications/OpenCode.app/Contents/Resources/opencode-cli"
MAISON = os.path.expanduser("~")
MAX_CONVERSATIONS = int(os.environ.get("EUNEOS_MAX_CONVERSATIONS", "400"))
MAX_MESSAGES = 3000  # par conversation

# Programmes qui n'existent que sur un Mac : sur un serveur, la demande échouerait.
PROPRES_AU_MAC = {
    "open", "pbcopy", "pbpaste", "osascript", "say", "qlmanage", "textutil", "sips", "mdfind", "mdls",
    "defaults", "launchctl", "brew", "afplay", "screencapture", "pmset", "diskutil", "xattr", "plutil",
    "security", "softwareupdate", "caffeinate",
}
# Outils de base d'OpenCode : tout le reste vient d'une connexion (NocoDB, mail, Google, Excel…).
OUTILS_DE_BASE = {
    "read", "write", "edit", "multiedit", "apply_patch", "patch", "glob", "grep", "list", "ls", "bash", "shell",
    "execute", "webfetch", "websearch", "task", "todowrite", "todoread", "question", "skill", "lsp", "codesearch",
    "batch", "plan", "automation",
}
MOTS_DU_SHELL = {
    "if", "then", "else", "elif", "fi", "for", "do", "done", "while", "until", "case", "esac", "function", "return",
    "local", "export", "set", "unset", "cd", "echo", "printf", "true", "false", "{", "}", "(", ")", "[", "[[", "!",
    # restes de code passé à un programme sur plusieurs lignes
    "print", "const", "let", "var", "import", "from", "await", "throw", "try", "catch", "exit",
}
# Un chemin de fichier commence par l'une de ces racines : tout le reste (un motif de recherche,
# une adresse) n'en est pas un et ne doit pas sortir dans le relevé.
RACINES = ("~/", "/Users/", "/tmp/", "/private/", "/var/", "/Applications/", "/Volumes/", "/opt/", "/usr/", "/etc/", "/home/", "/srv/", "/Library/")
DOCUMENTS = {".docx", ".doc", ".xlsx", ".xls", ".csv", ".pdf", ".pptx", ".odt", ".ods", ".png", ".jpg", ".jpeg", ".zip"}


def api(chemin, dossier):
    try:
        r = subprocess.run([CLI, "api", "GET", chemin], capture_output=True, text=True, timeout=60, cwd=dossier)
        return json.loads(r.stdout)
    except Exception:
        return None


def pages(chemin, dossier, maximum):
    """Toutes les pages d'une liste, dans la limite de `maximum` éléments."""
    elements, curseur, vus = [], None, set()
    while len(elements) < maximum:
        sep = "&" if "?" in chemin else "?"
        d = api(chemin + (sep + "cursor=" + urllib.parse.quote(curseur) if curseur else ""), dossier)
        if not isinstance(d, dict):
            break
        lot = d.get("data") or []
        nouveaux = [e for e in lot if isinstance(e, dict) and e.get("id") not in vus]
        if not nouveaux:
            break
        vus.update(e.get("id") for e in nouveaux)
        elements.extend(nouveaux)
        suivant = (d.get("cursor") or {}).get("next")
        if not suivant or suivant == curseur:
            break
        curseur = suivant
    return elements[:maximum]


def jour(ms):
    if isinstance(ms, (int, float)) and ms > 0:
        return datetime.datetime.fromtimestamp(ms / 1000 if ms > 1e11 else ms).strftime("%d/%m/%Y")
    return "-"


def court(chemin):
    return chemin.replace(MAISON, "~", 1) if chemin.startswith(MAISON) else chemin


class Lieux:
    """Range un chemin dans un lieu qui a un sens pour la bascule."""

    def __init__(self, dossier_euneos):
        self.euneos = os.path.realpath(dossier_euneos) if dossier_euneos else ""
        self.excel = ""
        try:
            self.excel = open(os.path.join(MAISON, ".euneos", "excel-dir"), encoding="utf-8").read().strip()
        except OSError:
            pass

    def lieu(self, chemin):
        c = os.path.expanduser(chemin)
        if not os.path.isabs(c):
            return "un chemin non situé"
        if self.euneos and (c == self.euneos or c.startswith(self.euneos + "/")):
            return "le dossier EUNEOS"
        if "/Library/CloudStorage/GoogleDrive" in c:
            return "le Google Drive de l'ordinateur"
        if self.excel and (c == self.excel or c.startswith(self.excel + "/")):
            return "le dossier des fichiers Excel"
        for nom, etiquette in (("Downloads", "Téléchargements"), ("Desktop", "le Bureau"), ("Documents", "Documents")):
            if c.startswith(os.path.join(MAISON, nom) + "/") or c == os.path.join(MAISON, nom):
                return etiquette
        if c.startswith(("/tmp/", "/private/tmp/", "/var/folders/", "/private/var/folders/")):
            return "un dossier temporaire"
        if c.startswith(os.path.join(MAISON, ".config")) or c.startswith(os.path.join(MAISON, ".euneos")) or c.startswith(os.path.join(MAISON, ".local")):
            return "les réglages du poste"
        if c.startswith(MAISON + "/"):
            return "ailleurs dans le dossier personnel"
        return "ailleurs sur l'ordinateur"

    def parent(self, chemin):
        """Le dossier parent, raccourci : jamais le nom du fichier."""
        c = court(os.path.dirname(os.path.expanduser(chemin)))
        c = re.sub(r"^~/Library/CloudStorage/GoogleDrive-[^/]+", "Drive", c)
        morceaux = c.split("/")
        return "/".join(morceaux[:5]) + ("/…" if len(morceaux) > 5 else "")


def extension(chemin):
    e = os.path.splitext(chemin)[1].lower()
    return e if 1 < len(e) <= 6 and re.match(r"^\.[a-z0-9]+$", e) else "(sans extension)"


def programmes(commande):
    """Les programmes lancés par une ligne de commande, sans leurs arguments."""
    trouves = []
    # Ce qui est entre guillemets ou dans un bloc « <<EOF » est du texte ou du code passé à un
    # programme, pas un programme : on le retire avant de découper.
    commande = re.sub(r"<<-?\s*['\"]?(\w+)['\"]?.*?\n\s*\1\b", " ", commande, flags=re.S)
    commande = re.sub(r"'[^']*'", "''", commande, flags=re.S)
    commande = re.sub(r'"(?:\\.|[^"\\])*"', '""', commande, flags=re.S)
    commande = re.sub(r"\$\([^)]*\)|`[^`]*`", " ", commande)
    for segment in re.split(r"&&|\|\||[;|\n]", commande):
        mots = segment.strip().split()
        while mots and (re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", mots[0]) or mots[0] in ("sudo", "env", "time", "nohup", "exec", "command")):
            mots = mots[1:]
        if not mots or mots[0] in MOTS_DU_SHELL:
            continue
        p = os.path.basename(mots[0].strip("\"'()"))
        if not re.match(r"^[A-Za-z0-9._+-]{1,30}$", p):
            continue
        if p in ("bun", "bunx", "npx", "npm", "node", "python3", "python", "uvx", "git", "gh", "wrangler") and len(mots) > 1:
            suite = mots[1].strip("\"'")
            if p == "bun" and suite == "run" and len(mots) > 2:
                suite = "run " + mots[2].strip("\"'")
            # « bun scripts/base.mjs » : le script du dossier compte, pas ses arguments.
            if re.match(r"^[A-Za-z0-9._/:@+-]{1,60}$", suite) and not os.path.isabs(suite):
                p = p + " " + suite
        trouves.append(p)
    return trouves


def chemins_dans(valeur, trouves):
    """Tous les chemins absolus présents dans l'entrée d'un outil."""
    if isinstance(valeur, str):
        if 2 < len(valeur) < 400 and valeur.startswith(RACINES) and not re.search(r"[\n|*?()\[\]{}$^\\<>]", valeur):
            trouves.append(valeur)
    elif isinstance(valeur, dict):
        for v in valeur.values():
            chemins_dans(v, trouves)
    elif isinstance(valeur, list):
        for v in valeur[:50]:
            chemins_dans(v, trouves)


def famille(nom):
    """Le nom de la connexion d'un outil : « nocodb_getRecords » → « nocodb »."""
    if nom in OUTILS_DE_BASE:
        return None
    return nom.split("_", 1)[0] if "_" in nom else nom


def trouver_dossier():
    for c in (os.getcwd(), os.path.join(MAISON, "Documents", "EUNEOS"), os.path.join(MAISON, "EUNEOS")):
        d = c
        while d and d != "/":
            if os.path.isfile(os.path.join(d, "equipe", "membres.json")):
                return d
            d = os.path.dirname(d)
    return ""


def ligne(texte=""):
    print("            " + texte if texte else "")


def tableau(compteur, maximum=12, gabarit="%5d  %s"):
    for cle, n in compteur.most_common(maximum):
        ligne(gabarit % (n, cle))
    if len(compteur) > maximum:
        ligne("       … et %d autre(s)" % (len(compteur) - maximum))


def principal():
    dossier = trouver_dossier()
    if not os.access(CLI, os.X_OK):
        ligne("Relevé impossible : OpenCode n'est pas dans Applications.")
        return
    conversations = pages("/api/session?limit=100", dossier or MAISON, MAX_CONVERSATIONS)
    if not conversations:
        ligne("Relevé impossible : OpenCode ne répond pas (est-il ouvert ?), ou il n'y a aucune conversation.")
        return

    if "--titres" in sys.argv:
        print("Titres des conversations de ce poste, du plus récent au plus ancien.")
        print("Pour l'agent seulement : à lire pour décrire les types de demandes, jamais à recopier dans le rapport.\n")
        for c in sorted(conversations, key=lambda c: -((c.get("time") or {}).get("updated") or (c.get("time") or {}).get("created") or 0)):
            print("%s  %s" % (jour((c.get("time") or {}).get("created")), c.get("title") or "(sans titre)"))
        return

    lieux = Lieux(dossier)
    par_dossier = collections.Counter()
    modeles, agents, outils, connexions, erreurs = (collections.Counter() for _ in range(5))
    outils_connexion = collections.defaultdict(collections.Counter)
    competences, commandes, propres_mac, sites_locaux = (collections.Counter() for _ in range(4))
    lus, ecrits = collections.defaultdict(collections.Counter), collections.defaultdict(collections.Counter)
    dossiers_hors = collections.defaultdict(collections.Counter)
    documents_ecrits = collections.Counter()
    pieces, origine_pieces, domaines = collections.Counter(), collections.Counter(), collections.Counter()
    permissions = collections.Counter()
    debut, fin, nb_messages, nb_demandes, sous_agents = None, None, 0, 0, 0

    for c in conversations:
        t = c.get("time") or {}
        cree = t.get("created") or 0
        debut = cree if debut is None or (cree and cree < debut) else debut
        fin = max(fin or 0, t.get("updated") or cree)
        rep = (c.get("location") or {}).get("directory") or "?"
        par_dossier[court(rep)] += 1
        if c.get("parentID"):
            sous_agents += 1
        for p in c.get("permissions") or []:
            if isinstance(p, dict):
                permissions["%s : %s" % (p.get("permission") or p.get("type") or "?", p.get("action") or p.get("reply") or "?")] += 1

        messages = pages("/api/session/%s/message?limit=200" % c["id"], dossier or MAISON, MAX_MESSAGES)
        nb_messages += len(messages)
        for m in messages:
            genre = m.get("type")
            if genre == "user":
                nb_demandes += 1
                for f in m.get("files") or []:
                    if not isinstance(f, dict):
                        continue
                    pieces[f.get("mime") or "?"] += 1
                    nom = f.get("name") or ""
                    origine_pieces[lieux.lieu(nom) if nom.startswith(("/", "~")) else "collée ou déposée dans la conversation"] += 1
            elif genre == "assistant":
                modele = m.get("model") or {}
                if modele.get("id"):
                    modeles["%s (%s)" % (modele.get("id"), modele.get("providerID") or "?")] += 1
                if m.get("agent"):
                    agents[m["agent"]] += 1
                for part in m.get("content") or []:
                    if not isinstance(part, dict) or part.get("type") != "tool":
                        continue
                    nom = str(part.get("name") or "?")
                    etat = part.get("state") or {}
                    entree = etat.get("input") if isinstance(etat.get("input"), dict) else {}
                    outils[nom] += 1
                    if etat.get("status") == "error":
                        erreurs[nom] += 1
                    fam = famille(nom)
                    if fam:
                        connexions[fam] += 1
                        outils_connexion[fam][nom] += 1
                    if nom == "skill":
                        competences[str(entree.get("id") or entree.get("name") or "?")] += 1
                    if nom in ("bash", "shell"):
                        commande = str(entree.get("command") or "")
                        for p in programmes(commande):
                            commandes[p] += 1
                            if p.split()[0] in PROPRES_AU_MAC:
                                propres_mac[p.split()[0]] += 1
                        if re.search(r"localhost|127\.0\.0\.1|bun run dev|astro dev|pages dev", commande):
                            sites_locaux["commande avec une adresse locale ou un site lancé sur le poste"] += 1
                    if nom == "webfetch" or nom.startswith("browser"):
                        url = str(entree.get("url") or "")
                        hote = urllib.parse.urlparse(url).hostname or ""
                        if hote:
                            domaines[hote] += 1
                            if hote in ("localhost", "127.0.0.1"):
                                sites_locaux["page ouverte sur une adresse locale"] += 1
                    # Fichiers : lus ou écrits, où, de quel type. Jamais leur nom.
                    trouves = []
                    if nom in ("apply_patch", "patch"):
                        trouves = re.findall(r"^\*\*\* (?:Update|Add|Delete) File: (.+)$", str(entree.get("patchText") or ""), re.M)
                    else:
                        chemins_dans(entree, trouves)
                        for cle in ("path", "filePath", "file_path", "filepath"):
                            v = entree.get(cle)
                            if isinstance(v, str) and v and v not in trouves and nom in ("read", "write", "edit", "multiedit"):
                                trouves.append(v)
                    ecriture = nom in ("write", "edit", "multiedit", "apply_patch", "patch") or bool(re.search(r"write|create|update|save|export|download|format|append", nom, re.I)) and fam is not None
                    # Un chemin relatif part du dossier de la conversation.
                    trouves = [t if t.startswith(("/", "~")) else os.path.normpath(os.path.join(rep, t)) for t in trouves if isinstance(t, str) and t and not re.search(r"[\n|*?$<>]", t)]
                    for chemin in set(trouves):
                        if nom in ("bash", "shell", "glob", "grep", "list", "ls") and not os.path.splitext(chemin)[1]:
                            continue  # un dossier de travail, pas un fichier
                        endroit = lieux.lieu(chemin)
                        (ecrits if ecriture else lus)[endroit][extension(chemin)] += 1
                        if endroit not in ("le dossier EUNEOS", "les réglages du poste", "un dossier temporaire", "un chemin non situé"):
                            dossiers_hors[endroit][lieux.parent(chemin)] += 1
                        if ecriture and extension(chemin) in DOCUMENTS:
                            documents_ecrits["%s dans %s" % (extension(chemin), endroit)] += 1

    # ------------------------------------------------------------------------------- sortie
    ligne("Conversations lues : %d, du %s au %s (%d demandes, %d messages)%s" % (
        len(conversations), jour(debut), jour(fin), nb_demandes, nb_messages,
        " — limite atteinte, les plus anciennes ne sont pas comptées" if len(conversations) >= MAX_CONVERSATIONS else ""))
    if sous_agents:
        ligne("dont %d conversation(s) ouverte(s) par l'agent lui-même (sous-tâches)." % sous_agents)
    ligne()
    ligne("Par dossier ouvert :")
    tableau(par_dossier, 8)
    ligne("Modèles : " + (", ".join("%s × %d" % kv for kv in modeles.most_common(4)) or "aucun"))
    ligne("Modes : " + (", ".join("%s × %d" % kv for kv in agents.most_common(5)) or "aucun"))

    ligne()
    ligne("Outils appelés (%d appels, %d en erreur) :" % (sum(outils.values()), sum(erreurs.values())))
    tableau(outils, 14)
    if connexions:
        ligne()
        ligne("Connexions utilisées, et leurs outils :")
        for fam, n in connexions.most_common(10):
            ligne("%5d  %s" % (n, fam))
            for nom, k in outils_connexion[fam].most_common(8):
                ligne("         %4d  %s" % (k, nom))
    else:
        ligne("Connexions (NocoDB, mail, Google, Excel…) : aucun appel dans l'historique.")
    if competences:
        ligne()
        ligne("Compétences appelées :")
        tableau(competences, 12)

    ligne()
    ligne("Fichiers lus, par lieu (types les plus fréquents) :")
    for endroit, types in sorted(lus.items(), key=lambda kv: -sum(kv[1].values())):
        ligne("%5d  %s — %s" % (sum(types.values()), endroit, ", ".join("%s × %d" % kv for kv in types.most_common(5))))
    if not lus:
        ligne("       aucun")
    ligne("Fichiers écrits ou modifiés, par lieu :")
    for endroit, types in sorted(ecrits.items(), key=lambda kv: -sum(kv[1].values())):
        ligne("%5d  %s — %s" % (sum(types.values()), endroit, ", ".join("%s × %d" % kv for kv in types.most_common(5))))
    if not ecrits:
        ligne("       aucun")
    if dossiers_hors:
        ligne("Dossiers touchés hors du dossier EUNEOS (le dossier seulement, pas le nom des fichiers) :")
        for endroit, reps in sorted(dossiers_hors.items(), key=lambda kv: -sum(kv[1].values())):
            for rep, n in reps.most_common(6):
                ligne("%5d  %s" % (n, rep))

    ligne()
    ligne("Programmes lancés par l'agent :")
    tableau(commandes, 18)
    if not commandes:
        ligne("       aucun")
    if pieces:
        ligne()
        ligne("Pièces jointes aux demandes : " + ", ".join("%s × %d" % kv for kv in pieces.most_common(6)))
        ligne("  venues de : " + ", ".join("%s × %d" % kv for kv in origine_pieces.most_common(5)))
    if domaines:
        ligne()
        ligne("Sites consultés par l'agent : " + ", ".join("%s × %d" % kv for kv in domaines.most_common(8)))
    if permissions:
        ligne()
        ligne("Autorisations gardées dans des conversations :")
        tableau(permissions, 8)

    # Ce qui ne marcherait pas pareil sur un serveur.
    alertes = []
    if propres_mac:
        alertes.append("Programmes propres au Mac lancés par l'agent : " + ", ".join("%s × %d" % kv for kv in propres_mac.most_common(8)))
    if sites_locaux:
        alertes.append("Site regardé sur le poste lui-même : " + ", ".join("%s × %d" % kv for kv in sites_locaux.items()))
    hors_lus = sum(sum(t.values()) for e, t in lus.items() if e not in ("le dossier EUNEOS", "les réglages du poste", "un dossier temporaire", "un chemin non situé"))
    hors_ecrits = sum(sum(t.values()) for e, t in ecrits.items() if e not in ("le dossier EUNEOS", "les réglages du poste", "un dossier temporaire", "un chemin non situé"))
    if hors_lus or hors_ecrits:
        alertes.append("Fichiers hors du dossier EUNEOS : %d lecture(s), %d écriture(s) (lieux ci-dessus)." % (hors_lus, hors_ecrits))
    if documents_ecrits:
        alertes.append("Documents produits sur l'ordinateur : " + ", ".join("%s × %d" % kv for kv in documents_ecrits.most_common(6)))
    locales = sum(n for o, n in origine_pieces.items() if o != "collée ou déposée dans la conversation")
    if locales:
        alertes.append("Pièces jointes prises sur l'ordinateur : %d." % locales)
    inconnues = [f for f in connexions if f not in ("nocodb", "mail", "imap", "google", "excel")]
    if inconnues:
        alertes.append("Connexions en plus des quatre de l'équipe : " + ", ".join(sorted(inconnues)))
    hors_euneos = [d for d in par_dossier if not (dossier and os.path.realpath(os.path.expanduser(d)) == os.path.realpath(dossier))]
    if hors_euneos:
        alertes.append("Conversations dans d'autres dossiers que EUNEOS : " + ", ".join("%s × %d" % (d, par_dossier[d]) for d in hors_euneos[:6]))
    ligne()
    if alertes:
        for a in alertes:
            print("  À VOIR    " + a)
    else:
        print("  OK        Rien dans l'historique qui dépende de ce Mac.")


if __name__ == "__main__":
    principal()
