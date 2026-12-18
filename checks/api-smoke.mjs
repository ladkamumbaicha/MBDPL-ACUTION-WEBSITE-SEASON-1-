// Only run against a disposable local test database, never the client's deployment.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const base='http://127.0.0.1:4000';
const pin=process.env.ADMIN_PIN;
if(process.env.MBDPL_STATE_ID!=='ci-test'||!process.env.MONGODB_URI?.startsWith('mongodb://127.0.0.1:27017/mbdpl_ci'))throw Error('Refusing to run outside the disposable CI database');
async function request(path,{method='GET',body,token,status=200}={}){const r=await fetch(base+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});assert.equal(r.status,status,`${method} ${path}: HTTP ${r.status}`);return r.json()}
for(let n=0;;n++){try{await request('/api/health');break}catch(e){if(n===30)throw e;await new Promise(r=>setTimeout(r,1000))}}
assert.equal((await request('/api/health')).ok,true);
let state=await request('/api/state');assert.equal(state.teams.length,6);assert.equal(state.players.length,0);
await request('/api/auth/login',{method:'POST',body:{pin:'wrong'},status:401});
const {token}=await request('/api/auth/login',{method:'POST',body:{pin}});assert.ok(token);
await request('/api/photos',{method:'POST',body:{image:'invalid'},status:401});
await request('/api/photos',{method:'POST',body:{image:'invalid'},token,status:400});
const image=(await readFile(new URL('./photo-fixture.txt',import.meta.url),'utf8')).trim();
const {photoUrl}=await request('/api/photos',{method:'POST',body:{image},token});
assert.equal((await request('/api/photos',{method:'POST',body:{image},token})).photoUrl,photoUrl);
const photo=await fetch(base+photoUrl);assert.equal(photo.status,200);assert.match(photo.headers.get('content-type'),/^image\/webp/);assert.deepEqual(Buffer.from(await photo.arrayBuffer()),Buffer.from(image.split(',')[1],'base64'));
state.players.push({id:'ci-player',name:'CI Player',role:'Batter',photoUrl});
state=(await request('/api/state',{method:'PUT',token,body:state})).data;
assert.equal(state.players[0].photoUrl,photoUrl);
await request('/api/state',{method:'PUT',token,body:{...state,revision:state.revision-1},status:409});
async function action(action,team,amount,playerId){state=(await request('/api/auction',{method:'POST',token,body:{action,team,amount,playerId,revision:state.revision}})).data}
assert.equal((await fetch(base+'/api/state?since='+state.revision)).status,204);const previousRevision=state.revision;await action('next');await action('bid','t1',4375);await action('sold');assert.deepEqual(state.auction.events.map(e=>e.type),['bid','sold']);assert.equal((await request('/api/state?since='+previousRevision)).revision,state.revision);
assert.equal(state.players[0].team,'t1');assert.equal(state.teams[0].purse,95625);
const persisted=await request('/api/state');assert.equal(persisted.players[0].status,'SOLD');assert.equal(persisted.players[0].photoUrl,photoUrl);
// Dedicated deletion restores the sold amount and leaves event history intact.
state=(await request('/api/players/delete',{method:'POST',token,body:{id:'ci-player',revision:state.revision}})).data;assert.equal(state.players.length,0);assert.equal(state.teams[0].purse,100000);assert.equal(state.auction.events.length,2);
await action('reset');
// Create a legacy dangling reference directly in disposable Mongo, then ensure unrelated edits work.
const {default:mongoose}=await import('mongoose');await mongoose.connect(process.env.MONGODB_URI);
try{await mongoose.connection.collection('states').updateOne({_id:'ci-test'},{$push:{'data.players':{id:'old',name:'Old photo',role:'Batter',status:'AVAILABLE',photoUrl:'/api/photos/'+'a'.repeat(64)}} ,$inc:{revision:1}})}finally{await mongoose.disconnect()}
state=await request('/api/state');state.players.push({id:'new',name:'New photo',role:'Batter',photoUrl});state=(await request('/api/state',{method:'PUT',token,body:state})).data;assert.equal(state.players.length,2);
const bad=structuredClone(state);bad.players[1].photoUrl='/api/photos/'+'b'.repeat(64);await request('/api/state',{method:'PUT',token,body:bad,status:400});
await action('next');await request('/api/players/delete',{method:'POST',token,body:{id:'old',revision:state.revision},status:409});await action('unsold');
await request('/api/auction',{method:'POST',token,body:{action:'reauction',playerId:'old',revision:state.revision},status:400});
await action('next');await action('unsold');
await action('reauction',undefined,undefined,'old');assert.equal(state.auction.currentPlayer,'old');assert.equal(state.auction.currentBid,3000);assert.equal(state.auction.reauction,true);assert.equal(state.auction.bidTeam,'');
await action('clear');assert.equal(state.players.find(p=>p.id==='old').status,'UNSOLD');
await action('reauction',undefined,undefined,'old');await action('bid','t1',8000);await action('sold');assert.equal(state.players.find(p=>p.id==='old').status,'SOLD');assert.equal(state.teams[0].purse,92000);
await action('reauction',undefined,undefined,'new');await action('unsold');assert.equal(state.players.find(p=>p.id==='new').status,'UNSOLD');
assert.equal((await request('/api/state')).teams[0].purse,92000);
for(const id of ['old','new'])state=(await request('/api/players/delete',{method:'POST',token,body:{id,revision:state.revision}})).data;await action('reset');assert.equal(state.players.length,0);
console.log('API integration passed: login, authorization, photo upload/retrieval, persistence, revision conflict, bidding, sale, re-auction and reset.');
