export function applyTournamentUpdate(d,body){
 const fail=()=>{throw Object.assign(Error('Invalid tournament details'),{status:400})}
 if(!Array.isArray(body.standings)||body.standings.length!==d.teams.length)fail()
 const seen=new Set()
 for(const row of body.standings){
  if(!row||!d.teams.some(t=>t.id===row.id)||seen.has(row.id))fail()
  seen.add(row.id)
  for(const k of ['played','won','lost','points'])if(!Number.isSafeInteger(row[k])||row[k]<0||row[k]>100000)fail()
  if(row.won+row.lost>row.played||typeof row.nrr!=='string'||!/^[-+]?\d{1,3}(\.\d{1,3})?$/.test(row.nrr))fail()
 }
 const m=body.manOfMatch
 if(!m||typeof m.playerId!=='string'||typeof m.note!=='string'||m.note.length>180||(m.playerId&&!d.players.some(p=>p.id===m.playerId)))fail()
 for(const row of body.standings){const t=d.teams.find(x=>x.id===row.id);for(const k of ['played','won','lost','points','nrr'])t[k]=row[k]}
 d.manOfMatch={playerId:m.playerId,note:m.note.trim()}
 return d
}
