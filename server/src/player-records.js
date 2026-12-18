// State edits are optimistic-concurrency protected by the caller.
export function photoId(url){return typeof url==='string'?url.match(/^\/api\/photos\/([a-f0-9]{64})$/)?.[1]:undefined}
export function changedPhotoIds(previous,next){
 const old=new Map(previous.map(p=>[p.id,p.photoUrl]));
 return [...new Set(next.filter(p=>p.photoUrl!==old.get(p.id)).map(p=>photoId(p.photoUrl)).filter(Boolean))];
}
function fail(message,status=400){throw Object.assign(Error(message),{status})}
export function deletePlayer(d,id){
 const p=d.players.find(x=>x.id===id);if(!p)fail('Player no longer exists',404);
 const a=d.auction;
 if(a.active&&a.currentPlayer===id)fail('Finish the active auction before deleting this player',409);
 if(p.status==='SOLD'){
  const t=d.teams.find(x=>x.id===p.team);
  if(!t||!Number.isSafeInteger(p.sold)||p.sold<=0||!Number.isSafeInteger(t.purse)||!Number.isSafeInteger(t.purse+p.sold))fail('Invalid sale record; no changes made',409);
  t.purse+=p.sold;
 }
 d.players=d.players.filter(x=>x.id!==id);
 if(a.currentPlayer===id)Object.assign(a,{active:false,currentPlayer:'',currentBid:0,bidTeam:'',reauction:false});
 // Keep prior bids and sales as historical records; no synthetic sale events.
 return d;
}
