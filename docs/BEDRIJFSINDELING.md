# MioOS als bedrijf

MioOS is het besturingssysteem van het bedrijf. Een demo is testbewijs, geen
divisie of product. Start is voor overzicht en besluiten; de divisie werkt in
haar eigen wachtrij. De oprichter stuurt op resultaat, niet op individuele AI-acties.

| Divisie | Hoofd en teams | Resultaat |
| --- | --- | --- |
| Solutions | Head of Solutions; Sales & Discovery; Solutions & Engineering; Delivery & Support | Klantprobleem bevestigd, passende oplossing opgeleverd en effect gemeten |
| Media | Head of Media; Research & Editorial; Content Production; Distribution & Analytics | Onderzochte ideeën, short/long-form productie en leren van bereik, kijktijd en opbrengst |
| Commerce | Head of Commerce; Market Research; Product Development; Sales & Customer Support | Gevalideerde vraag, product en marge per verkoop |
| Capital Lab | Head of Capital Lab; Research; Backtesting & Simulation; Risk Review | Onafhankelijke simulatie en risico-evaluatie; geen echte orders |

Elke divisie heeft een eigen eigenaar, werkvoorraad, budget en bevoegdheden.
De werkers wisselen niet zelfstandig van divisie en lenen geen toegangsrechten.
De directeur bepaalt per divisie Uit, Test of Live. Test betekent geen live
klantcontact, publicatie of uitgaven. Alleen Solutions heeft deze interne
klantcase-pilot; deze indeling betekent niet dat andere divisies al draaien.

## Eén klantcase door Solutions

1. **Sales & Discovery:** spreekt met de klant. Legt probleem, voorbeeld,
   impact en succescriterium vast. Open vragen blokkeren ontwerp.
2. **Head of Solutions:** bewaakt de case en brengt het bevestigde probleem
   naar Engineering. Engineering ontwerpt; Delivery beschrijft acceptatietests.
3. **Oprichter:** beslist over de afbakening en autoriseert een testsandbox.
   Wijzigingen aan de klantvraag vragen een nieuwe beoordeling.
4. **Engineering:** ontvangt de afgebakende opdracht en levert een testversie
   op. Opdracht in de wachtrij is niet hetzelfde als gestart of gebouwd.
5. **Delivery & Support:** draait onafhankelijke acceptatietests tegen het
   klantdoel. Klant acceptatie, livegang en daarna resultaatmeting volgen pas
   na de toepasselijke goedkeuring.

De huidige pilot kan 1–3 vastleggen en stap 4 klaarzetten. Een uitvoerder,
klantcontact, testbewijs, oplevering en livegang zijn nog niet aangesloten.

## Van pilot naar betaalde opdracht

Bij een bevestigd klantprobleem kan Solutions na het interne voorstel een
beoogde verkoopprijs en directe kosten ramen. MioOS rekent de brutobijdrage
en het margepercentage uit. De raming blijft bij de revisie van de klantcase
en telt nooit mee als omzet, klantakkoord, factuur of ontvangen betaling.

Eerst moet één klant aantoonbare waarde zien en akkoord gaan met scope en
prijs. Pas daarna sluiten we gecontroleerd offerte, facturatie en betaalstatus
aan. Betaling of terugkerende omzet wordt pas gemeld wanneer daarvoor bewijs is.

## Context voor zelfstandig werk

Elke divisie heeft een versiegebonden opdracht: doel, startsignaal,
zelfstandig werk, vereiste uitkomst, succesmeting en grenzen. Deze staan
onder Bedrijf → Divisieopdracht. De uitvoerrechten worden apart afgedwongen;
een tekstuele opdracht geeft een werker geen nieuwe toegang.

Een werkpakket bevat alleen context van zijn eigen divisie en taak. Voor
Solutions zijn dat het bevestigde probleem, de klantwaarneming, de impact
en het letterlijke succescriterium. De pilootwerkers krijgen daarnaast de
vaste Solutions-opdracht. Een verkenner levert twee oplossingsroutes en een afweging. Engineering
werkt de gekozen route uit voordat Delivery het testplan opstelt.
Twee identieke routes of een ontbrekende afweging leveren geen voorstel op.
De pilot verkent vanuit de aangeleverde gegevens; hij raadpleegt geen
externe bronnen. De drie andere divisieopdrachten zijn zichtbaar, maar hun
werkers zijn nog niet op deze contextlaag aangesloten.

## Kansendossier over de holding

De pilot toont een kansendossier vanuit een opgeslagen klantcaseversie of
een divisiesignaal, zonder een tweede kopie van het werk te beheren. Bron
en waarneming blijven gescheiden van voorgestelde aanpak en gemeld
testresultaat. Het huidige bewijs bepaalt wie aan zet is. Alleen een
bevestigde Solutions-case met een geldig voorstel zonder goedgekeurde
bouwopdracht telt als besluit voor de oprichter. Een concept uit een
andere divisie is niet vanzelf een opdracht om te publiceren, te kopen of
te handelen. Prijsraming is nooit ontvangen betaling of geboekte omzet.

