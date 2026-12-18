import {minimumBid} from './live.js'
function playersByStatus(players,status,query=''){
 const q=query.trim().toLowerCase();return players.map((p,i)=>({...p,number:i+1})).filter(p=>p.status===status&&(!q||String(p.number)===q||p.name.toLowerCase().includes(q)))
}
export function availablePlayers(players,query=''){return playersByStatus(players,'AVAILABLE',query)}
export function unsoldPlayers(players,query=''){return playersByStatus(players,'UNSOLD',query)}
export function canReauction(data){return !data.auction.active&&!data.players.some(p=>p.status==='AVAILABLE')&&data.players.some(p=>p.status==='UNSOLD')}
export const QUICK_BID_STEPS=Object.freeze([1000,2000,3000,5000])
export function quickBidTotal(auction,step){return auction.currentBid+step}
export function suggestedBid(auction,team){
 const total=auction.bidTeam?quickBidTotal(auction,QUICK_BID_STEPS[0]):minimumBid(auction);
 return team&&team.purse>=total?String(total):'';
}
