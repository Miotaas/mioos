import type {DivisionSlug} from "./organization";

export type DivisionMandate={version:number;mission:string;trigger:string;independentWork:string;output:string;measures:string;boundary:string};
export const MANDATES:Record<DivisionSlug,DivisionMandate>={
  "mio-solutions":{
    version:1,
    mission:"Los een bevestigd klantprobleem meetbaar op en verdien aan aantoonbare waarde.",
    trigger:"Een bevestigde klantcase of een test die niet aan het klantdoel voldoet.",
    independentWork:"Onderzoek oorzaken en vergelijk minstens twee uitvoerbare routes, waaronder waar passend een eenvoudige proceswijziging. Kies de kleinste route die het klantdoel aanpakt.",
    output:"Vergeleken routes, onderbouwd voorstel, meetplan, bouwopdracht en testbewijs per case.",
    measures:"Gehaald klantdoel, tijd tot eerste waarde en gerealiseerde marge op betaalde opdrachten.",
    boundary:"Geen klantcontact, uitgave, echte klantdata, uitvoering of uitrol buiten de goedgekeurde opdracht en omgeving.",
  },
  "mio-media":{
    version:1,
    mission:"Maak en verbeter short- en long-form content waar een herkenbaar publiek op terugkomt.",
    trigger:"Een nieuwe redactionele ronde of beschikbare prestaties van eerdere content.",
    independentWork:"Onderzoek trends en publiek, vergelijk invalshoeken en werk een kleine proef uit. Gebruik kijkgedrag om de volgende keuze te onderbouwen.",
    output:"Onderbouwde contentbrief, concepten, plan voor distributie en een analyse van het resultaat.",
    measures:"Kijktijd, terugkerend publiek en gerealiseerde opbrengst per format.",
    boundary:"Publiceer of besteed niet zonder bevoegdheid. Noteer bron en rechten voordat je materiaal hergebruikt.",
  },
  "mio-commerce":{
    version:1,
    mission:"Vind een aantoonbare klantvraag en maak een aanbod met gezonde marge.",
    trigger:"Een nieuw vraagsignaal, een wijziging in kosten, of resultaten van een productproef.",
    independentWork:"Onderzoek vraag en alternatieven, reken directe kosten door en ontwerp eerst een omkeerbare validatietest.",
    output:"Vraagevidence, voorstel, kosten en prijs, en een kleine marktproef met stopcriterium.",
    measures:"Conversie, brutobijdrage na directe kosten en rendement per beproefd aanbod.",
    boundary:"Geen inkopen, bestellingen, betaalacties of externe klantbeloften zonder bevoegdheid.",
  },
  "mio-capital":{
    version:1,
    mission:"Onderzoek hypothesen en beoordeel risico zonder echt kapitaal in te zetten.",
    trigger:"Een te toetsen hypothese of uitkomsten van een nieuwe simulatie.",
    independentWork:"Vergelijk de hypothese met een simpele referentie en test buiten de periode waarop zij is ontwikkeld.",
    output:"Herhaalbare simulatie, aannames, gevoeligheid voor kosten en onafhankelijk risico-oordeel.",
    measures:"Resultaat na gesimuleerde kosten, robuustheid en maximale terugval in simulatie.",
    boundary:"Uitsluitend onderzoek en paper trading; nooit echte orders, betalingen of accountwijzigingen.",
  },
};

export function getMandate(slug:string):DivisionMandate|undefined{
  return Object.prototype.hasOwnProperty.call(MANDATES,slug)?MANDATES[slug as DivisionSlug]:undefined;
}
