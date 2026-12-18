// Events are persisted by the backend, not inferred from transient UI state.
export function freshEvents(previous,next){
 const before=previous?.auction?.events||[],after=next?.auction?.events||[];
 if(!previous||next.revision<=previous.revision)return [];
 const seen=new Set(before.map(e=>e.id));
 return after.filter(e=>!seen.has(e.id));
}
export function minimumBid(auction){return auction.currentBid+(auction.bidTeam?1:0)}
export function validBid(auction,team,amount){return !!team&&Number.isSafeInteger(amount)&&amount>=minimumBid(auction)&&amount<=team.purse}
