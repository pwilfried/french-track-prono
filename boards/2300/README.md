# Les résultats d'une soirée en un seul collage (maquette validée par Prince le 24 déc. 2026)

Référence visuelle de #2300. Canevas : https://claude.ai/artifact/4D1uaArimFNjKi6MDsLowA. **À reproduire avec les composants et jetons du back-office, pas à copier.** Données inventées. L'issue décide en cas d'écart.

- **Entrée** : bloc « ce soir » de l'onglet Soirées (À faire), bouton « Saisir toute la soirée ». La saisie épreuve par épreuve reste.
- **Document** : PDF (5 Mo) ou texte collé (`MAX_FILE_BYTES`, `MAX_PASTE_CHARS`, `MAX_PASTE_LINES`). Jamais gardé.
- **Rien n'est deviné** : titre d'épreuve incomplet, nom presque reconnu, marque impossible sont trois cartes « À régler ». L'app propose, l'admin choisit, « Changer » revient en arrière.
- **Un point à régler ne bloque que son épreuve** : « Envoyer les n podiums » envoie toutes celles qui sont prêtes.
- **Relecture** : chaque podium prêt est visible dans la liste, avec ses marques. Toucher une épreuve ouvre la feuille entière (toutes les places, DNS, DNF, DQ, effet sur les pronos), avec « Corriger », « Envoyer », « Précédente » et « Suivante ».
- **Nom inconnu hors podium** : signalé sur la ligne, sans bloquer l'envoi. Si un athlète aligné au Manager n'a pas de résultat, le dire aussi, comme sur la feuille actuelle.
- **Pronos encore ouverts** : l'épreuve n'est pas envoyée, car enregistrer un résultat verrouille l'épreuve (#1063). L'app demande de vérifier l'heure.
- **Envoi** : une épreuve après l'autre. Un échec n'annule pas les autres et propose de renvoyer la seule épreuve ratée.
- **PDF complété ou corrigé** : épreuves identiques ignorées, nouvelles à envoyer, podium modifié montré avant et après. Un résultat déjà envoyé n'est jamais remplacé sans « Corriger ».
- **PDF sans texte** : rien ne change, l'app propose un autre PDF ou le texte collé.
- Le bouton d'envoi reste collé en bas de l'écran.
- Sécurité : admin avec second facteur, tout est revérifié par le serveur à l'envoi, rien de l'aperçu n'est cru.

`Main.dc.html` contient tout le parcours ; les autres fichiers le montrent dans un état donné (`*Clair` en clair, `*320` à 320 px).
