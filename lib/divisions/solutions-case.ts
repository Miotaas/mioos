export interface CaseSolution {
  problem: string;
  title: string;
  workflow: readonly string[];
  example: string;
  built: string;
  notBuilt: string;
  decision: string;
}

export const RESERVATION_CASE_NAME = "Rivieren Materieel (fictief)";

/** Fixed description of the reservation-check fixture, not generated or live customer data. */
export const RESERVATION_CASE_SOLUTION: CaseSolution = {
  problem: "De balie en planning boeken hetzelfde verhuurmaterieel in twee losse agenda’s. Daardoor wordt een dubbele boeking soms pas na bevestiging ontdekt.",
  title: "Reserveringscheck vóór bevestiging",
  workflow: [
    "De medewerker kiest een aanhanger en vult de gewenste begin- en eindtijd in.",
    "De voorgestelde check leest beide agenda’s en vergelijkt bestaande reserveringen voor diezelfde aanhanger.",
    "Bij overlap ziet de medewerker welke boeking in de weg zit en kiest een andere tijd of aanhanger. Zonder overlap kan de medewerker verder.",
  ],
  example: "Aanhanger 1 is geboekt van 09.00 tot 11.00. Een aanvraag van 10.00 tot 12.00 geeft een waarschuwing. Een aanvraag vanaf 11.00 niet.",
  built: "Een prototype vergelijkt fictieve reserveringen en geeft de conflicterende boekingen terug.",
  notBuilt: "De echte agenda’s zijn niet aangesloten. Het prototype blokkeert geen boekingen. Om twee gelijktijdige bevestigingen echt te voorkomen, is één gedeelde bevestigingsstap nodig.",
  decision: "Is de reserveringscheck nuttig genoeg om eerst met een agenda-export van de klant te testen? Er gaat bij deze beoordeling niets live.",
};
