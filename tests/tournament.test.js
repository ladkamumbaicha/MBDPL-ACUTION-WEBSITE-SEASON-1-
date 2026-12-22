import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {applyTournamentUpdate} from '../server/src/tournament-update.js'
const seed=JSON.parse(readFileSync(new URL('../server/src/seed.json',import.meta.url)))
test('standings and award save while preserving auction and purses',()=>{
 const d=structuredClone(seed);d.players.push({id:'p1',name:'Player',status:'SOLD',team:'t1'});d.teams[0].purse=83000
 const rows=d.teams.map(t=>({id:t.id,played:3,won:2,lost:1,nrr:'-0.25',points:4}))
 applyTournamentUpdate(d,{standings:rows,manOfMatch:{playerId:'p1',note:'  45 runs  '}})
 assert.equal(d.teams[0].points,4);assert.equal(d.teams[0].purse,83000);assert.equal(d.manOfMatch.note,'45 runs');assert.equal(d.players[0].team,'t1')
})
test('invalid player, impossible results and duplicate team rejected',()=>{
 const d=structuredClone(seed),rows=d.teams.map(t=>({id:t.id,played:1,won:1,lost:0,nrr:'0',points:2}))
 assert.throws(()=>applyTournamentUpdate(d,{standings:rows,manOfMatch:{playerId:'bad',note:''}}))
 assert.throws(()=>applyTournamentUpdate(d,{standings:[{...rows[0],lost:1},...rows.slice(1)],manOfMatch:{playerId:'',note:''}}))
 assert.throws(()=>applyTournamentUpdate(d,{standings:[rows[0],rows[0],...rows.slice(2)],manOfMatch:{playerId:'',note:''}}))
})
