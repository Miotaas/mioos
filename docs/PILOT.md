# Private MioOS pilot (read-only)
 
This is the Studio app with an actual Next.js server, persistent SQLite data and one worker process. It is not a public launch. The pilot has separate data; do not point any process at an existing production DB. Real business activity is disabled server-side: the worker only reports health, the in-app scheduler is off, and authenticated write requests are refused (login/logout still work). No provider credentials are passed to either process. This mode does **not** validate live integrations or outreach.
 
## Verify before deploying
 
Use Node 20 or later and install into a dedicated checkout. Leave `.env*` credential files outside this checkout. From it:
 
```sh
npm ci
npx prisma generate
MIOOS_PILOT=true npm run build
npm run pilot:smoke
```
 
The smoke test uses a throwaway database. It checks login, a secure session cookie, private dashboard access, four divisions, real worker heartbeat, watch-queue retention and write refusal. It restarts both processes against the same DB and checks again. Separately, `npm run rehearsal:solutions` runs the fictional Solutions workflow. The live pilot is **not** populated with fake tasks. From **Start → Solutions-proefronde** the owner can explicitly run the fixed fictitious case once per pilot database. It records five internal steps and one review; subsequent clicks retrieve that result. No live queue task is executed.
 
CI also runs the test suite, build and restart rehearsal on Windows. The
hosted Windows run is an early check, not a substitute for testing the same
candidate commit on the actual pilot PC. Use a separate checkout and a scratch
database; do not overwrite the running local installation or merge before
that PC check. The smoke command creates its own fixtures and never sends
mail or calls a payment provider.

## Install on your private server
 
1. Check out the reviewed release commit into a dedicated folder such as `/opt/mioos-pilot`. Run the build steps above as the dedicated non-root service account or arrange files to be readable by it.
2. Store the following environment outside the Git checkout (for systemd, a root-managed `/etc/mioos-pilot.env` with mode 0600). Fill in real values; do not re-use account passwords or commit secrets. Generate separate random password and session secret values, e.g. with `openssl rand -hex 32`.
 
   ```ini
   MIOOS_USERNAME=your-private-username
   MIOOS_PASSWORD=replace-with-a-unique-secret-at-least-16-characters
   SESSION_SECRET=replace-with-a-separate-secret-at-least-32-characters
   MIOOS_PILOT_PORT=3100
   MIOOS_PILOT_DATA_DIR=/var/lib/mioos-pilot
   ```
 
3. Run `node scripts/pilot.mjs` as one long-running service. Example systemd unit (adjust paths for your host):
 
   ```ini
   [Unit]
   Description=Private MioOS pilot
   After=network.target
 
   [Service]
   User=mioos-pilot
   Group=mioos-pilot
   WorkingDirectory=/opt/mioos-pilot
   EnvironmentFile=/etc/mioos-pilot.env
   StateDirectory=mioos-pilot
   ExecStart=/usr/bin/node scripts/pilot.mjs
   Restart=on-failure
   KillMode=mixed
   TimeoutStopSec=15
   NoNewPrivileges=true
 
   [Install]
   WantedBy=multi-user.target
   ```
 
4. Add a private HTTPS entry at the existing reverse proxy (for example Caddy), ideally reachable only over your VPN or access proxy. Forward only to `127.0.0.1:3100`. Do not expose port 3100. The browser login requires HTTPS because the session cookie is Secure. Do not copy real integration keys into the pilot environment.
5. Check the URL with a signed-out browser: it must prompt for login, and an API request without a session must be denied. Sign in, open Start → Bedrijf → Wachtrij and confirm that the worker is online and the emergency stop stays on. Use service logs for startup errors. Never test with real contacts or billing.
 
## Rollback and upgrade
 
For the private Linux pilot, use Python 3.8+ (standard library only). Store
snapshots outside the checkout, in an owner-only directory on a local
filesystem. Run the commands as the pilot service account or a designated
backup operator with access to the data. Treat backups as sensitive.

```sh
python3 scripts/pilot-backup.py backup /var/lib/mioos-pilot /private-backups/pilot-2026-12-09.db
python3 scripts/pilot-backup.py stage-restore /private-backups/pilot-2026-12-09.db /var/lib/mioos-pilot-rehearsal
```

Backup uses SQLite's snapshot API, so committed WAL changes are included;
do not copy a running pilot's raw `pilot.db` alone. Both commands validate
integrity and the active emergency stop, and refuse to overwrite existing
data. Staging does not stop or start any service. It creates a separate
directory with the pilot marker and database, not the environment or secrets.
Start the matching reviewed build against that staged directory on a separate
loopback port, without live integrations, and verify login, the worker and
saved dossiers before considering a switch.

