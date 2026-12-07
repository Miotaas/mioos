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
 
Stop the service before backing up the pilot directory (including SQLite sidecar files if present); protect it like the login config. Keep the last reviewed build and a matching DB backup. If an upgrade requires a schema change, verify it in a copy before upgrading the pilot. The launcher will not auto-migrate a DB on restart. Never remove a launch lock while its server or worker is still running.

### Optionele Solutions-werkbank (alleen fictieve cases)

Start blijft standaard zonder AI-model draaien; de vaste proef werkt gewoon. Om zelf
een fictief klantverhaal in te voeren, installeer je op dezelfde host een lokaal model
via Ollama. Houd Ollama op loopback (127.0.0.1:11434), zet cloudfuncties uit
(`OLLAMA_NO_CLOUD=1`) en blokkeer uitgaand verkeer voor de modelservice nadat het
model is geïnstalleerd. Zet daarna `MIOOS_PILOT_LOCAL_MODEL` op de lokale modelnaam
in het private environment-bestand van de pilot. Publiceer poort 11434 niet.
De pilot geeft geen providercredentials door en gebruikt geen modeltools.

Vier rollen leveren één intern voorstel op; er wordt geen code gebouwd of uitgevoerd,
geen bedrijf benaderd en geen zakelijke wachtrij geactiveerd. Alleen het laatste
volledig verwerkte voorstel wordt opgeslagen in de privé pilotdatabase. De broninvoer
wordt niet apart bewaard, maar de resultaten kunnen fragmenten uit de invoer bevatten.
Gebruik uitsluitend verzonnen gegevens. Een mislukte run overschrijft niets.

### Werkend prototype: reserveringscheck

De proef op Start voert de controle echt uit. Plak twee kleine, geanonimiseerde
agenda-exports, bijvoorbeeld met alleen een reserveringscode en materieelcode.
Kies materieel en tijden voor één nieuwe aanvraag. Het prototype vergelijkt
tijdstippen met offset en toont alleen bevestigde reserveringen die overlappen.
Aansluitende tijden tellen niet mee. De uitvoer toont Nederlandse lokale tijd.

Het vaste CSV-formaat: `reservering,materieel,start,einde,status`; bijvoorbeeld
`B104,aanhanger-1,2027-01-15T09:00+01:00,2027-01-15T11:00+01:00,bevestigd`.
Status is `bevestigd` of `geannuleerd`, maximaal 100 rijen per agenda. Een lege
export moet de kopregel behouden. Ongeldige rijen leveren een fout op in plaats
van een onjuiste vrijmelding. Geen database-opslag of modelcall: de controle is
een momentopname van de geplakte exports. Er wordt niets geboekt of geblokkeerd.
Dit is één uitgewerkt prototype, geen automatisch gebouwde variant voor vrije cases.
