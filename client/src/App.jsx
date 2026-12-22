import React, { useEffect, useRef, useState } from 'react'
import {
  Activity, ArrowUpRight, Check, Download, Gavel, Pencil, Plus, Search,
  ShieldCheck, Trophy, Users, Wallet, X, Volume2, VolumeX, Trash2, LogOut, ArrowRight, ChevronDown, RotateCcw
} from 'lucide-react'

import initial from './seed.json'
import {freshEvents,minimumBid,validBid} from './live.js'
import {availablePlayers,unsoldPlayers,canReauction,suggestedBid,QUICK_BID_STEPS,quickBidTotal} from './desk.js'
import {CricketAudio} from './cricket-audio.js'
const money = n => '₹'+Number(n||0).toLocaleString('en-IN')
const teamName = (d,id) => d.teams.find(t=>t.id===id)?.name || 'Unassigned'
const teamColor=t=>/^#[0-9a-f]{6}$/i.test(t?.color||'')?t.color:'#eabf71'
const uid = () => Math.random().toString(36).slice(2,9)
const api = import.meta.env.VITE_API_URL || ''
async function readResponse(r){let body;try{body=await r.json()}catch{throw Error('Server returned an unexpected response (HTTP '+r.status+'). Check deployment and API settings.')}if(!r.ok)throw Object.assign(Error(body.error||'Request failed'),{status:r.status});return body}