Keep the last reviewed build and a matching DB snapshot. Stop the service and
take a final snapshot before switching the service to another data directory;
keep the original directory for rollback. If an upgrade requires a schema
change, verify it in a copy first. The launcher will not auto-migrate a DB on
restart. Never remove a launch lock while its server or worker is still running.

### Klantcases: eerst discovery, dan ontwerp

Op Start kun je zonder AI-model een interne case aanmaken met een casecode,
gespreksbron, bevestigd probleem, een concreet voorbeeld, impact en een
succescriterium. Gebruik geanonimiseerde notities; geen klantnamen,
contactgegevens of inloggegevens. Blokkerende vragen houden de case in discovery.
Een medewerker bevestigt pas na terugkoppeling van de klant. De werkbank toont
de 50 recentste cases uit de private SQLite-database. Dit is een weergavelimiet,
geen invoerlimiet. Laad volgende pagina’s via **Toon oudere klantcases**.
Vanuit een vastgelegd gesprek kun je ook een oudere klantcase rechtstreeks openen. Open pilotbesluiten
worden ook buiten die lijst geteld. Start en Teams tonen zo nodig maximaal
50 extra oudere besluiten, met voorrang voor de dossiers die het langst wachten.
Een geopend besluit vraagt de exacte caseversie op; een intussen gewijzigd
besluit wordt niet getoond als goedkeuringsformulier. Open pilotblokkades
tellen eveneens mee buiten de recente cases. Onder Aandacht nodig zie je
de oudste blokkades eerst, los van de operationele wachtrij. Klik door naar
de exacte nog geblokkeerde caseversie of naar het dossier van een labdivisie.

De werkers mogen alleen uitwerken vanuit een opgeslagen, bevestigde versie.
Een wijziging aan de notities vereist herbevestiging in de interface en maakt
een eerder voorstel ongeldig; een voorstel in uitvoering kan geen nieuwere
versie overschrijven. Het resultaat blijft bij de juiste case. Het is een
intern voorstel met beoogde acceptatietests, geen uitvoering, bewijs dat iets
gebouwd is, of toestemming om klantcontact te starten.

Zonder lokaal AI-model blijft discovery werken. Voor voorstellen installeer je
lokaal Ollama, gebonden aan 127.0.0.1:11434, met cloudfuncties uit
(`OLLAMA_NO_CLOUD=1`) en uitgaand verkeer voor de modelservice geblokkeerd nadat
het model is geïnstalleerd. Zet `MIOOS_PILOT_LOCAL_MODEL` op de lokale modelnaam
in het private environment-bestand. Publiceer poort 11434 niet. Alleen
geanonimiseerde bevestigde casevelden gaan naar het lokale model; geen modeltools,
providercredentials of outreach. De vaste interne demo staat apart van de
klantcases en is geen productworkflow.

### Van voorstel naar Engineering

Een oprichter kan na beoordeling een kleine testopdracht klaarzetten. De
opdracht bevat de goedgekeurde afbakening, het bevestigde klantdoel, het
ontwerp, de afhankelijkheden en voorgestelde acceptatietests. Eén opdracht
per caseversie; dubbele goedkeuring start geen tweede opdracht. Gewijzigde
klantnotities maken het voorstel en de bouwopdracht ongeldig. De status
`Wacht op Engineering` staat bij de case: er start geen werker, er wordt geen
code uitgevoerd, geen zakelijke taak uitgezet en niets verstuurd of uitgerold.

Het klantdoel in het acceptatietestplan komt letterlijk uit de bevestigde
klantcase, niet uit de modeltekst. De modeltekst is alleen een eerste versie
van de meetmethode. Vóór de bouwopdracht legt een beoordelaar de gecontroleerde
meetmethode en het vereiste testbewijs vast. Zonder die beoordeling of met een
verouderd doel wordt de aanvraag geblokkeerd. Ook dit is nog geen testbewijs.

Engineering kan een versie- of commitreferentie naar Delivery overdragen.
Een genoteerd testresultaat hoort bij één testversie en bevat een waarneming,
een bewijsreferentie en een bevestiging dat de test is uitgevoerd. Mislukt
betekent terug naar Engineering; een nieuwe poging houdt het oude resultaat
zichtbaar binnen dezelfde klantcaseversie. Een melding dat de test slaagt
is geen geverifieerd testbewijs, klantakkoord of uitrol. De pilot voert geen
code uit en opent of downloadt geen referenties.

De bouwproef voor een doorlooptijddoel maakt een casegebonden hulpmiddel uit
de goedgekeurde, gestructureerde meetgrens. Het voert een echte berekening
uit op fictieve proefreeksen voor de grens, net eronder en ongeldige invoer,
en toont het resultaat en een direct bruikbaar invoerformulier. Dit is één
goedgekeurd type oplossing; geen uitvoering van vrije modelcode of van
arbitraire opdrachten, geen kalenderberekening, geen klantbewijs en geen
productiehandeling.

### Automatisch intern onderzoek

