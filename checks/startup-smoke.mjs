// Isolated built-UI test with a deliberately delayed first backend response.
// No requests are made to the client's MongoDB or deployment.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {applyAuction} from '../server/src/auction.js';

const staticBuild=process.env.MBDPL_UI_STATIC_DIR||fileURLToPath(new URL('../client/dist',import.meta.url)).replace(/\/$/,'');
const base='http://mbdpl.test';
const snapshotDir=process.env.MBDPL_SCREENSHOT_DIR;
if(snapshotDir)mkdirSync(snapshotDir,{recursive:true});
const seed=JSON.parse(readFileSync(new URL('../server/src/seed.json',import.meta.url)));
const state={...structuredClone(seed),revision:1};
state.players.push({id:'preview-only',name:'Aarav Shah',role:'All-rounder',base:3000,status:'AVAILABLE',team:'',sold:0});
applyAuction(state,{action:'next',playerId:'preview-only'});
applyAuction(state,{action:'bid',team:'t2',amount:12000});
const widths=process.env.MBDPL_UI_WIDTH?[Number(process.env.MBDPL_UI_WIDTH)]:[1440,390];
for(const width of widths){
 const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu',...(process.env.CHROMIUM_SINGLE_PROCESS?['--single-process','--no-zygote']:[])]});
 try{
  const context=await browser.newContext({viewport:{width,height:width===1440?900:844},serviceWorkers:'block'});
  let release;
  const delayed=new Promise(r=>release=r);
  let requests=0;
  await context.route(base+'/**',async route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/api/state'){
    requests++;
    if(requests===1){await delayed;return route.fulfill({status:200,json:state})}
    return route.fulfill({status:204});
   }
   const path=url.pathname==='/'?'/index.html':url.pathname;
   if(path.includes('..'))return route.abort();
   const type=path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.html')?'text/html':path.endsWith('.webp')?'image/webp':path.endsWith('.png')?'image/png':'application/octet-stream';
   try{return route.fulfill({status:200,contentType:type,body:readFileSync(staticBuild+path)})}catch{return route.fulfill({status:404,body:'Not found'})}
  });
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Admin Panel'}).waitFor();
  await page.getByRole('heading',{name:'The auction floor'}).waitFor();
  assert.equal(requests,1,'first official state request begins before the UI finishes');
  assert.equal(await page.getByText(/connecting|awaiting live data|server is running/i).count(),0);
  assert.equal(await page.locator('.purse-panel').count(),0,'Do not show invented purse data before response');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  if(snapshotDir)await page.screenshot({path:snapshotDir+'/MBDPL-First-Load-'+width+'.png',animations:'disabled'});
  release();
  await page.locator('.bid-amount').getByText('₹12,000',{exact:true}).waitFor();
  await page.locator('.purse-panel').waitFor();
  assert.equal(await page.locator('.auction-state').textContent(),'Bidding live');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  if(snapshotDir)await page.screenshot({path:snapshotDir+'/MBDPL-Live-Auction-'+width+'.png',animations:'disabled'});
  assert.deepEqual(errors,[]);
  console.log('Startup + live transition '+width+'px PASS (delayed official API response; no connecting text or fake budgets)');
 }finally{await browser.close()}
}
