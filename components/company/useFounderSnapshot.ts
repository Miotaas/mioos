"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import type {FounderSnapshot} from "@/lib/founder-dashboard/types";

export function useFounderSnapshot() {
  const [snapshot,setSnapshot]=useState<FounderSnapshot|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);
  const request=useRef<AbortController|null>(null);

  const refresh=useCallback(async()=>{
    request.current?.abort();
    const controller=new AbortController();
    request.current=controller;
    setLoading(true);
    try{
      const response=await fetch("/api/company/command-center",{cache:"no-store",signal:controller.signal});
      if(!response.ok) throw new Error("Status niet beschikbaar");
      const data=await response.json() as FounderSnapshot;
      if(!controller.signal.aborted){setSnapshot(data);setError(false);}
    }catch{
      if(!controller.signal.aborted)setError(true);
    }finally{
      if(!controller.signal.aborted)setLoading(false);
    }
  },[]);

  useEffect(()=>{
    void refresh();
    const timer=window.setInterval(()=>{
      if(document.visibilityState==="visible")void refresh();
    },30_000);
    return()=>{window.clearInterval(timer);request.current?.abort();};
  },[refresh]);

  return {snapshot,loading,error,refresh};
}
