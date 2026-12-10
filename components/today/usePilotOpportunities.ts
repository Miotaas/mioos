"use client";
import {useEffect,useState} from "react";
import type {Opportunity} from "@/lib/divisions/holding-opportunities";
export type Snapshot={items:Opportunity[];decisions:number;blocked:number;market?:{status:"ok"|"unavailable"|"pending";lastSuccessAt:string|null;count:number;qualifying:boolean;reviewed:number;research:number}|null};
export function usePilotOpportunities(reload=0){
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[stale,setStale]=useState(false),[available,setAvailable]=useState<boolean|null>(null);
  useEffect(()=>{
    const abort=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function refresh(){
      try{
        const r=await fetch("/api/pilot/opportunities",{cache:"no-store",signal:abort.signal});
        if(abort.signal.aborted)return;
        if(r.status===404){setAvailable(false);return;}
        if(!r.ok)throw new Error();
        const data=await r.json();
        if(!Array.isArray(data.items))throw new Error();
        if(!abort.signal.aborted){setSnapshot(data);setStale(false);setAvailable(true);}
      }catch{if(!abort.signal.aborted)setStale(true);}
      if(!abort.signal.aborted)timer=setTimeout(()=>void refresh(),8000);
    }
    void refresh();
    return ()=>{abort.abort();clearTimeout(timer);};
  },[reload]);
  return {snapshot,stale,available};
}
