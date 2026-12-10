import type { Prisma, PrismaClient } from "@prisma/client";
import { bookingConflicts, type Booking } from "./booking-prototype";
import { createDivisionDesk } from "./organization";
import { RESERVATION_CASE_NAME, RESERVATION_CASE_SOLUTION } from "./solutions-case";

// Test-only market and conversations. The rehearsal has no mail, phone, social,
// model, payment or web provider dependency. Nothing here can send a message.
const market=[
  {name:RESERVATION_CASE_NAME,recurrence:4,fit:3,evidence:"Gebruikt meerdere planningslijsten voor één verhuurvoorraad."},
  {name:"Duin Interieur (fictief)",recurrence:1,fit:2,evidence:"Een eenmalige vraag over de presentatie van het aanbod."},
  {name:"Noord Print (fictief)",recurrence:2,fit:3,evidence:"Wekelijks één export die achteraf gecorrigeerd wordt."},
];
const sandboxConversation=[
  {question:"Hoe boeken jullie nu?",reply:"De balie en planning gebruiken twee losse agenda’s."},
  {question:"Wat gaat er mis? Noem een recent voorbeeld.",reply:"Dezelfde aanhanger is deze maand twee keer dubbel ingepland."},
  {question:"Wat zou voor jullie een geslaagde eerste proef zijn?",reply:"We willen vóór bevestiging zien dat dezelfde aanhanger al gereserveerd is. Bestaande agenda’s hoeven niet weg."},
];
const sample: Booking[]=[
  {id:"B1",resource:"aanhanger-1",start:9,end:11,status:"confirmed"},
  {id:"B2",resource:"aanhanger-1",start:10,end:12,status:"confirmed"},
  {id:"B3",resource:"aanhanger-1",start:12,end:13,status:"confirmed"},
  {id:"B4",resource:"aanhanger-2",start:10,end:11,status:"confirmed"},
];

export async function runSolutionsRehearsal(db: PrismaClient | Prisma.TransactionClient) {
  const desk=await createDivisionDesk(db,"mio-solutions");
  const [picked]=market.map(c=>({...c,score:c.recurrence*2+c.fit})).sort((a,b)=>b.score-a.score);
  const kickoff=await desk.write("head",{
    title:"Head of Solutions: kies één bedrijf voor discovery",
    content:`Proefmodus. Selectie: ${picked.name}. Onderbouwing: ${picked.evidence} Score ${picked.score}; herhaling weegt dubbel mee. Routeer naar Sales & Discovery.`,
    outputType:"briefing_note",
  });
  const discovery=await desk.handoffFrom("sales-discovery",kickoff.id,{
    title:"Sales & Discovery: benadering en gesprek",
    content:[`Concept, niet verstuurd: hoe voorkomen jullie dubbele boekingen als twee collega’s met dezelfde voorraad werken?`,
      ...sandboxConversation.map(({question,reply})=>`Vraag: ${question}\nFictief antwoord: ${reply}`),
      "Bevestigd knelpunt in de simulatie: overlap wordt pas na bevestiging zichtbaar.",
    ].join("\n\n"),
    outputType:"prospect",
  });
  const engineering=await desk.handoffFrom("engineering",discovery.id,{
    title:"Engineering: testbare controle op dubbele reserveringen",
    content:[RESERVATION_CASE_SOLUTION.title,...RESERVATION_CASE_SOLUTION.workflow,RESERVATION_CASE_SOLUTION.example,RESERVATION_CASE_SOLUTION.built,RESERVATION_CASE_SOLUTION.notBuilt].join("\n\n"),
    outputType:"mvp",
  });
  const pairs=bookingConflicts(sample);
  const checks={fixtures:sample.length,expectedConflicts:1,foundConflicts:pairs.length,passed:pairs.length===1&&pairs[0][0]==="B1"&&pairs[0][1]==="B2"};
  const delivery=await desk.handoffFrom("delivery",engineering.id,{
    title:"Delivery: voer het prototype op testrecords uit",
    content:`Vier fictieve boekingen. Verwacht één overlap; gevonden: ${JSON.stringify(pairs)}. Aansluitende tijden en verschillende aanhangers tellen niet mee. Resultaat: ${checks.passed?"geslaagd":"mislukt"}.`,
    outputType:"tool",
  });
  if(!checks.passed) throw new Error("Prototype fixture failed; no founder review was created.");
  const headReview=await desk.handoffFrom("head",delivery.id,{
    title:"Head of Solutions: prototype klaar voor beoordeling",
    content:`Onderbouwd probleem en geteste oplossing voor ${picked.name}. Founder beslist of dit een pilot waard is. Niets is verstuurd, verkocht of gedeployed.`,
    outputType:"briefing_note",review:true,
  });
  const approval=await desk.requestFounderReview(headReview.id);
  return {selected:picked.name,checks,approval:approval.status,founderReviewId:approval.id,headOutputId:headReview.id, solution:RESERVATION_CASE_SOLUTION, steps:[kickoff,discovery,engineering,delivery,headReview].map(({title,content})=>({title,content}))};
}
