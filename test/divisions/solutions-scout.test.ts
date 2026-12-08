import {describe,expect,it} from "vitest";
import {discussionBrief,firstCase,readScoutSignal,type Scout} from "../../lib/divisions/solutions-scout";
import {readyForReview} from "../../lib/divisions/solutions-discovery";

const raw={company:"Fictief Bedrijf",sourceUrl:"https://www.example.org/aanvragen?token=private#anchor",
  observation:"De website toont een openbaar aanvraagformulier."};
const now="2026-12-08T08:13:00Z";
const scout:Scout={id:"prospect-id",signal:readScoutSignal(raw)!,createdAt:now,handoff:null};
const notes={conversation:"Telefonische test op 8 december.",problem:"Aanvragen staan verdeeld over twee bakken.",
  example:"Bij twee aanvragen is de verkeerde versie verwerkt.",impact:"Dubbel werk voor planning."};
describe("Solutions first conversation",()=>{
  it("uses a canonical public domain and never stores source tokens",()=>{
    expect(readScoutSignal(raw)).toMatchObject({domain:"example.org",sourceUrl:"https://www.example.org/aanvragen"});
    for(const sourceUrl of ["http://example.org","https://fake@example.org","https://127.0.0.1/x","https://foo.internal/a","javascript:alert(1)","https://example.org:8443"]){
      expect(readScoutSignal({...raw,sourceUrl})).toBeNull();
    }
  });
  it("turns an observation into a relevant question, not a purported problem",()=>{
    const draft=discussionBrief(scout.signal);
    expect(draft.observation).toBe(raw.observation);
    expect(draft.assumption).toMatch(/bewijst niet/);
    expect(draft.questions[0]).toMatch(/zodra een aanvraag/);
    expect(firstCase(scout,notes,now)).toBeNull();
    expect(firstCase(scout,{...notes,example:"",conversationHappened:true},now)).toBeNull();
  });
  it("makes only a held draft from a conversation, without importing public assumptions",()=>{
    const draft=firstCase(scout,{...notes,conversationHappened:true,success:"Eén gevalideerde aanvraag per dossier"},now)!;
    expect(draft).toMatchObject({id:scout.id,confirmed:false,proposal:null,researchJob:null,notes:{source:notes.conversation,problem:notes.problem,evidence:notes.example}});
    expect(readyForReview(draft.notes)).toBe(false);
  });
});
