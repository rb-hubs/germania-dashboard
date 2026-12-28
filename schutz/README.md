# Schutz der Seiten

`index.html` und alle `trainingsplan*.html` liegen nur verschlüsselt im Repo. Die Links bleiben gleich,
Trainer geben das Passwort einmal je Gerät ein. `turniere.html` und `trainer.html` sind offen.

Vor jedem Commit eines neuen oder geänderten Plans:

    node schutz/schutz.mjs alles

Einen vorhandenen Plan ändern oder als Vorlage nehmen (Ziel außerhalb des Repos):

    node schutz/schutz.mjs oeffnen trainingsplan.html /tmp/plan.html

Das Passwort steht im Mac-Schlüsselbund (`germania-trainer-passwort`) und als GitHub-Secret `GERMANIA_PASSWORT`,
nie im Repo. Wird ein Plan versehentlich offen gepusht, verschlüsselt ihn der Workflow `schutz.yml` nach;
die offene Fassung bleibt dann aber im Verlauf stehen.
