// Render and exercise the production-built admin UI with isolated auction data.
// All requests are intercepted and never touch production MongoDB.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {applyTournamentUpdate} from '../server/src/tournament-update.js';
import {applyAuction} from '../server/src/auction.js';
import {deletePlayer} from '../server/src/player-records.js';
const staticBuild=process.env.MBDPL_UI_STATIC_DIR||fileURLToPath(new URL('../client/dist',import.meta.url)).replace(/\/$/,'');
const base='http://mbdpl.test';
const snapshotDir=process.env.MBDPL_SCREENSHOT_DIR;
if(snapshotDir)mkdirSync(snapshotDir,{recursive:true});
const seed=JSON.parse(readFileSync(new URL('../server/src/seed.json',import.meta.url)));
const width=Number(process.env.MBDPL_UI_WIDTH||1440);
let state={...structuredClone(seed),revision:1};
const makePlayer=(id,name,role)=>({id,name,role,base:3000,status:'AVAILABLE',team:'',sold:0});
state.players.push(makePlayer('sample1','Rohan Mehta','Batter'),makePlayer('sample2','Dev Patel','Bowler'),makePlayer('sample3','Aarav Shah','All-rounder'),makePlayer('sample4','Ishan Desai','Wicketkeeper'));
applyAuction(state,{action:'next',playerId:'sample1'});
applyAuction(state,{action:'bid',team:'t1',amount:8000});
applyAuction(state,{action:'sold'});
applyAuction(state,{action:'next',playerId:'sample2'});
applyAuction(state,{action:'unsold'});
applyAuction(state,{action:'next',playerId:'sample3'});
applyAuction(state,{action:'bid',team:'t3',amount:9000});
applyAuction(state,{action:'bid',team:'t1',amount:10000});
applyAuction(state,{action:'bid',team:'t2',amount:12000});

const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu',...(process.env.CHROMIUM_SINGLE_PROCESS?['--single-process','--no-zygote']:[])]});
try{
 const context=await browser.newContext({viewport:{width,height:width===1440?900:844},serviceWorkers:'block'});
 await context.route(base+'/**',async route=>{
  const url=new URL(route.request().url()),req=route.request(),path=url.pathname;
  if(path.startsWith('/api/')){
   const json=(value,status=200)=>route.fulfill({status,json:value});
   if(path==='/api/state'&&req.method()==='GET')return url.searchParams.get('since')===String(state.revision)?route.fulfill({status:204}):json(state);
   const body=req.postDataJSON();
   if(path==='/api/auth/login')return body.pin==='preview-only'?json({token:'isolated-preview-token'}):json({error:'Incorrect PIN'},401);
   if(req.headers().authorization!=='Bearer isolated-preview-token')return json({error:'Unauthorized'},401);
   try{
    if(body.revision!==state.revision)throw Error('Stale preview data');
    if(path==='/api/tournament')state=applyTournamentUpdate(state,body);
    else if(path==='/api/auction')state=applyAuction(state,body);
    else if(path==='/api/players/delete')state=deletePlayer(state,body.id);
    else if(path==='/api/state'&&req.method()==='PUT')state=structuredClone(body);
    else return json({error:'Unsupported request'},404);
    state.revision++;return json({data:state});
   }catch(e){return json({error:e.message},e.status||409)}
  }
  const file=path==='/'?'/index.html':path;
  if(file.includes('..'))return route.abort();
  const type=file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':file.endsWith('.webp')?'image/webp':file.endsWith('.png')?'image/png':'application/octet-stream';
  try{return route.fulfill({status:200,contentType:type,body:readFileSync(staticBuild+file)})}catch{return route.fulfill({status:404,body:'Not found'})}
 });
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const snap=async(name,fullPage=false)=>{if(snapshotDir){await page.screenshot({path:snapshotDir+'/'+name+'-'+width+'.png',animations:'disabled',fullPage})}};
 const noOverflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'horizontal viewport overflow');
 await page.goto(base);
 await page.locator('.purse-panel').waitFor();
 for(const team of seed.teams)await page.locator('.purse-panel').getByText(team.name,{exact:true}).waitFor();
 await page.getByRole('button',{name:'Admin Panel'}).click();
 await page.getByLabel('Admin PIN').fill('preview-only');
 await page.getByRole('button',{name:'Continue to admin'}).click();
 await page.getByRole('heading',{name:'Auction desk',exact:true}).waitFor();

 const nav=page.getByRole('navigation',{name:'Admin navigation'});
 await nav.getByRole('button',{name:'Tournament',exact:true}).click();
 await page.getByRole('heading',{name:'Tournament',exact:true}).waitFor();
 await page.locator('.editor-award select').selectOption('sample1');
 await page.getByLabel('Match details or performance').fill('45 runs');
 const row=page.locator('fieldset').filter({hasText:'Rising Titans'});
 await row.getByLabel('Played',{exact:true}).fill('3');
 await row.getByLabel('Won',{exact:true}).fill('2');
 await row.getByLabel('Lost',{exact:true}).fill('1');
 await row.getByLabel('Points',{exact:true}).fill('4');
 await row.getByLabel('Net run rate',{exact:true}).fill('0.75');
 await page.getByRole('button',{name:'Save tournament updates'}).click();
 await page.getByText('Tournament details saved').waitFor();
 assert.equal(state.teams[0].points,4);assert.equal(state.manOfMatch.playerId,'sample1');
 const publicPage=await context.newPage();await publicPage.goto(base);
 await publicPage.locator('.standings').getByRole('row',{name:/Rising Titans/}).getByText('4',{exact:true}).waitFor();
 await publicPage.locator('.match-award').getByRole('heading',{name:'Rohan Mehta'}).waitFor();
 await publicPage.locator('.match-award').getByText('45 runs').waitFor();
 assert.ok(await publicPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 assert.deepEqual(errors,[]);await publicPage.close();
 console.log('Tournament editor and public updates PASS',width);
}finally{await browser.close()}
