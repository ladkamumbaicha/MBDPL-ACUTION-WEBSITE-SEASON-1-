import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const seed=JSON.parse(readFileSync(new URL('./seed.json',import.meta.url)))
function fail(message){throw Object.assign(Error(message),{status:400})}
function record(a,type,p,team,amount){const event={id:randomUUID(),type,playerId:p.id,player:p.name,team,amount,at:new Date().toISOString()};a.events=[...(a.events||[]),event].slice(-50);return event}
export function applyAuction(d,command){
 const a=d.auction;const {action,team,increment,amount,playerId}=command;const p=d.players.find(x=>x.id===a.currentPlayer)
 if(action==='reset'){for(const t of d.teams)t.purse=100000;for(const x of d.players)Object.assign(x,{status:'AVAILABLE',team:'',sold:0});d.auction=structuredClone(seed.auction);return d}
 if(action==='next'){if(a.active)fail('Finish current player first');const x=playerId===undefined?d.players.find(x=>x.status==='AVAILABLE'):d.players.find(x=>x.id===playerId&&x.status==='AVAILABLE');if(!x)fail(playerId===undefined?'No available players':'Selected player is not available');Object.assign(a,{active:true,currentPlayer:x.id,currentBid:x.base||3000,bidTeam:'',reauction:false});return d}
 if(action==='reauction'){
  if(a.active)fail('Finish current player first');
  if(d.players.some(x=>x.status==='AVAILABLE'))fail('Finish all available players before re-auctioning unsold players');
  const x=d.players.find(x=>x.id===playerId&&x.status==='UNSOLD');
  if(!x)fail('Select an unsold player');
  Object.assign(a,{active:true,currentPlayer:x.id,currentBid:x.base||3000,bidTeam:'',reauction:true});
  return d
 }
 if(action==='clear'){if(a.active&&a.bidTeam)fail('Finish the current auction before clearing a stage with bids');Object.assign(a,{active:false,currentPlayer:'',currentBid:0,bidTeam:'',reauction:false});return d}
 if(!a.active||!p||p.status!==(a.reauction?'UNSOLD':'AVAILABLE'))fail('No active player')
 if(action==='bid'){
  const t=d.teams.find(x=>x.id===team);const total=amount===undefined?([1000,2000].includes(increment)?a.currentBid+increment:NaN):amount;
  const minimum=a.bidTeam?a.currentBid+1:a.currentBid;
  if(!t||!Number.isSafeInteger(total)||total<minimum||total>t.purse)fail('Enter a whole-rupee bid at or above the opening price, above any existing bid, and within the team purse');
  a.currentBid=total;a.bidTeam=team;const event=record(a,'bid',p,team,total);a.history.unshift({id:event.id,team,amount:total,player:p.name,at:event.at})
 }else if(action==='sold'){
  const t=d.teams.find(x=>x.id===a.bidTeam);if(!t||t.purse<a.currentBid)fail('No valid winning bid');t.purse-=a.currentBid;Object.assign(p,{status:'SOLD',team:t.id,sold:a.currentBid});a.active=false;record(a,'sold',p,t.id,a.currentBid);a.reauction=false
 }else if(action==='unsold'){Object.assign(p,{status:'UNSOLD',team:'',sold:0});a.active=false;a.reauction=false}else fail('Unknown action');return d
}
