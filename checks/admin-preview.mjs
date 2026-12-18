// Render and exercise the production-built admin UI with isolated auction data.
// All requests are intercepted and never touch production MongoDB.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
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
    if(path==='/api/auction')state=applyAuction(state,body);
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
 await page.locator('.desk-team-option').filter({hasText:'Mahadev Boys'}).click();
 await page.getByRole('button',{name:'+₹5,000',exact:true}).click();
 assert.equal(await page.getByLabel('Total bid amount (₹)').inputValue(),'17000');
 await page.getByRole('button',{name:'+₹2,000',exact:true}).click();
 assert.equal(await page.getByLabel('Total bid amount (₹)').inputValue(),'14000');
 await page.getByRole('button',{name:'+₹5,000',exact:true}).click();
 assert.equal(await page.getByLabel('Total bid amount (₹)').inputValue(),'17000');
 assert.deepEqual(await page.locator('.desk-quick button').allTextContents(),['+₹1,000','+₹2,000','+₹3,000','+₹5,000']);
 assert.equal(await page.locator('.desk-team-option').count(),6);
 assert.ok(await page.locator('.desk-team-option').evaluateAll(rows=>rows.every((row,i)=>i===0||row.getBoundingClientRect().top>=rows[i-1].getBoundingClientRect().bottom-1)));
 await noOverflow();
 await page.evaluate(()=>window.scrollTo(0,0));
 if(width===1440){
  assert.ok(await page.getByRole('button',{name:'Confirm bid · ₹17,000'}).evaluate(el=>el.getBoundingClientRect().bottom<innerHeight),'desktop bid button fits above fold');
  assert.ok(await page.getByRole('button',{name:'Sell · ₹12,000'}).evaluate(el=>el.getBoundingClientRect().bottom<innerHeight),'desktop sell button fits above fold');
 }
 await snap('MBDPL-Admin-Auction-Preview',width<700);
 await page.getByRole('button',{name:'Confirm bid · ₹17,000'}).click();
 await page.getByRole('button',{name:'Sell · ₹17,000'}).waitFor();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Sell · ₹17,000'}).click();
 await page.getByRole('heading',{name:'1. Select player'}).waitFor();
 assert.equal(state.players.find(p=>p.id==='sample3').team,'t3');
 assert.equal(state.teams.find(t=>t.id==='t3').purse,83000);
 await page.locator('.toast').waitFor({state:'hidden'});
 await page.evaluate(()=>window.scrollTo(0,0));
 await snap('MBDPL-Admin-Next-Player-Preview',width<700);
 await page.getByRole('navigation',{name:'Admin navigation'}).getByRole('button',{name:'Players',exact:true}).click();
 await page.getByRole('heading',{name:'Player directory',exact:true}).waitFor();
 await page.getByLabel('Status',{exact:true}).selectOption('SOLD');
 assert.equal(await page.locator('.player-card').count(),2);
 await page.getByLabel('Search registered players').fill('Rohan');
 assert.equal(await page.locator('.player-card').count(),1);
 await page.getByLabel('Search registered players').fill('');
 await page.getByLabel('Status',{exact:true}).selectOption('ALL');
 assert.equal(await page.locator('.player-card').count(),4);
 await noOverflow();
 await page.evaluate(()=>document.activeElement?.blur());
 await snap('MBDPL-Admin-Players-Preview',width<700);
 await page.getByRole('navigation',{name:'Admin navigation'}).getByRole('button',{name:'Teams',exact:true}).click();
 await page.getByRole('heading',{name:'Manage teams',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Edit team'}).count(),6);
 await noOverflow();
 await page.evaluate(()=>document.activeElement?.blur());
 await snap('MBDPL-Admin-Teams-Preview',width<700);
 assert.deepEqual(errors,[]);
 console.log('New operator UI '+width+'px PASS: bidding, sale, purse, next player, roster filters, team editor access, no overflow.');
}finally{await browser.close()}
