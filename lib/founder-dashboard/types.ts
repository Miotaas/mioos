export type FounderQueueState = "queued"|"running"|"blocked"|"completed";
export type FounderCounts = Record<FounderQueueState,number>;
export interface FounderSnapshot {
  generatedAt:string;
  stopState:"running"|"paused"|"unverified";
  runtime:{state:"online"|"stale"|"offline";lastHeartbeat:string|null};
  divisions:Array<{slug:string;name:string;status:"active"|"paused"|"inactive"|"unconfigured";counts:FounderCounts}>;
  approvals:{
    total:number;
    items:Array<{id:string;title:string;priority:string;riskLevel:string;division:string|null;team:string|null;createdAt:string}>;
  };
  queue:{
    counts:FounderCounts;
    total:number;
    items:Array<{
      id:string;title:string;state:FounderQueueState;priority:string;division:string|null;divisionName:string|null;
      team:string;createdAt:string;updatedAt:string;assignmentId:string|null;reason:string|null;assignmentState:string|null;
    }>;
  };
}