### Eerste openbare bron voor Solutions

De privépilot kan met `MIOOS_PILOT_TED=true` bij start en vervolgens maximaal eens per zes uur de officiële [EU TED-zoek-API](https://docs.ted.europa.eu/api/latest/search.html) lezen. Standaard uit, inclusief de offline smoke-test. Dit is marktonderzoek voor Solutions, geen inschrijving of apart bemiddelingsproduct. De scan leest maximaal acht recente, open publicaties in twee softwarecategorieën; hij bewaart publicatienummer, titel, datum, maximaal 1.200 tekens uit de openbare opdrachtbeschrijving en de laatst vermelde inschrijfdatum. De scan haalt geen contactvelden of bijlagen op; links en e-mailadressen in die passage worden afgeschermd. De laatste geslaagde scan vervangt het vorige overzicht; een fout wist het niet. Na 36 uur zonder succes toont Start geen oude signalen meer.

Op Start zie je de bronstatus en het aantal openbare signalen. In **Overige dossiers** opent elk signaal de officiële publicatie. Een gevonden publicatie is geen gekwalificeerde prospect, opdracht of omzet. Deze worker voert brontekst niet uit, start geen outreach en dient geen bieding in.

Met daarnaast `MIOOS_PILOT_TED_QUALIFY=true` en `MIOOS_PILOT_LOCAL_MODEL=<naam>` beoordeelt een lokaal Ollama-model nieuwe of gewijzigde signalen. Zonder beschrijving blijft het signaal geparkeerd; verstreken inschrijfdata en brede ERP-trajecten met migratie, opleiding en onderhoud vallen af. Start toont voor elk beoordeeld signaal de reden, indien beschikbaar de passage uit de bron, en een concrete vervolgvraag. Een fout of ongeldige passage leidt tot parkeren, nooit tot aanbevelen. Het model krijgt alleen de afgebakende bronvelden, geen tools, via loopback. Start Ollama met `OLLAMA_NO_CLOUD=1` en een lokaal gedownload model. De beoordeling is een onderzoeksadvies, geen klantbevestiging, opdracht, offerte of omzet.

### Eerste gesprekken vanaf nul

Op Start staat **Solutions · eerste gesprekken** los van klantcases en openbare markttrends. De privépilot begint leeg. Leg een openbaar bedrijfsdomein en een feitelijke waarneming vast; de assistent maakt een interne gespreksbriefing. De app bezoekt geen ingevoerde links, slaat geen contactpersonen op, stuurt niets en belt niet. Er is één verkenning per domein.

Een gevoerd gesprek kan één keer worden overgezet. Vastlegging vereist wanneer en hoe het gesprek plaatsvond, het knelpunt in de woorden van het bedrijf, een concreet voorbeeld en de gevolgen. Zonder gesprek geen overdracht vanuit deze verkenning. De conceptcase telt niet als klant of opdracht en start geen voorstel, onderzoek of bouw. Bevestig het probleem en het succescriterium afzonderlijk in de werkbank.


### Automatische bedrijfsverkenning

Optioneel zoekt de privépilot met `MIOOS_PILOT_OSM=true` bij start en daarna hoogstens eenmaal per 24 uur in een vaste proefregio rond Hoorn. De zoekopdracht gebruikt geen gebruikerslocatie, contactpersonen, postadressen of contactgegevens. De [Overpass-bron](https://ovp.dresel.systems/en/) projecteert alleen kaart-ID, publieke naam, vermelde website en brede bedrijfscategorie. De pilot bewaart maximaal negen unieke domeinen, afgewisseld per categorie. Al opgeslagen domeinen worden bij een nieuwe zoekronde overgeslagen. Dit is een steekproef, geen ranglijst of compleet bedrijfsregister. Bron: [© OpenStreetMap-bijdragers, ODbL](https://www.openstreetmap.org/copyright).

Onder **Solutions · eerste gesprekken** is de lijst apart zichtbaar. Bij elk resultaat staat een neutrale gespreksvraag en een klikbare kaartbron. De vermelde website wordt niet automatisch bezocht of als geverifieerd gezien. Een klik slaat alleen een interne verkenning op, niet een lead, klant of case. Een bronfout bewaart de laatste resultaten, maximaal 72 uur. De bron staat standaard uit en de offline smoke-test leest geen netwerkbron.

Met daarnaast `MIOOS_PILOT_SITE_CHECK=true` kan MioOS per zoekronde maximaal drie vermelde homepages lezen. Standaard uit. Het gebruikt alleen HTTPS, publieke IPv4-adressen, geen proxy of redirects, en leest eerst `robots.txt`; bij blokkades, time-outs of onduidelijke antwoorden stopt de controle. Het opent geen andere pagina's, voert geen scripts uit en verstuurt geen formulieren. Alleen herkenbare proceslabels worden bewaard, bijvoorbeeld “Offerte aanvragen”, met homepage en controledatum. De eerste gespreksvraag gaat dan over dat proces. Ontbrekend bewijs blijft expliciet zichtbaar; geen enkele vondst wordt een klantprobleem of verkoopkans.
