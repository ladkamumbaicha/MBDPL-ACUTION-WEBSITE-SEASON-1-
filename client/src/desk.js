import {minimumBid} from './live.js'
export function availablePlayers(players,query=''){
 const q=query.trim().toLowerCase();return players.map((p,i)=>({...p,number:i+1})).filter(p=>p.status==='AVAILABLE'&&(!q||String(p.number)===q||p.name.toLowerCase().includes(q)))
}
export const QUICK_BID_STEPS=Object.freeze([1000,2000,3000,5000])
export function quickBidTotal(auction,step){return auction.currentBid+step}
export function suggestedBid(auction,team){
 const total=auction.bidTeam?quickBidTotal(auction,QUICK_BID_STEPS[0]):minimumBid(auction);
 return team&&team.purse>=total?String(total):'';
}
