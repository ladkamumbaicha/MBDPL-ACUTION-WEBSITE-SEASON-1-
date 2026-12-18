// Isolated UI smoke test. Requests are intercepted in a browser context; no
// Atlas connection or real auction records are used. The auction transitions
// call the same pure domain functions as the production backend.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {applyAuction} from '../server/src/auction.js';
import {deletePlayer} from '../server/src/player-records.js';
const staticBuild=process.env.MBDPL_UI_STATIC_DIR;
const base=process.env.MBDPL_UI_URL||(staticBuild?'http://mbdpl.test':'http://127.0.0.1:4173');
const seed=JSON.parse(readFileSync(new URL('../server/src/seed.json',import.meta.url)));
const launch=()=>chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu',...(process.env.CHROMIUM_SINGLE_PROCESS?['--single-process','--no-zygote']:[])]});
const snap=async(page,name)=>{if(process.env.MBDPL_SCREENSHOT_DIR)await page.screenshot({path:process.env.MBDPL_SCREENSHOT_DIR+'/'+name+'.png',fullPage:false})};
const noOverflow=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2);
const viewports=[{width:1440,height:900},{width:768,height:1024},{width:390,height:844},{width:320,height:640}].filter(v=>!process.env.MBDPL_UI_WIDTH||v.width===Number(process.env.MBDPL_UI_WIDTH));
for(const viewport of viewports){
 const browser=await launch();
 try{
  let state={...structuredClone(seed),revision:0};
  const context=await browser.newContext({viewport,serviceWorkers:'block'});
  const errors=[];
  // Optional fully intercepted static-build route; useful on restricted CI
  // runners that cannot bind local sockets. No external traffic is required.
  if(staticBuild)await context.route(base+'/**',async route=>{
   const pathname=new URL(route.request().url()).pathname;
   const path=pathname==='/'?'/index.html':pathname;
   if(path.includes('..'))return route.abort();
   const type=path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.html')?'text/html':path.endsWith('.webp')?'image/webp':path.endsWith('.wav')?'audio/wav':path.endsWith('.png')?'image/png':'application/octet-stream';
   try{return route.fulfill({status:200,contentType:type,body:readFileSync(staticBuild+path)})}catch{return route.fulfill({status:404,body:'Not found'})}
  });
  await context.route('**/api/**',async route=>{
   const req=route.request(),url=new URL(req.url()),body=req.postDataJSON();
   const json=(value,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
   if(url.pathname==='/api/state'&&req.method()==='GET'){
    return url.searchParams.get('since')===String(state.revision)?route.fulfill({status:204}):json(state);
   }
   if(url.pathname==='/api/auth/login')return body.pin==='ui-test'?json({token:'isolated-test-token'}):json({error:'Incorrect PIN'},401);
   if(req.headers().authorization!=='Bearer isolated-test-token')return json({error:'Unauthorized'},401);
   try{
    if(body.revision!==state.revision)throw Error('Stale test revision');
    if(req.method()==='PUT'&&url.pathname==='/api/state')state=structuredClone(body);
    else if(url.pathname==='/api/auction')state=applyAuction(state,body);
    else if(url.pathname==='/api/players/delete')state=deletePlayer(state,body.id);
    else return json({error:'Unsupported test route'},404);
    state.revision++;
    return json({data:state});
   }catch(error){return json({error:error.message},error.status||409)}
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.goto(base);
   await page.locator('.purse-panel').waitFor();
   assert.equal(await page.getByRole('button').count(),1);
   assert.equal(await page.locator('.squad-entry').count(),6);
   assert.ok(await noOverflow(page),'public standby overflow');
   assert.ok(await page.locator('.squad-entry').evaluateAll(rows=>rows.every((row,i)=>getComputedStyle(row).backgroundColor==='rgba(0, 0, 0, 0)'&&(!i||row.getBoundingClientRect().top>=rows[i-1].getBoundingClientRect().bottom-1))));
   await snap(page,'standby-'+viewport.width);
   await page.getByRole('button',{name:'Admin Panel'}).click();
   await page.getByLabel('Admin PIN').fill('ui-test');
   await page.getByRole('button',{name:'Continue to admin'}).click();
   await page.getByRole('heading',{name:'Auction desk',exact:true}).waitFor();
   await page.getByRole('button',{name:'Players',exact:true}).click();
   await page.getByRole('button',{name:'Add player'}).click();
   await page.getByLabel('Player name').fill('Aarav Shah - test player');
   await page.getByRole('button',{name:'Save changes'}).click();
   await page.locator('.edit-modal').waitFor({state:'hidden'});
   await page.getByRole('button',{name:'Auction desk',exact:true}).click();
   await page.getByRole('button',{name:'Start next available'}).click();
   await page.getByRole('heading',{name:'2. Record a bid'}).waitFor();
   assert.ok(await noOverflow(page),'admin overflow');
   assert.deepEqual(await page.locator('.desk-quick button').allTextContents(),['+₹1,000','+₹2,000','+₹3,000','+₹5,000']);
   await page.locator('.desk-team-option').first().click();
   await page.locator('.desk-quick button').first().click();
   assert.equal(await page.getByLabel('Total bid amount (₹)').inputValue(),'4000');
   await page.getByRole('button',{name:'Confirm bid · ₹4,000'}).click();
   await page.getByRole('button',{name:'Sell · ₹4,000'}).waitFor();
   await snap(page,'admin-'+viewport.width);
   const viewer=await context.newPage();viewer.on('pageerror',e=>errors.push(e.message));
   await viewer.goto(base+'/?live=1');
   await viewer.locator('.bid-amount').getByText('₹4,000',{exact:true}).waitFor();
   assert.ok(await noOverflow(viewer),'live screen overflow');
   await snap(viewer,'live-'+viewport.width);
   page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Sell · ₹4,000'}).click();
   await viewer.locator('.sale-result').waitFor();
   assert.equal(await viewer.locator('.sale-price').textContent(),'₹4,000');
   await viewer.locator('.squad-roster-list').getByText('Aarav Shah - test player',{exact:true}).waitFor();
   assert.equal(state.teams[0].purse,96000);
   assert.ok(await noOverflow(viewer),'sold screen overflow');await snap(viewer,'sold-'+viewport.width);
   await page.getByRole('button',{name:'Players',exact:true}).click();
   page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete player',exact:true}).click();
   await page.getByText('0 PLAYERS',{exact:true}).waitFor();assert.equal(state.teams[0].purse,100000);
   assert.deepEqual(errors,[]);
   console.log('Chromium UI '+viewport.width+'×'+viewport.height+' PASS');
  }finally{await context.close()}
 }finally{await browser.close()}
}
