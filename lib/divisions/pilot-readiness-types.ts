export const CASE_DIVISIONS=[["mio-solutions","Solutions"],["mio-media","Media"],["mio-commerce","Commerce"],["mio-capital","Capital Lab"]] as const;
export type PilotDivision={
  id:(typeof CASE_DIVISIONS)[number][0];name:(typeof CASE_DIVISIONS)[number][1];
  state:"model_missing"|"off"|"worker_missing"|"ready";
  counts:{queued:number;running:number;blocked:number;ready:number};
};
