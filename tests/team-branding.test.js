import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renameTeamRecords,migrateTeamBranding,TEAM_BRANDING_VERSION} from '../server/src/team-branding.js';
const seed = JSON.parse(readFileSync(new URL('../server/src/seed.json',import.meta.url)));
const client = JSON.parse(readFileSync(new URL('../client/src/seed.json',import.meta.url)));
const names = ['Rising Titans','Tufan','Mahadev Boys','Darji Strikers','Bhayandar Boys','Youth Power'];
test('official team names match in client and server seeds and retain IDs',()=>{
  assert.deepEqual(seed.teams,client.teams);
  assert.deepEqual(seed.teams.map(t=>t.name),names);
  assert.deepEqual(seed.teams.map(t=>t.id),['t1','t2','t3','t4','t5','t6']);
});
test('rename preserves team ownership and existing purse',()=>{
  const old=seed.teams.map(t=>({...t,name:'Old '+t.id,short:'OLD',purse:81000,owner:'Owner'})).reverse();
  const updated=renameTeamRecords(old,seed.teams);
  assert.deepEqual(updated.map(t=>t.name),[...names].reverse());
  for(const [i,t] of updated.entries()){
    assert.deepEqual({...t,name:old[i].name,short:old[i].short},old[i]);
  }
  assert.equal(old[0].name,'Old t6');
});
test('migration is revision-safe, retries a conflict and never re-renames after completion',async()=>{
  let doc={_id:'test',revision:9,data:{teams:seed.teams.map(t=>({...t,name:'Old',purse:70000})),players:[{id:'p1',team:'t1',sold:30000}],auction:{bidTeam:'t3'}}};
  let updates=0;
  const State={findById:()=>({select:()=>({lean:async()=>structuredClone(doc)})}),updateOne:async(filter,update)=>{
    assert.equal(filter._id,'test');
    assert.equal(filter.revision,doc.revision);
    assert.equal(filter.teamBrandingVersion.$ne,TEAM_BRANDING_VERSION);
    assert.deepEqual(Object.keys(update.$set).sort(),['data.teams','teamBrandingVersion']);
    if(++updates===1){doc.revision++;doc.data.teams[0].purse=65000;return {modifiedCount:0}}
    doc.data.teams=update.$set['data.teams'];doc.teamBrandingVersion=update.$set.teamBrandingVersion;doc.revision+=update.$inc.revision;
    return {modifiedCount:1};
  }};
  await migrateTeamBranding(State,'test',seed.teams);
  assert.equal(doc.revision,11);assert.equal(doc.data.teams[0].purse,65000);
  assert.deepEqual(doc.data.teams.map(t=>t.name),names);
  assert.deepEqual(doc.data.players,[{id:'p1',team:'t1',sold:30000}]);
  assert.equal(doc.data.auction.bidTeam,'t3');
  doc.data.teams[0].name='Edited in admin';
  await migrateTeamBranding(State,'test',seed.teams);
  assert.equal(updates,2);
  assert.equal(doc.data.teams[0].name,'Edited in admin');
});