Met `MIOOS_PILOT_AUTORESEARCH=true` en een ingesteld, lokaal model gaat een
nieuw bevestigde caseversie direct in de lokale Solutions-wachtrij. De
afzonderlijke werker verwerkt één Solutions-case tegelijk, alleen uit de
pilotdatabase. Een latere revisie kan geen oud voorstel krijgen. Bij een
tijdelijke storing van het lokale model volgt automatisch één nieuwe poging
na een minuut, ook na een herstart. Een tweede storing of een inhoudelijk
ongeldig resultaat blokkeert de case. Een afgebroken uitvoering die langer
dan twee minuten op ‘loopt’ staat, wordt eveneens geblokkeerd.
Start toont wachtrij, onderzoek en blokkade. Deze opt-in zet geen live runner,
contacten, betalingsfuncties of andere divisies aan.

### Media, Commerce en Capital Lab

Zet alleen de gewenste lokale wachtrijen aan, bijvoorbeeld met
`MIOOS_PILOT_LAB_DIVISIONS=mio-media,mio-commerce,mio-capital` en een lokaal model.
Open de divisie onder Bedrijf; een fictief bronsignaal wordt opgeslagen in de
eigen wachtrij en start de proef automatisch. Media maakt een contentproef,
Commerce een vraagvalidatieproef en Capital Lab uitsluitend een simulatieplan
met risicocontrole. Dat zijn plannen, geen externe uitvoeringen. Elke divisie
werkt met alleen haar eigen input en opdracht; mislukt onderzoek blijft
geblokkeerd en de andere divisies kunnen verder. De ingeschakelde divisies
verwerken hun wachtrijen onafhankelijk, met maximaal één lopende werkpoging
per divisie. De lokale modelservice blijft een gedeelde bron en kan eigen
wachttijd hebben. Bij een nette herstart wordt een onderbroken werkpoging
teruggezet in de eigen wachtrij; een nieuwere caseversie blijft onaangetast.
Maximaal twintig records en
één wachtende of lopende opdracht per divisie in deze proefdatabase.

## Op je eigen pc vóór samenvoegen

Gebruik een aparte kopie van de conceptrelease, geen productiedatabase en
geen echte API-sleutels. Draai eerst de productiebuild en `npm run pilot:smoke`.
Start de proef lokaal met een eigen datamap en fictieve notities. Open
Bedrijf → Technische pilotstatus. Verwacht zonder model vier duidelijke
meldingen dat het model niet is ingesteld. Met het lokale model en de
divisies aan moet hun status een recent werkersignaal tonen.

Controleer één fictief signaal per divisie, inclusief een bevestigde
Solutions-case. Controleer wachtrij, resultaat en minstens één blokkade.
Het controlepaneel toont alleen lokale aggregaten en geen klantnotities.
Een werkersignaal is geen bewijs dat een extern kanaal, klantuitrol of
verdienmodel werkt. Herstart de pilot en controleer dat een oud werkersignaal
niet telt als bewijs voor de nieuwe start.

### Vrijgavebewijs per versie

Noteer de geteste commit-SHA (`git rev-parse HEAD`), het platform en de
resultaten. Vergelijk met de SHA van de beoogde conceptrelease. Een groen
resultaat voor een oudere commit is geen vrijgavebewijs voor een nieuwere.

1. Controleer CI voor die SHA. De Solutions-ketenproef
   (`npx vitest run test/divisions/solutions-release.test.ts`) gebruikt alleen
   fictieve data, SQLite en een modelstub. Eén tijdelijke storing wordt
   zelfstandig hersteld; één goedkeuring maakt één interne bouwopdracht;
   geregistreerd testbewijs is geen klantakkoord of omzet. Een nieuwe
   dossier-versie maakt het eerdere besluit onbruikbaar.
2. Test in een aparte kopie in Brave op de beoogde Windows-pc. Open Start,
   Teams en Bedrijf. Leg een fictief gesprek vast, bevestig het doel en
   volg de eigen wachtrijen. Controleer minstens één herstel en één
   blijvende blokkade, exact doorklikken naar de case, historie openen en
   herstart met hetzelfde testbestand. Houd echte accounts en gegevens buiten
   de proef. Hosted Windows en de modelstub tellen niet als deze Brave-test.
3. De VPS-proef volgt afzonderlijk: privétoegang en TLS verifiëren, de
   noodstop en afwezigheid van live koppelingen bevestigen, daarna een
   backup terugzetten in een aparte datamap met bijpassende build.
   Pas als dit lukt, is terugrollen een optie die we daadwerkelijk hebben
   getest. Geen klantacties of echte betalingen om de proef te laten slagen.

Niet geteste onderdelen zijn open, niet groen. Een geslaagde vrijgaveproef
is geen toestemming om samen te voegen, uit te rollen of zakelijk verkeer
aan te zetten.
