import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {applyAuction} from '../server/src/auction.js';
import {canReauction,unsoldPlayers,availablePlayers} from '../client/src/desk.js';
import {deletePlayer} from '../server/src/player-records.js';

const fresh=()=>{
 const d=JSON.parse(readFileSync(new URL('../server/src/seed.json',import.meta.url)));
 d.players=['First','Second','Third'].map((name,i)=>({id:'p'+i,name,role:'Batter',base:3000+i*1000,status:'AVAILABLE',team:'',sold:0}));
 return d;
};
const run=(d,action,options={})=>applyAuction(d,{action,...options});
function completeFirstRound(d){
 run(d,'next');run(d,'bid',{team:'t1',amount:7000});run(d,'sold');
 run(d,'next');run(d,'bid',{team:'t2',amount:8000});run(d,'unsold');
 run(d,'next');run(d,'unsold');
}
test('second-round queue waits until every available player has finished and stage is idle',()=>{
 const d=fresh();
 run(d,'next');run(d,'unsold');
 assert.deepEqual(unsoldPlayers(d.players).map(p=>p.id),['p0']);
 assert.equal(canReauction(d),false);
 assert.throws(()=>run(d,'reauction',{playerId:'p0'}),/Finish all available players/);
 run(d,'next');assert.throws(()=>run(d,'reauction',{playerId:'p0'}),/Finish current player/);
 run(d,'unsold');run(d,'next');run(d,'unsold');assert.equal(canReauction(d),true);
 assert.throws(()=>run(d,'next'),/No available players/);
 assert.throws(()=>run(d,'reauction',{playerId:'missing'}),/Select an unsold player/);
});
test('re-auction starts from original base price and preserves prior sale, squad and purse',()=>{
 const d=fresh();completeFirstRound(d);
 const previousHistory=structuredClone(d.auction.history);
 assert.equal(d.teams[0].purse,93000);assert.equal(d.teams[1].purse,100000);
 assert.throws(()=>run(d,'reauction',{playerId:'p0'}),/Select an unsold player/);
 run(d,'reauction',{playerId:'p1'});
 assert.equal(d.auction.active,true);assert.equal(d.auction.reauction,true);
 assert.equal(d.auction.currentBid,4000);assert.equal(d.auction.bidTeam,'');
 assert.equal(d.players[1].status,'UNSOLD');assert.equal(availablePlayers(d.players).length,0);
 assert.equal(canReauction(d),false);
 assert.deepEqual(d.auction.history,previousHistory);
 assert.throws(()=>run(d,'sold'),/No valid winning bid/);
 assert.throws(()=>run(d,'bid',{team:'t1',amount:3999}));
 assert.throws(()=>run(d,'bid',{team:'t1',amount:93001}));
 run(d,'bid',{team:'t1',amount:9000});run(d,'sold');
 assert.equal(d.players[1].status,'SOLD');assert.equal(d.players[1].team,'t1');assert.equal(d.players[1].sold,9000);
 assert.equal(d.players[0].sold,7000);assert.equal(d.teams[0].purse,84000);
 assert.equal(d.auction.reauction,false);assert.equal(d.auction.history.length,previousHistory.length+1);
 assert.deepEqual(unsoldPlayers(d.players).map(p=>p.id),['p2']);
 assert.throws(()=>run(d,'reauction',{playerId:'p1'}),/Select an unsold player/);
});
test('re-auction can be cancelled before bidding or marked unsold again without any purse charge',()=>{
 const d=fresh();completeFirstRound(d);
 const purses=d.teams.map(t=>t.purse);
 run(d,'reauction',{playerId:'p2'});
 assert.throws(()=>deletePlayer(d,'p2'),/Finish the active auction/);
 run(d,'clear');assert.equal(d.auction.active,false);assert.equal(d.players[2].status,'UNSOLD');
 run(d,'reauction',{playerId:'p2'});run(d,'bid',{team:'t3',amount:8000});
 assert.throws(()=>run(d,'clear'),/Finish the current auction/);
 run(d,'unsold');assert.equal(d.players[2].status,'UNSOLD');assert.equal(d.auction.reauction,false);
 assert.deepEqual(d.teams.map(t=>t.purse),purses);
 assert.equal(canReauction(d),true);
 run(d,'reauction',{playerId:'p2'});assert.equal(d.auction.currentBid,5000);
 run(d,'reset');assert.equal(d.auction.reauction,false);assert.ok(d.players.every(p=>p.status==='AVAILABLE'));
});
test('unsold search retains real player numbers and never includes sold or available players',()=>{
 const d=fresh();completeFirstRound(d);
 assert.deepEqual(unsoldPlayers(d.players).map(p=>p.number),[2,3]);
 assert.deepEqual(unsoldPlayers(d.players,'second').map(p=>p.id),['p1']);
 assert.deepEqual(unsoldPlayers(d.players,'3').map(p=>p.id),['p2']);
 assert.deepEqual(unsoldPlayers(d.players,'First'),[]);
});