export function App(){
  const [data,setData] = useState(initial)
  const stateRef=useRef(null)
  const audio=useRef(null)
  const [sound,setSound]=useState(false)
  const [audioBusy,setAudioBusy]=useState(false)
  const [auctionBusy,setAuctionBusy]=useState(false)
  const [deleting,setDeleting]=useState(null)
  const toggleSound=async()=>{if(audioBusy)return; if(sound){audio.current?.disable();setSound(false);return}setAudioBusy(true);try{audio.current ||= new CricketAudio();await audio.current.enable();setSound(true)}catch{audio.current?.disable();notify('Sound could not start. Tap Enable sound to try again.')}finally{setAudioBusy(false)}}
  const acceptData=next=>{const old=stateRef.current;if(old&&(old.revision??-1)>=(next.revision??-1))return;stateRef.current=next;setData(next);for(const event of freshEvents(old,next))audio.current?.play(event.type)}
  const [photoView,setPhotoView]=useState(null)
  const [page,setPage] = useState('Auction Room')
  const [admin,setAdmin] = useState(false)
  const [pin,setPin] = useState('')
  const [loginOpen,setLoginOpen] = useState(false)
  const [loginError,setLoginError]=useState('')
  const [loggingIn,setLoggingIn]=useState(false)
  const writeLock=useRef(false)
  const [installPrompt,setInstallPrompt] = useState(null)
  const [toast,setToast] = useState('')
  const [search,setSearch] = useState('')
  const [playerStatus,setPlayerStatus]=useState('ALL')
  const [modal,setModal] = useState(null)
  const [connected,setConnected] = useState(false)
  const [loaded,setLoaded]=useState(false)
  const [initialError,setInitialError]=useState(false)
  const [adminToken,setAdminToken] = useState('')


  useEffect(()=>{
    if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{})
    const handler=e=>{e.preventDefault();setInstallPrompt(e)}
    window.addEventListener('beforeinstallprompt',handler)
    return ()=>window.removeEventListener('beforeinstallprompt',handler)
  },[])
  // The first request begins in index.html, in parallel with the JS/CSS.
  // Subsequent requests share the normal revision-aware polling loop.
  useEffect(()=>{
    let alive=true,pending=false,timer,controller,failures=0;
    let boot=!api?window.__mbdplBootState:null;
    const schedule=()=>{if(alive)timer=setTimeout(refresh,document.hidden?15000:failures?Math.min(8000,1000*2**Math.min(failures-1,3)):2000)};
    const refresh=async()=>{
      if(!alive||pending)return;
      clearTimeout(timer);pending=true;let timeout;
      try{
        let next;
        if(boot){const request=boot;boot=null;next=await request;if(!next)throw Error('Initial auction refresh failed')}
        else{
          controller=new AbortController();timeout=setTimeout(()=>controller.abort(),10000);
          const revision=stateRef.current?.revision;
          const r=await fetch(`${api}/api/state${Number.isSafeInteger(revision)?'?since='+revision:''}`,{cache:'no-store',signal:controller.signal});
          if(r.status!==204)next=await readResponse(r);
          else if(!stateRef.current)throw Error('Missing initial league data');
        }
        if(!alive)return;
        if(next){
          if(!Array.isArray(next.teams)||!Array.isArray(next.players)||!next.auction||!Number.isSafeInteger(next.revision))throw Error('Invalid league data');
          acceptData(next);
        }else if(!stateRef.current)throw Error('Missing league data');
        failures=0;setInitialError(false);setConnected(true);setLoaded(true);
      }catch{
        if(alive){failures++;setConnected(false);if(!stateRef.current)setInitialError(true)}
      }finally{clearTimeout(timeout);pending=false;schedule()}
    };
    const wake=()=>{if(!document.hidden)refresh()};
    refresh();document.addEventListener('visibilitychange',wake);window.addEventListener('online',wake);
    return()=>{alive=false;clearTimeout(timer);controller?.abort();document.removeEventListener('visibilitychange',wake);window.removeEventListener('online',wake)}
  },[])
  const notify = msg=>{setToast(msg);setTimeout(()=>setToast(''),5000)}
  const expireSession=e=>{if(e.status===401){setAdmin(false);setAdminToken('');setPage('Auction Room');setModal(null);setLoginError('Your admin session expired. Sign in again.');setLoginOpen(true)}}
  const update = async fn=>{if(writeLock.current)return false;writeLock.current=true;try{if(!connected)throw Error('Database offline');const next=fn(structuredClone(data));const r=await fetch(`${api}/api/state`,{method:'PUT',headers:{'Content-Type':'application/json','Authorization':`Bearer ${adminToken}`},body:JSON.stringify(next)});const body=await readResponse(r);acceptData(body.data);notify('Saved to database');return true}catch(e){expireSession(e);notify(e.message||'Save failed');return false}finally{writeLock.current=false}}
  const auctionAction=async(action,team,amount,playerId)=>{if(writeLock.current)return false;writeLock.current=true;setAuctionBusy(true);try{if(!connected)throw Error('Database offline');const r=await fetch(`${api}/api/auction`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${adminToken}`},body:JSON.stringify({action,team,amount,playerId,revision:data.revision})});const body=await readResponse(r);acceptData(body.data);notify(({next:'Player ready for bidding',reauction:'Unsold player ready for re-auction',bid:'Bid recorded',sold:'Player sold successfully',unsold:'Player marked unsold',clear:'Stage cleared',reset:'Auction reset'})[action]||'Saved');return true}catch(e){expireSession(e);notify(e.message);return false}finally{writeLock.current=false;setAuctionBusy(false)}}
  const install = async()=>{
    if(installPrompt){installPrompt.prompt();await installPrompt.userChoice;setInstallPrompt(null)}
    else notify('On iPhone: Share → Add to Home Screen. On Android: browser menu → Install app.')
  }
  const login=async e=>{e.preventDefault();if(loggingIn)return;setLoggingIn(true);setLoginError('');const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),20000);try{const r=await fetch(`${api}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin}),signal:controller.signal});const body=await readResponse(r);if(typeof body.token!=='string'||!body.token)throw Error('Missing login token');setAdminToken(body.token);setAdmin(true);setPage('Admin Dashboard');setLoginOpen(false);setPin('')}catch(e){setLoginError(e.name==='AbortError'?'Login timed out. Check your connection and try again.':e.message)}finally{clearTimeout(timer);setLoggingIn(false)}}
  const filteredPlayers = data.players.filter((p,i)=>(playerStatus==='ALL'||p.status===playerStatus)&&((p.name+' '+p.role+' '+teamName(data,p.team)).toLowerCase().includes(search.trim().toLowerCase())||String(i+1)===search.trim()))
  const saveTeam = async item=>{if(await update(d=>{const i=d.teams.findIndex(x=>x.id===item.id);if(i<0)d.teams.push(item);else d.teams[i]=item;return d}))setModal(null);}
  const savePlayer = async item=>{if(await update(d=>{const i=d.players.findIndex(x=>x.id===item.id);if(i<0)d.players.push(item);else d.players[i]=item;return d}))setModal(null);}
  const deleteItem = async p=>{if(writeLock.current||!connected)return;p=data.players.find(x=>x.id===p.id);if(!p)return;if(data.auction.active&&data.auction.currentPlayer===p.id){notify('Finish the active auction first');return}const message=p.status==='SOLD'?`Delete ${p.name} permanently? ${money(p.sold)} will be refunded to ${teamName(data,p.team)} and the player removed from the squad. Previous bids remain in history.`:`Delete ${p.name} permanently? This cannot be undone.`;if(!confirm(message))return;writeLock.current=true;setDeleting(p.id);try{const r=await fetch(`${api}/api/players/delete`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${adminToken}`},body:JSON.stringify({id:p.id,revision:data.revision})});const body=await readResponse(r);acceptData(body.data);setModal(null);notify('Player deleted')}catch(e){expireSession(e);notify(e.message||'Delete failed')}finally{writeLock.current=false;setDeleting(null)}}
  const exportRoster=()=>{const cell=x=>'"'+String(x??'').replace(/^[=+@\-\t\r]/,m=>"'"+m).replaceAll('"','""')+'"';const rows=[['Player #','Player','Role','Base price','Status','Team','Sold amount'],...data.players.map((p,i)=>[i+1,p.name,p.role,p.base,p.status,p.team?teamName(data,p.team):'',p.sold||0])];const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='MBDPL-roster.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}

  return <div className={"app auction-site "+(admin?'admin-site':'public-site')}>
    <header className="site-header">
      <div className="header-inner">
        <div className="league-brand"><img src="/logo-screen.webp" alt="MBDPL league logo" width="56" height="56"/><div><strong>MBDPL <span>SEASON 1</span></strong><small>Mira Bhayandar Darji Premier League</small></div></div>
        <div className="header-right">{admin?<><button className="secondary sound-toggle" type="button" disabled={audioBusy} aria-pressed={sound} aria-label={sound?'Sound on':'Enable sound'} title={sound?'Sound on':'Enable sound'} onClick={toggleSound}>{sound?<Volume2 size={18}/>:<VolumeX size={18}/>} <span>{sound?'Sound on':'Enable sound'}</span></button><a className="secondary public-screen-link" href="/?live=1" target="_blank" rel="noopener noreferrer">Public screen <ArrowUpRight size={16}/></a></>:<button className="primary admin-panel-btn" onClick={()=>{setLoginError('');setLoginOpen(true)}}><ShieldCheck size={17}/> Admin Panel</button>}</div>
      </div>
    </header>
    <main className="main">
      <div className="content">
        {admin&&<nav className="desk-nav" aria-label="Admin navigation">{[['Admin Dashboard','Auction desk',Gavel],['Players','Players',Users],['Unsold','Unsold players',RotateCcw],['Teams','Teams',ShieldCheck],['Tournament','Tournament',Trophy]].map(([id,label,Icon])=><button key={id} type="button" className={'secondary '+(page===id?'selected':'')} aria-current={page===id?'page':undefined} onClick={()=>setPage(id)}><Icon size={17}/>{label}</button>)}<button className="secondary" onClick={exportRoster}><Download size={16}/> Export CSV</button>{installPrompt&&<button className="secondary" onClick={install}><Download size={16}/> Install app</button>}<button className="secondary logout-btn" disabled={auctionBusy} onClick={()=>{setAdmin(false);setAdminToken('');setPage('Auction Room');setModal(null);setPhotoView(null)}} ><LogOut size={16}/> Logout</button></nav>}
        {loaded&&admin&&page==='Tournament'&&<TournamentEditor data={data} disabled={!connected} token={adminToken} acceptData={acceptData} notify={notify}/>}
        {loaded&&admin&&page==='Teams'&&<><PageTitle title="Manage teams" desc="Edit team names, owners and view auction purchases."/><TeamGrid data={data} admin={admin} edit={t=>setModal({type:'team',item:t})}/></>}
        {!admin&&<PublicAuction data={data} loaded={loaded} connected={connected} initialError={initialError}/>}
        {loaded&&admin&&page==='Admin Dashboard'&&<AuctionDesk data={data} disabled={!connected||auctionBusy} busy={auctionBusy} onAction={auctionAction} onPlayers={()=>setPage('Players')} onTeams={()=>setPage('Teams')} onUnsold={()=>setPage('Unsold')} onPhoto={setPhotoView}/>}
        {loaded&&admin&&page==='Unsold'&&<UnsoldQueue data={data} disabled={!connected||auctionBusy} onDesk={()=>setPage('Admin Dashboard')} onStart={async id=>{if(await auctionAction('reauction',undefined,undefined,id))setPage('Admin Dashboard')}}/>}
        {loaded&&admin&&page==='Players'&&<><PageTitle title="Player directory" desc="Register, edit and remove players for the auction." action={admin&&<button className="primary small" onClick={()=>setModal({type:'player',item:{id:'p'+uid(),name:'',role:'Batter',team:'',base:3000,sold:0,status:'AVAILABLE'}})}><Plus size={15}/> Add player</button>}/><div className="toolbar"><div className="searchbox"><Search size={16}/><input aria-label="Search registered players" placeholder="Search name, role, team or player #" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="roster-filter"><label htmlFor="roster-status">Status</label><select id="roster-status" value={playerStatus} onChange={e=>setPlayerStatus(e.target.value)}><option value="ALL">All players</option><option value="AVAILABLE">Available</option><option value="SOLD">Sold</option><option value="UNSOLD">Unsold</option></select></div><span className="result-count">{filteredPlayers.length} PLAYERS</span></div>{!filteredPlayers.length&&<p className="empty-note roster-empty">{data.players.length?'No players match these filters.':'No registered players yet. Select Add player to begin.'}</p>}<div className="player-grid">{filteredPlayers.map(p=><div className="player-card" key={p.id}><PlayerPhoto p={p}/><div className="player-info"><small>PLAYER #{data.players.findIndex(x=>x.id===p.id)+1}</small><b>{p.name}</b><small>{p.role} · {teamName(data,p.team)}</small></div><span className={'status '+p.status.toLowerCase()}>{p.status}</span><div className="player-price"><small>{p.status==='SOLD'?'SOLD FOR':'BASE PRICE'}</small><b>{money(p.status==='SOLD'?p.sold:p.base)}</b></div>{admin&&<div className="player-actions"><button className="secondary" disabled={!connected||!!deleting} onClick={()=>setModal({type:'player',item:p})}><Pencil size={15}/> Edit</button><button className="danger-btn" disabled={!connected||!!deleting||(data.auction.active&&data.auction.currentPlayer===p.id)} title={data.auction.active&&data.auction.currentPlayer===p.id?'Finish the active auction first':'Delete '+p.name} onClick={()=>deleteItem(p)}><Trash2 size={15}/> {deleting===p.id?'Deleting…':'Delete player'}</button></div>}</div>)}</div></>}
{!connected&&admin&&<p role="status" className="offline-notice">{loaded?'Connection unavailable. Showing last received records; editing is disabled until reconnected.':'Connecting to league database…'}</p>}

      </div>
      <footer className="site-footer"><span>© Mira Bhayandar Darji Premier League</span><span>Season 1 · Player Auction</span><a href="https://dakshvasaniportfolio.dpdns.org" target="_blank" rel="noopener noreferrer">Made by Daksh Vasani ↗</a></footer>
    </main>
    {loginOpen&&<div className="overlay" onClick={()=>{if(!loggingIn)setLoginOpen(false)}}><form className="login-modal" onSubmit={login} onClick={e=>e.stopPropagation()}><button type="button" className="close" aria-label="Close login" disabled={loggingIn} onClick={()=>setLoginOpen(false)}><X/></button><div className="brand-mark"><ShieldCheck/></div><span className="eyebrow-text">MBDPL ADMIN</span><h2>Welcome back<span className="login-accent">.</span></h2><p>Enter your admin PIN to manage the league.</p><label>Admin PIN<input autoFocus required maxLength={256} disabled={loggingIn} autoComplete="current-password" type="password" value={pin} onChange={e=>setPin(e.target.value)} placeholder="••••"/></label><button disabled={loggingIn||!pin} className="primary full-btn">{loggingIn?'Signing in…':'Continue to admin'} <ArrowUpRight size={15}/></button>{loginError&&<p className="login-error" role="alert">{loginError}</p>}<small className="auth-hint">Server-authenticated access</small></form></div>}
    {modal&&<EditModal modal={modal} data={data} onClose={()=>setModal(null)} onTeam={saveTeam} onPlayer={savePlayer} token={adminToken} onDelete={modal.type==='player'&&data.players.some(p=>p.id===modal.item.id)?()=>deleteItem(modal.item):null} deleteDisabled={!connected||!!deleting||(data.auction.active&&data.auction.currentPlayer===modal.item.id)}/>}
    {photoView&&<div className="overlay photo-overlay" onClick={()=>setPhotoView(null)}><div className="photo-lightbox" onClick={e=>e.stopPropagation()}><button className="close" aria-label="Close photo" onClick={()=>setPhotoView(null)}><X/></button><PlayerPhoto p={photoView} big/><h2>{photoView.name}</h2></div></div>}
    {toast&&<div className="toast" role="status"><Check size={16}/>{toast}</div>}
  </div>
}

function PublicAuction({data,loaded,connected,initialError}){
 const a=data.auction,current=data.players.find(p=>p.id===a.currentPlayer),active=!!(a.active&&current);
 const completed=!a.active&&current&&['SOLD','UNSOLD'].includes(current.status)?current:null;
 const sold=data.players.filter(p=>p.status==='SOLD'),available=data.players.filter(p=>p.status==='AVAILABLE').length;
 const leader=data.teams.find(t=>t.id===a.bidTeam),winner=completed?data.teams.find(t=>t.id===completed.team):null;
 const pending=!loaded;
 return <section className="public-auction-flow" aria-label="Player auction">
   <div className="auction-title"><div><h1>Auction room</h1><p>Season 1 <span> / </span> Official player auction</p></div>{loaded&&<div className={'auction-state '+(active&&connected?'is-live':'')}><span className="state-dot"/>{!connected?'Updates paused':active?'Bidding live':'Auction standby'}</div>}</div>
   <div className="auction-layout stacked-auction"><section className="auction-main panel" aria-label="Live auction">
     <div className="stage-banner"><div><Gavel size={18}/> AUCTION STAGE</div><span>{pending?'SEASON 1':active?(a.reauction?'RE-AUCTION':'ON THE FLOOR'):completed?'LAST RESULT':'AWAITING PLAYER'}</span></div>
     {pending?<div className="auction-empty"><img src="/logo-screen.webp" alt="" className="stage-logo"/><div><h2>The auction floor</h2><p>Follow player bids, confirmed purchases and team purses.</p>{initialError&&<p className="initial-warning" role="status">Auction updates temporarily unavailable. Retrying automatically.</p>}</div></div>:
      active?<div className="stage-body" key={current.id}><div className="auction-player"><div className="stage-portrait"><PlayerPhoto p={current} big/><span className="player-number">PLAYER #{data.players.findIndex(p=>p.id===current.id)+1}</span></div><div className="player-stage-details"><span className="live-tag"><span/> {connected?(a.reauction?'RE-AUCTION LIVE':'BIDDING LIVE'):'LAST KNOWN BID'}</span><h2>{current.name}</h2><p className="stage-role">{current.role}</p><div className="base-price"><small>BASE PRICE</small><strong>{money(current.base)}</strong></div></div></div><div className="bid-amount" key={current.id+'-'+a.currentBid+'-'+a.bidTeam} aria-live="polite"><small>{leader?'CURRENT BID':'OPENING PRICE'}</small><b>{money(a.currentBid)}</b><div className="bid-leader"><small>{leader?'LEADING TEAM':'STATUS'}</small><strong>{leader?<><span className="team-badge mini" style={{'--team':teamColor(leader)}}>{leader.short}</span>{leader.name}</>:'Awaiting first bid'}</strong></div></div></div>:
      completed?<div className={'stage-body sale-result '+(completed.status==='UNSOLD'?'unsold-result':'')} key={completed.id} aria-live="polite"><div className="auction-player"><div className="stage-portrait"><PlayerPhoto p={completed} big/><span className="player-number">PLAYER #{data.players.findIndex(p=>p.id===completed.id)+1}</span></div><div className="player-stage-details"><span className="sold-stamp">{completed.status==='SOLD'?<Trophy size={19}/>:<X size={19}/>} {completed.status}</span><h2>{completed.name}</h2><p className="stage-role">{completed.role}</p></div></div><div className="bid-amount result-amount"><small>{completed.status==='SOLD'?'SOLD FOR':'RESULT'}</small><b className="sale-price">{completed.status==='SOLD'?money(completed.sold):'Unsold'}</b><div className="bid-leader"><small>{winner?'WINNING TEAM':'STATUS'}</small><strong>{winner?<><span className="team-badge mini" style={{'--team':teamColor(winner)}}>{winner.short}</span>{winner.name}</>:'No confirmed sale'}</strong></div></div></div>:
      <div className="auction-empty"><img src="/logo-screen.webp" alt="" className="stage-logo"/><div><h2>Waiting for the next player</h2><p>The auction stage will update when the administrator starts bidding.</p><div className="standby-base"><Gavel size={16}/> Default base price <strong>{money(3000)}</strong></div></div></div>}
     <div className="stage-footer"><span>{loaded&&<span className={'state-dot '+(active&&connected?'live':'')}/>} {pending?'Official player auction':!connected?'Updates paused':active?'Bid updates automatically':'Auction results update automatically'}</span><span>{loaded?sold.length+' sold · '+available+' available':'Season 1'}</span></div>
   </section></div>
   {loaded&&<>
   <section className="panel purse-panel" aria-label="Team purses"><div className="panel-head"><div><h2>Team purse</h2><p>Remaining auction budget</p></div><Wallet size={24}/></div><div className="purse-table-head"><span>TEAM</span><span>PLAYERS</span><span>AVAILABLE PURSE</span></div>{data.teams.map(t=><div className="purse-row" key={t.id}><div className="purse-team"><span className="team-badge mini" style={{'--team':teamColor(t)}}>{t.short}</span><b>{t.name}</b></div><span className="purse-count">{sold.filter(p=>p.team===t.id).length}</span><strong>{money(t.purse)}</strong></div>)}</section>
   <TournamentPublic data={data}/>
   <div className="reference-stats">{[['Registered',data.players.length],['Sold',sold.length],['Available',available],['Total remaining purse',money(data.teams.reduce((n,t)=>n+t.purse,0))]].map(([label,value])=><div className="panel stat-tile" key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
   <section className="panel history-panel"><div className="panel-head"><div><h2>Recent team bids</h2><p>Latest bids first</p></div><Activity size={24}/></div>{a.history.length?<div className="history-list">{a.history.slice(0,12).map((h,i)=><div className={'history-row '+(i===0?'latest-bid':'')} key={h.id||h.at+'-'+h.team+'-'+h.amount+'-'+i}><div><span>{teamName(data,h.team)}</span><small>{h.player} · {new Date(h.at).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}</small></div><b>{money(h.amount)}</b></div>)}</div>:<p className="empty-note">No bids yet.</p>}</section>
   <SoldTracker data={data}/>
   <div className="squad-heading"><h2>Team squads</h2><p>Confirmed player purchases by team</p></div><TeamGrid data={data} admin={false}/>
   </>}
 </section>
}


function TournamentPublic({data}){
 const m=data.manOfMatch||{}, player=data.players.find(p=>p.id===m.playerId);
 const teams=[...data.teams].sort((a,b)=>(Number(b.points)||0)-(Number(a.points)||0)||(Number(b.nrr)||0)-(Number(a.nrr)||0));
 return <section className="tournament-showcase">
  <section className="panel match-award"><div className="section-kicker">THE SPOTLIGHT</div><div className="award-heading"><Trophy size={22}/><h2>Man of the Match</h2></div>{player?<div className="award-player"><PlayerPhoto p={player} big/><div><h3>{player.name}</h3><p>{player.role}{player.team?' · '+teamName(data,player.team):''}</p>{m.note&&<p>{m.note}</p>}</div></div>:<p className="empty-note">The next award will appear here.</p>}</section>
  <section className="panel standings"><div className="section-kicker">SEASON 1</div><h2>Points table</h2><div className="standings-scroll"><table><thead><tr><th>Team</th><th>P</th><th>W</th><th>L</th><th>NRR</th><th>PTS</th></tr></thead><tbody>{teams.map(t=><tr key={t.id}><th scope="row">{t.name}</th><td>{t.played||0}</td><td>{t.won||0}</td><td>{t.lost||0}</td><td>{t.nrr||'0.00'}</td><td><strong>{t.points||0}</strong></td></tr>)}</tbody></table></div><small>P played · W won · L lost · NRR net run rate</small></section>
 </section>
}
function TournamentEditor({data,disabled,token,acceptData,notify}){
 const [rows,setRows]=useState(()=>data.teams.map(t=>({id:t.id,played:t.played||0,won:t.won||0,lost:t.lost||0,points:t.points||0,nrr:String(t.nrr||'0.00')})));
 const [award,setAward]=useState(()=>({playerId:data.manOfMatch?.playerId||'',note:data.manOfMatch?.note||''}));
 const [busy,setBusy]=useState(false);
 async function save(e){e.preventDefault();if(busy)return;setBusy(true);try{const r=await fetch(api+'/api/tournament',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({revision:data.revision,standings:rows,manOfMatch:award})});const result=await readResponse(r);acceptData(result.data);notify('Tournament details saved')}catch(err){notify(err.message)}finally{setBusy(false)}}
 const fields=[['played','Played'],['won','Won'],['lost','Lost'],['nrr','Net run rate'],['points','Points']];
 return <section className="tournament-editor"><PageTitle title="Tournament" desc="Update the points table and Man of the Match."/><form onSubmit={save}>
 <section className="panel editor-award"><h2>Man of the Match</h2><label>Player<select value={award.playerId} onChange={e=>setAward({...award,playerId:e.target.value})}><option value="">No award selected</option>{data.players.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Match details or performance<input value={award.note} maxLength={180} placeholder="e.g. 45 runs and 2 wickets" onChange={e=>setAward({...award,note:e.target.value})}/></label></section>
 <section className="panel editor-standings"><h2>Points table</h2><p>Enter each team's current results.</p>{rows.map((row,i)=><fieldset key={row.id}><legend>{teamName(data,row.id)}</legend><div className="points-inputs">{fields.map(([key,label])=><label key={key}>{label}<input type={key==='nrr'?'text':'number'} inputMode={key==='nrr'?'decimal':'numeric'} min={key==='nrr'?undefined:0} step={key==='nrr'?undefined:1} required value={row[key]} onChange={e=>setRows(old=>old.map((r,j)=>j===i?{...r,[key]:key==='nrr'?e.target.value:e.target.value===''?'':Number(e.target.value)}:r))}/></label>)}</div></fieldset>)}</section>
 <button className="primary tournament-save" disabled={disabled||busy}>{busy?'Saving…':'Save tournament updates'}</button></form></section>
}
function PageTitle({kicker,title,desc,action}){return <div className="page-title"><div>{kicker&&<span className="eyebrow-text">{kicker}</span>}<h1>{title}</h1><p>{desc}</p></div>{action}</div>}
function EditModal({modal,data,onClose,onTeam,onPlayer,token,onDelete,deleteDisabled}){
 const item=modal.item; const [form,setForm]=useState({...item})
 const [uploading,setUploading]=useState(false); const [uploadError,setUploadError]=useState(''); const [saving,setSaving]=useState(false);const [photoWarning,setPhotoWarning]=useState(false);const [photoVersion,setPhotoVersion]=useState(0);const busy=uploading||saving;const close=()=>{if(!busy)onClose()};
 const upload=async file=>{if(!file||busy)return;setUploading(true);setUploadError('');setPhotoWarning(false);let url;try{if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15000000)throw Error('Choose a JPG, PNG or WebP under 15 MB');url=URL.createObjectURL(file);const img=new Image();img.src=url;await img.decode();const canvas=document.createElement('canvas');const scale=Math.min(1,800/Math.max(img.width,img.height));canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);let image;for(const quality of [.82,.65,.45,.25]){image=canvas.toDataURL('image/webp',quality);if(image.startsWith('data:image/webp;')&&image.length<266000)break;}if(!image.startsWith('data:image/webp;')||image.length>=266000)throw Error('Cannot compress photo; try a smaller image');const r=await fetch(`${api}/api/photos`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({image})});const body=await readResponse(r);if(typeof body.photoUrl!=='string'||!/^\/api\/photos\/[a-f0-9]{64}$/.test(body.photoUrl))throw Error('Invalid photo response. Please retry.');const check=await fetch(api+body.photoUrl,{cache:'no-store'});if(!check.ok||!check.headers.get('content-type')?.startsWith('image/'))throw Error('Photo uploaded but could not be retrieved. Please retry the upload.');setPhotoWarning(false);setPhotoVersion(v=>v+1);setForm(f=>({...f,photoUrl:body.photoUrl}));}catch(e){setUploadError(e.message)}finally{if(url)URL.revokeObjectURL(url);setUploading(false)}};
 const change=(k,v)=>setForm(f=>({...f,[k]:v}))
 const field=(label,key,type='text',opts=null)=><label>{label}{opts?<select value={form[key]||''} onChange={e=>change(key,e.target.value)}>{opts.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:<input required={!['result','owner'].includes(key)} type={type} value={form[key]??''} onChange={e=>change(key,type==='number'?Number(e.target.value):e.target.value)}/>}</label>
 const submit=async e=>{e.preventDefault();if(busy||uploadError)return;setSaving(true);try{if(modal.type==='team')await onTeam(form);if(modal.type==='player')await onPlayer(form)}finally{setSaving(false)}}
 return <div className="overlay" onClick={close}><form className="edit-modal" onSubmit={submit} onClick={e=>e.stopPropagation()}><button type="button" className="close" aria-label="Close editor" disabled={busy} onClick={close}><X/></button><span className="eyebrow-text">PLAYER / TEAM EDITOR</span><h2>{item.id&&modal.type==='team'?'Edit team':item.name&&modal.type==='player'?'Edit player':'Add '+modal.type}</h2><div className="form-grid">
 {modal.type==='team'&&<>{field('Team name','name')}{field('Short code','short')}{field('Team owner','owner')}{field('Accent colour','color')}</>}
 {modal.type==='player'&&<><label className="full">Player photo<input type="file" disabled={busy} accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files[0];e.target.value='';upload(file)}}/>{form.photoUrl&&<><PlayerPhoto key={photoVersion} p={form} onMissing={()=>setPhotoWarning(true)}/><button type="button" disabled={busy} onClick={()=>{setForm(f=>({...f,photoUrl:""}));setUploadError('');setPhotoWarning(false)}}>Remove photo</button></>}<small role="status">{uploading?'Uploading and checking photo…':uploadError|| (photoWarning?'Existing photo unavailable. Replace it or remove it.':form.photoUrl?'Photo selected':'No photo selected')}</small>{uploadError&&<button type="button" disabled={busy} onClick={()=>setUploadError('')}>Keep previous photo / continue without new photo</button>}</label>{field('Player name','name')}{field('Base price (₹)','base','number')}{field('Role','role','text',['Batter','Bowler','All-rounder','Wicketkeeper'].map(x=>({value:x,label:x})))}</>}
 </div><button disabled={busy||!!uploadError} className="primary full-btn">{saving?'Saving…':'Save changes'} <Check size={15}/></button>{onDelete&&<button type="button" className="danger-btn full-btn" disabled={busy||deleteDisabled} onClick={onDelete}><Trash2 size={16}/> Delete player</button>}</form></div>
}
function PlayerPhoto({p,big,onMissing}){const url=p.photoUrl||'';const [failed,setFailed]=useState(null);const initials=(p.name||'?').trim().split(/\s+/).map(x=>x[0]).join('').slice(0,2)||'?';return <div className={"player-avatar "+(big?"big":"")}>{url&&failed!==url?<img key={url} src={url.startsWith("/api/")?api+url:url} alt={p.name} loading={big?"eager":"lazy"} decoding="async" onError={()=>{setFailed(url);onMissing?.()}}/>:initials}</div>}

function AuctionDesk({data,disabled,busy,onAction,onPlayers,onTeams,onUnsold,onPhoto}){
 const [query,setQuery]=useState(''),[playerId,setPlayerId]=useState('');
 const a=data.auction,current=data.players.find(p=>p.id===a.currentPlayer),active=Boolean(a.active&&current),available=availablePlayers(data.players),matches=availablePlayers(data.players,query),selected=matches.find(p=>p.id===playerId),winner=data.teams.find(t=>t.id===a.bidTeam);
 const start=async id=>{if(await onAction('next',undefined,undefined,id)){setPlayerId('');setQuery('')}};
 const end=async sold=>{if(!active)return;if(confirm(sold?`Sell ${current.name} to ${winner?.name} for ${money(a.currentBid)}?`:`Mark ${current.name} as unsold?${winner?' This will discard the current winning bid.':''}`))await onAction(sold?'sold':'unsold')};
 const unsold=unsoldPlayers(data.players);
 const counts=[['Registered',data.players.length],['Available',available.length],['Sold',data.players.filter(p=>p.status==='SOLD').length],['Unsold',data.players.filter(p=>p.status==='UNSOLD').length]];
 return <section className="auction-desk operator-desk">
  <div className="operator-title">
    <div><h1>Auction desk</h1><p>Control the live auction from one screen.</p></div>
    <div className="operator-counts" aria-label="Auction statistics">{counts.map(([label,n])=><div key={label}><small>{label}</small><strong>{n}</strong></div>)}</div>
  </div>
  <section className="operator-stage" aria-label="Current player">
    {active?<><div className="operator-stage-person"><button className="photo-button" type="button" aria-label="Full screen player photo" onClick={()=>onPhoto(current)}><PlayerPhoto p={current} big/></button><div className="operator-person-info"><div className="operator-stage-status"><span className="state-dot"/> {disabled&&!busy?'UPDATES PAUSED':a.reauction?'RE-AUCTION':'ON THE AUCTION FLOOR'} <span>· #{data.players.findIndex(p=>p.id===current.id)+1}</span></div><h2>{current.name}</h2><p>{current.role} <span>·</span> Base {money(current.base)}</p>{winner?<small>Confirm the result before changing player.</small>:<button className="operator-change" disabled={disabled} onClick={()=>{if(confirm(a.reauction?'Return this player to the unsold list?':'Return this player to the available list?'))onAction('clear')}}>Change player</button>}</div></div>
      <div className="operator-stage-bid" aria-live="polite"><small>{winner?'CURRENT BID':'OPENING PRICE'}</small><strong>{money(a.currentBid)}</strong></div>
      <div className="operator-stage-leader"><small>{winner?'LEADING TEAM':'BIDDING STATUS'}</small><strong>{winner?<><span className="team-badge mini" style={{'--team':teamColor(winner)}}>{winner.short}</span>{winner.name}</>:'Awaiting first bid'}</strong>{busy&&<small role="status">Saving change…</small>}</div></>:
     <><div className="operator-stage-person"><div className="operator-ready-icon"><Gavel size={34}/></div><div className="operator-person-info"><small className="operator-stage-status">AUCTION STAGE</small><h2>Ready for the next player</h2><p>{!available.length&&unsold.length?'First round complete. Select an unsold player for re-auction.':'Select an available player to open bidding.'}</p></div></div><div className="operator-stage-bid"><small>PLAYERS AVAILABLE</small><strong>{available.length}</strong></div><div className="operator-stage-leader"><small>{current?'LAST RESULT':'STATUS'}</small><strong>{current?current.name:'No active player'}</strong><p>{current?current.status==='SOLD'?`Sold · ${teamName(data,current.team)} · ${money(current.sold)}`:current.status:'Choose from the player roster below'}</p></div></>}
  </section>
  <div className={'operator-grid '+(active?'operator-active':'operator-idle')}>
   <div className="operator-work">
   {active?<DeskBid key={current.id} data={data} disabled={disabled} onBid={(team,amount)=>onAction('bid',team,amount)}/>:
    <section className="panel operator-pick"><div className="operator-panel-head"><div><h2>1. Select player</h2><p>Search the roster or start the next available player.</p></div><span className="operator-tag">{available.length} available</span></div>
      <div className="operator-pick-fields"><label>Find available player<input value={query} placeholder="Search name or player number" onChange={e=>{setQuery(e.target.value);setPlayerId('')}}/></label><label>Choose player<select value={selected?.id||''} onChange={e=>setPlayerId(e.target.value)} disabled={disabled||!matches.length}><option value="">{matches.length?'Select a player':'No matching available players'}</option>{matches.map(p=><option key={p.id} value={p.id}>#{p.number} · {p.name} — {money(p.base)}</option>)}</select></label></div>
      {selected?<div className="operator-chosen"><PlayerPhoto p={selected}/><div><strong>{selected.name}</strong><small>{selected.role} · Base {money(selected.base)}</small></div></div>:<p className="operator-pick-hint">Only available players can be brought to the stage.</p>}
      <div className="operator-pick-actions"><button className="primary" disabled={disabled||!selected} onClick={()=>start(selected.id)}>Start selected player <ArrowRight size={16}/></button><button className="secondary" disabled={disabled||!available.length} onClick={()=>start(undefined)}>Start next available</button></div>
      {!available.length&&unsold.length>0&&<button className="primary operator-manage reauction-link" onClick={onUnsold}><RotateCcw size={16}/> Re-auction unsold players ({unsold.length}) <ArrowRight size={16}/></button>}
      {!available.length&&<button className="secondary operator-manage" onClick={onPlayers}><Users size={16}/> Manage player roster</button>}
    </section>}
    {!active&&<section className="panel operator-locked"><div className="operator-ready-icon"><Gavel size={24}/></div><div><h2>2. Record bids</h2><p>Start a player to enable team bidding, custom amounts and sale controls.</p></div></section>}
   </div>
   <aside className="operator-aside">
    {active?<section className="panel operator-result"><div className="operator-panel-head"><h2>3. Confirm result</h2><Trophy size={20}/></div>
      <div className={'operator-result-summary '+(winner?'has-winner':'')}><small>{winner?'WINNING BID':'NO CONFIRMED BID'}</small><strong>{winner?money(a.currentBid):'—'}</strong><p>{winner?winner.name:'Record a bid before selling.'}</p>{winner&&<span>Remaining after sale: {money(winner.purse-a.currentBid)}</span>}</div>
      <button className="primary sold-btn full-btn" disabled={disabled||!winner||winner.purse<a.currentBid} onClick={()=>end(true)}><Check size={19}/> Sell{winner?` · ${money(a.currentBid)}`:''}</button>
      <button className="secondary full-btn operator-unsold" disabled={disabled} onClick={()=>end(false)}><X size={18}/> Mark unsold</button>
      <p className="operator-confirm-hint">A confirmation is required before changing the result.</p>
    </section>:<section className="panel operator-budgets"><div className="operator-panel-head"><h2>Team budgets</h2><Wallet size={20}/></div>{data.teams.map(t=><div className="operator-budget-row" key={t.id}><span className="team-badge mini" style={{'--team':teamColor(t)}}>{t.short}</span><div><b>{t.name}</b><small>{data.players.filter(p=>p.team===t.id).length} players</small></div><strong>{money(t.purse)}</strong></div>)}</section>}
    <section className="panel operator-history"><div className="operator-panel-head"><h2>Recent bids</h2><Activity size={20}/></div>{a.history.slice(0,5).map((h,i)=><div className={'desk-budget '+(!i?'operator-latest':'')} key={h.id||i}><div><b>{teamName(data,h.team)}</b><small>{h.player}</small></div><strong>{money(h.amount)}</strong></div>)}{!a.history.length&&<p className="empty-note">No bids yet.</p>}</section>
   </aside>
  </div>
  <details className="panel operator-settings"><summary><span>Manage auction &amp; reset</span><ChevronDown size={18}/></summary><div className="desk-buttons"><button className="secondary" onClick={onPlayers}>Manage players</button><button className="secondary" onClick={onTeams}>Manage teams</button><button className="secondary" onClick={onUnsold}>Unsold players</button><button className="danger-btn" disabled={disabled||active} onClick={()=>{if(prompt('This removes ALL auction results and bid history and resets each team purse to ₹100,000. Type RESET to confirm.')==='RESET')onAction('reset')}}>Reset entire auction</button></div></details>
 </section>
}
function UnsoldQueue({data,disabled,onDesk,onStart}){
 const [query,setQuery]=useState('');
 const all=unsoldPlayers(data.players),matches=unsoldPlayers(data.players,query),remaining=availablePlayers(data.players).length;
 const ready=canReauction(data);
 const active=data.auction.active;
 return <section className="unsold-queue">
   <PageTitle title="Unsold players" desc="Give unsold players another chance after the first auction round." action={<button className="secondary" onClick={onDesk}><Gavel size={16}/> Auction desk</button>}/>
   <div className={'panel reauction-summary '+(ready?'reauction-ready':'')}>
     <div className="reauction-symbol"><RotateCcw size={26}/></div>
     <div><h2>{active?'Auction in progress':remaining?'First round in progress':all.length?'Ready for re-auction':'No unsold players'}</h2><p>{active?'Finish the current player before starting another auction.':remaining?`Finish the remaining ${remaining} available player${remaining===1?'':'s'} first. The unsold list is saved automatically.`:all.length?'Select any unsold player to reopen bidding at their base price. Existing sales and team purses stay unchanged.':'Players marked unsold will appear here automatically.'}</p></div>
     <div className="reauction-total"><strong>{all.length}</strong><small>Unsold players</small></div>
   </div>
   <div className="toolbar"><div className="searchbox"><Search size={16}/><input aria-label="Search unsold players" placeholder="Search name or player number" value={query} onChange={e=>setQuery(e.target.value)}/></div><span className="result-count">{matches.length} PLAYERS</span></div>
   <div className="panel reauction-list" aria-label="Unsold player list">
      {matches.length?matches.map(p=>{
        const onStage=active&&data.auction.currentPlayer===p.id;
        return <article className="reauction-row" key={p.id}>
          <PlayerPhoto p={p}/>
          <div className="reauction-player"><small>PLAYER #{p.number}</small><h3>{p.name}</h3><span>{p.role}</span></div>
          <div className="reauction-price"><small>BASE PRICE</small><strong>{money(p.base||3000)}</strong></div>
          <button type="button" className="primary" disabled={disabled||!ready} aria-label={onStage?`${p.name} on stage`:`Re-auction ${p.name}`} onClick={()=>onStart(p.id)}><RotateCcw size={16}/> {onStage?'On stage':'Re-auction'}</button>
        </article>
      }):<p className="empty-note">{all.length?'No unsold players match this search.':'No players have been marked unsold.'}</p>}
   </div>
 </section>
}

function DeskBid({data,disabled,onBid}){
 const [teamId,setTeamId]=useState(''),[custom,setCustom]=useState('');
 const a=data.auction,team=data.teams.find(t=>t.id===teamId),amount=custom===''?NaN:Number(custom),valid=validBid(a,team,amount);
 return <form className="panel operator-bid desk-bid" onSubmit={async e=>{e.preventDefault();if(!disabled&&valid&&await onBid(teamId,amount)){setTeamId('');setCustom('')}}}>
   <div className="operator-panel-head"><div><h2>2. Record a bid</h2><p>Select a team, set the total, and confirm.</p></div><span className="operator-tag">Min. {money(minimumBid(a))}</span></div>
   <div className="operator-bid-grid">
    <div className="operator-team-column"><div className="operator-list-label"><span>CHOOSE TEAM</span><span>REMAINING PURSE</span></div><div className="desk-team-options" role="group" aria-label="Choose bidding team">{data.teams.map(t=><button key={t.id} type="button" className={'desk-team-option '+(teamId===t.id?'selected':'')} aria-pressed={teamId===t.id} disabled={disabled||t.purse<minimumBid(a)} onClick={()=>{setTeamId(t.id);setCustom(suggestedBid(a,t))}}><span className="team-badge mini" style={{'--team':teamColor(t)}}>{t.short}</span><span className="operator-team-name"><b>{t.name}</b>{a.bidTeam===t.id&&<small>Currently leading</small>}</span><span className="operator-team-purse">{money(t.purse)}</span><span className="operator-radio">{teamId===t.id&&<Check size={15} aria-hidden="true"/>}</span></button>)}</div></div>
    <div className="operator-amount-column">
      <div className="operator-selection"><small>BIDDING TEAM</small><strong>{team?team.name:'Select a team'}</strong></div>
      <label>Total bid amount (₹)<input type="number" inputMode="numeric" min={minimumBid(a)} max={team?.purse} step="1" required disabled={disabled||!team} value={custom} onChange={e=>setCustom(e.target.value)} placeholder={String(minimumBid(a))}/></label>
      <div className="desk-quick" aria-label="Quick bid increments">{QUICK_BID_STEPS.map(step=>{const total=quickBidTotal(a,step);return <button type="button" key={step} className="secondary" disabled={disabled||!team||total>team.purse} onClick={()=>setCustom(String(total))}>{`+${money(step)}`}</button>})}</div>
      <p className="bid-preview">{team?valid?`Purse after sale: ${money(team.purse-amount)}`:`Enter ${money(minimumBid(a))} to ${money(team.purse)}.`:'Choose a team to enable bidding.'}</p>
      <button className="primary full-btn operator-submit" disabled={disabled||!valid}>{valid?`Confirm bid · ${money(amount)}`:'Confirm bid'} <ArrowRight size={16}/></button>
    </div>
   </div>
 </form>
}
function TeamGrid({data,admin,edit}){
 const squads=new Map(data.teams.map(t=>[t.id,[]]));
 for(const p of data.players)if(squads.has(p.team))squads.get(p.team).push(p);
 return <section className="team-grid team-list squad-directory" aria-label="Team squads">
  <div className="squad-directory-summary"><span><ShieldCheck size={17}/> {data.teams.length} teams</span><span><Users size={17}/> {Array.from(squads.values()).reduce((n,players)=>n+players.length,0)} squad players</span></div>
  {data.teams.map(t=>{
   const players=squads.get(t.id),color=teamColor(t);
   const spent=players.filter(p=>p.status==='SOLD').reduce((n,p)=>n+Number(p.sold||0),0),remaining=Number(t.purse||0),total=remaining+spent;
   const used=total>0?Math.min(100,Math.max(0,spent/total*100)):0;
   return <article className="team-card team-list-row squad-entry" key={t.id} style={{'--team':color}}>
    <header className={"squad-entry-head"+(admin?" has-edit":"")}>
     <div className="squad-identity"><div className="squad-monogram"><b>{t.short}</b></div><div className="squad-name"><h3>{t.name}</h3>{t.owner&&<p>{t.owner}</p>}</div></div>
     <div className="squad-metrics"><div><small><Users size={14}/> Players</small><strong>{players.length}</strong></div><div><small>Spent</small><strong>{money(spent)}</strong></div><div className="squad-remaining"><small>Remaining purse</small><strong>{money(remaining)}</strong></div></div>
     {admin&&<button type="button" className="secondary squad-edit" onClick={()=>edit(t)}><Pencil size={15}/> Edit team</button>}
    </header>
    <div className="squad-budget"><div className="squad-budget-label"><span>Budget used · {Math.round(used)}%</span><span>Total purse: {money(total)}</span></div><div className="squad-budget-track" role="progressbar" aria-label={`${t.name} budget used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used)}><span style={{width:`${used}%`}}/></div></div>
    <div className="squad-roster"><div className="squad-roster-heading"><span>PLAYER SQUAD</span><span>AUCTION PRICE</span></div>
    {players.length?<ol className="squad-roster-list">{players.map((p,j)=><li key={p.id}><span className="squad-player-index">{String(j+1).padStart(2,'0')}</span><PlayerPhoto p={p}/><div className="squad-player-name"><strong>{p.name}</strong><small>{p.role}</small></div><b className="squad-player-price">{p.status==='SOLD'?money(p.sold):'—'}</b></li>)}</ol>:<p className="squad-empty"><Users size={18}/> No players acquired yet</p>}
    </div>
   </article>
  })}
 </section>
}

function SoldTracker({data}){
 const sold=data.players.filter(p=>p.status==='SOLD');const events=data.auction.events||[];const ranks=new Map(events.filter(e=>e.type==='sold').map((e,i)=>[e.playerId,i]));sold.sort((a,b)=>(ranks.get(b.id)??-1)-(ranks.get(a.id)??-1));
 return <section className="panel sold-tracker"><div className="panel-head"><div><h2>Sold players</h2><p>Confirmed purchases · {sold.length} sold</p></div><Trophy size={21}/></div>{sold.length?<div className="sold-grid">{sold.map(p=><article key={p.id}><PlayerPhoto p={p}/><div><b>{p.name}</b><small>{teamName(data,p.team)}</small><strong>{money(p.sold)}</strong></div></article>)}</div>:<p className="empty-note">No players sold yet.</p>}</section>
}
