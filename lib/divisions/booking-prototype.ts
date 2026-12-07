export type Booking = {
  id: string; resource: string; start: number; end: number; status: "confirmed"|"cancelled";
};

/** A local proof of concept: return pairs of overlapping bookings per resource. */
export function bookingConflicts(bookings: readonly Booking[]): string[][] {
  const valid=bookings.filter(b=>b.status==="confirmed"&&Number.isFinite(b.start)&&Number.isFinite(b.end)&&b.end>b.start);
  const pairs:string[][]=[];
  for(let i=0;i<valid.length;i++) {
    for(let j=i+1;j<valid.length;j++) {
      const a=valid[i],b=valid[j];
      if(a.resource===b.resource&&a.start<b.end&&b.start<a.end) pairs.push([a.id,b.id].sort());
    }
  }
  return pairs;
}
