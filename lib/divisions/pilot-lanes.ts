import {setTimeout as delay} from "node:timers/promises";

export type PilotLane={
  id:string;
  tick:(signal:AbortSignal)=>Promise<unknown>;
};

// The local pilot is bounded to one lane per enabled division. A lane does
// not start its next tick until its own previous tick has settled.
export async function runPilotLanes(
  lanes:readonly PilotLane[],
  stop:AbortSignal,
  onError:(id:string)=>void,
  pauseMs=2500,
){
  await Promise.all(lanes.map(async lane=>{
    while(!stop.aborted){
      try{await lane.tick(stop);}
      catch{if(!stop.aborted)onError(lane.id);}
      if(!stop.aborted){
        await delay(pauseMs,undefined,{signal:stop}).catch(error=>{if(!stop.aborted)throw error;});
      }
    }
  }));
}
