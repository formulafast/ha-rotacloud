import {STATUS,COLUMNS,attendanceColumns,planningColumns,subscribeTick,defaultEntry,integrations,statesFor,stateSignature,joinGroup,refreshData,registerCard,editorFor,matchesStatus,SICKNESS,recordSickness} from './staff-shared.js?v=0.8.2';
/* Dashboard: cached HA state. API work happens only via explicit user actions. */
class FFStaffLive extends HTMLElement {
 constructor(){super();this.attachShadow({mode:'open'});this.filter='all';this.refreshing=false;this.error='';}
 setConfig(config){
  this.retiredAll=config.status==='all';
  if(config.status==='all')config={...config,status:'here'};
  if(config.status&&!STATUS[config.status])throw new Error('Choose a valid RotaCloud status.');
  if(config.table_type&&!['live','leave','availability','yesterday'].includes(config.table_type))throw new Error('Choose a valid table.');
  if(config.columns&&(!Array.isArray(config.columns)||!config.columns.length||config.columns.some(x=>!COLUMNS[x])))throw new Error('Choose at least one valid column.');
  if(config.color&&!/^#[0-9a-f]{6}$/i.test(config.color))throw new Error('Use a six-digit hex colour.');
  this.group?.leave();this.group=null;this.groupKey=null;this.config={...config};this.filter=config.filter||'all';this.signature=null;this.shadowRoot.replaceChildren();this.render();
 }
 entry(){return this.config?.entry_id||defaultEntry(this._hass);}
 related(){const entry=this.entry();if(!entry&&integrations(this._hass).length>1)return [];return statesFor(this._hass,entry);}
 bindGroup(){const name=this.config?.use_group===false?'':(this.config?.group??(this.cardKind?'attendance':'')),key=JSON.stringify([this.entry(),name]);if(!this.isConnected||key===this.groupKey)return;this.group?.leave();this.group=joinGroup(this,this.entry(),name,()=>{this.filter=this.group.filter||this.config?.filter||'all';this.render();});this.groupKey=key;if(this.group?.filter)this.filter=this.group.filter;}
 selectFilter(value){this.filter=value;if(this.group)this.group.select(value);else this.render();}
 getGridOptions(){return {columns:this.cardKind==='status'?3:12,rows:this.cardKind==='status'?2:'auto',min_columns:this.cardKind==='status'?2:6,min_rows:this.cardKind==='status'?2:1};}
 set hass(value){this._hass=value;const signature=stateSignature(value,this.entry(),this.cardKind==='status'?(this.config?.status||'here'):null);if(signature!==this.signature){this.signature=signature;this.render();}}
 connectedCallback(){this.render();if(this.cardKind!=='status')this.untick=subscribeTick(()=>this.render());}
 disconnectedCallback(){this.untick?.();this.untick=null;this.group?.leave();this.group=null;this.groupKey=null;}
 getCardSize(){return 10;}
 add(tag,text,parent,cls){const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;parent.append(node);return node;}
 meta(){return STATUS;}
 icon(kind,parent){const paths={all:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-3.87M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',here:'M4 12l5 5L20 6',break:'M3 8h14v7a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8ZM17 8h2a3 3 0 1 1 0 6h-2M6 2v3M10 2v3M14 2v3',leaving:'M12 8v4l3 2M21 12a9 9 0 1 1-3-6.7M18 2v5h5',due:'M5 3h14M5 21h14M7 3v4l10 10v4M17 3v4L7 17v4',late:'M12 9v4M12 17h.01M10.3 3.7 2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.7a2 2 0 0 0-3.4 0',gone:'M9 3H4v18h5M10 12h12M18 8l4 4-4 4',on_leave:'M4 5h16v16H4ZM8 2v6M16 2v6M4 10h16M9 14h6M9 17h6',available:'M4 5h16v16H4ZM8 2v6M16 2v6M4 10h16M8 16l3 3 6-6',sickness:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',refresh:'M20 7v5h-5M20 12a8 8 0 1 0-2 5'};
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');for(const [key,value]of Object.entries({viewBox:'0 0 24 24','aria-hidden':'true',class:'icon',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round'}))svg.setAttribute(key,value);const p=document.createElementNS(ns,'path');p.setAttribute('d',paths[kind]||paths.due);svg.append(p);parent.append(svg);return svg;}
 shell(){if(this.shadowRoot.querySelector('main'))return;
  this.shadowRoot.innerHTML=`<style>
:host([hidden]){display:none!important}:host([data-card-kind=status]){height:100%;min-width:0}:host{display:block;color:var(--primary-text-color,#fff);font-family:Nunito,Arial,sans-serif}*{box-sizing:border-box}main{padding:clamp(12px,2vw,28px)}header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:20px}h2,h3{font-family:Montserrat,Arial,sans-serif;font-style:italic;text-transform:uppercase;margin:0}h2{font-size:25px}h3{font-size:16px;margin:24px 0 12px}.counts{display:grid;grid-template-columns:repeat(auto-fit,minmax(108px,1fr));gap:9px;margin:12px 0 22px}button{font:inherit;color:inherit;background:var(--card-background-color,#252525);border:2px solid transparent;box-shadow:0 0 0 1px var(--divider-color,#444);border-radius:12px;padding:12px 6px;cursor:pointer;touch-action:manipulation}button.selected{border-color:#ff6600;box-shadow:none}button:focus-visible{outline:3px solid #ff6600;outline-offset:3px}button:disabled{opacity:.55;cursor:wait}button strong{display:block;font-size:27px;font-variant-numeric:tabular-nums}button small{display:block;font-size:12px}.refresh{display:flex;align-items:center;gap:7px;padding:9px 14px;min-height:43px}.icon{width:21px;height:21px;vertical-align:middle;flex:none}.counts .icon{display:block;margin:0 auto 5px}.scroll{overflow:auto;border:1px solid var(--divider-color,#444);border-radius:12px;background:var(--card-background-color,#252525)}table{color:inherit;border-collapse:collapse;width:100%;min-width:960px;font-variant-numeric:tabular-nums}th,td{padding:14px 12px;text-align:left;border-bottom:1px solid var(--divider-color,#444);white-space:nowrap}th{font-size:12px;color:var(--secondary-text-color,#aaa);text-transform:uppercase}td{font-size:14px}.status-action{box-shadow:none}.status-action:focus-visible{outline:3px solid #ff6600;outline-offset:3px}dialog{max-width:min(440px,calc(100vw - 32px));background:var(--card-background-color,#252525);color:inherit;border:1px solid var(--divider-color,#555);border-radius:14px;padding:22px;font:inherit}dialog::backdrop{background:#0009}dialog h3{margin:0 0 16px}dialog p{line-height:1.5;white-space:normal}.dialog-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:20px}.dialog-actions button{padding:10px 14px}.dialog-confirm{background:#f5b827;color:#121212}.notice{font-size:14px;color:#80d5aa;margin:0 0 12px}.attendance th:not(:first-child),.attendance td:not(:first-child){text-align:center}tbody tr:last-child td{border-bottom:0}tfoot td{text-align:right!important;font-size:12px;color:var(--secondary-text-color,#aaa);padding:10px 12px;border-bottom:0;border-top:1px solid var(--divider-color,#444)}.planning table{min-width:420px}.planning td:nth-child(2),.planning th:nth-child(2){text-align:center}.pill{display:inline-flex;align-items:center;justify-content:center;gap:5px;border-radius:999px;line-height:1.35;font-size:12px;font-weight:800;padding:5px 10px;border:1px solid transparent}.pill .icon{width:15px;height:15px}.timing{margin-left:8px}.actual{display:inline-flex;align-items:center}.duration{position:relative;padding-left:38px;padding-right:38px}.finish{position:absolute;right:12px;top:50%;transform:translateY(-50%);font-size:19px}.warning{display:inline-flex;color:#eab308;margin-left:8px;vertical-align:middle}.warning .icon{width:17px;height:17px}.standalone{padding:12px}.standalone.status-card{padding:1px;height:100%}.standalone.status-card .counts{margin:0;display:block;height:100%}.standalone.status-card .counts button{width:100%;height:100%;min-height:100px}.standalone header{margin-bottom:12px}.standalone h2{font-size:20px}.msg,.error{font-size:14px;color:var(--secondary-text-color,#aaa);padding:12px 0}.error{color:#fca5a5}[hidden]{display:none!important}
</style><main><header><h2>Dashboard</h2><button type="button" class="refresh"></button></header><div class="error" role="status" hidden></div><div class="counts"></div><section class="primary"></section><section class="planning"></section><section class="previous"></section></main>`;
  const refresh=this.shadowRoot.querySelector('.refresh');this.icon('refresh',refresh);this.add('span','Refresh',refresh);refresh.addEventListener('click',()=>void this.refresh());
  const grid=this.shadowRoot.querySelector('.counts');const items=this.cardKind==='status'?Object.entries(this.meta()).filter(([key])=>key===(this.config?.status||'here')):[];for(const [key,[label,color]]of items){const b=this.add('button',null,grid);b.type='button';b.dataset.filter=key;b.setAttribute('aria-label','Filter: '+label);this.icon(key,b).style.color=color;this.add('strong','—',b);this.add('small',key==='all'?'Clocked in / show all':label,b);b.addEventListener('click',()=>this.cardKind==='status'?this.tapStatus():this.selectFilter(key));}
 }
 async refresh(){if(this.refreshing)return;const id=this.config?.entry_id||this.present?.attributes.config_entry_id;if(!id){this.error='Update the integration to enable refresh.';this.render();return;}this.refreshing=true;this.error='';this.render();try{const result=await refreshData(this._hass,id);if(result.planning_available===false)this.error='Attendance refreshed; leave and availability are unavailable.';}catch(err){this.error=err?.code==='refresh_error'?err.message:'Unable to refresh attendance. Please try later.';}finally{this.refreshing=false;if(this.isConnected)this.render();}}
 sicknessPill(parent,label=SICKNESS[0]){const pill=this.add('span',null,parent,'pill sickness');this.paint(pill,SICKNESS[1]);this.icon('sickness',pill);this.add('span',label,pill);return pill;}
 paint(node,color){node.style.color=color;if(color.startsWith('#')){node.style.backgroundColor=color+'20';node.style.borderColor=color+'35';}else{node.style.backgroundColor=color.replace('rgb(','rgba(').replace(')',', .12)');node.style.borderColor=color.replace('rgb(','rgba(').replace(')',', .22)');}}
 timing(cell,seconds,kind,settings){if(!Number.isFinite(seconds)||seconds===0)return;const direction=seconds>0?'late':'early',option=settings?.[kind+'_'+direction]||{},threshold=Number(option.minutes??0);if(Math.abs(seconds)<=Math.max(0,Number.isFinite(threshold)?threshold:0)*60)return;const fallback=direction==='late'?[239,68,68]:[234,179,8],rgb=Array.isArray(option.color)&&option.color.length===3&&option.color.every(x=>Number.isInteger(x)&&x>=0&&x<=255)?option.color:fallback,m=Math.abs(seconds)/60,pill=this.add('span',(m<1?'<1':Math.round(m))+'m '+direction,cell,'pill timing');this.paint(pill,'rgb('+rgb.join(',')+')');pill.title=kind.replaceAll('_',' ')+' '+direction;}
 attendanceTable(section,rows,previous=false){section.replaceChildren();if(previous)this.add('h3','Still Clocked In From Yesterday',section);const scroll=this.add('div',null,section,'scroll'),table=this.add('table',null,scroll,'attendance'),head=this.add('tr',null,this.add('thead',null,table));for(const h of ['Staff','Status','Scheduled','Clock-in','Clock-out','Breaks today','Shift duration'])this.add('th',h,head);const body=this.add('tbody',null,table),now=Date.now()/1000;
  if(!rows.length){const cell=this.add('td','No staff in this view.',this.add('tr',null,body));cell.colSpan=7;}
  for(const staff of rows){const a=staff.attributes,tr=this.add('tr',null,body),[label,color]=this.meta()[staff.state];this.add('td',a.staff_name||a.friendly_name,tr);const pill=this.add('span',null,this.add('td',null,tr),'pill status');this.paint(pill,color);this.icon(staff.state,pill);this.add('span',label,pill);if(a.sickness){const sickness=this.sicknessPill(pill.parentElement);sickness.style.marginLeft='6px';}this.add('td',Number.isFinite(a.scheduled_start)?this.time(a.scheduled_start)+' – '+this.time(a.scheduled_end):'—',tr);
   for(const kind of ['clock_in','clock_out']){const cell=this.add('td',null,tr),actual=this.add('span',previous&&kind==='clock_in'&&Number.isFinite(a[kind])?this.date(a[kind]):this.time(a[kind]),cell,'actual');if(Number.isFinite(a[kind]))this.timing(actual,a[kind+'_delta_seconds'],kind,this.present.attributes.display_options);}
   const running=Number.isFinite(a.active_break_start)?Math.max(0,now-Math.max(a.active_break_start,this.dayStart||0)):0,total=(a.completed_break_seconds||0)+running,breakCell=this.add('td',this.duration(total),tr);if(a.break_warning){const warning=this.add('span',null,breakCell,'warning');warning.setAttribute('role','img');warning.setAttribute('aria-label','Break minimum not met');warning.title='Current shift minimum break not met';this.icon('late',warning);}
   const elapsed=Number.isFinite(a.clock_out)?a.shift_duration_seconds:Number.isFinite(a.clock_in)?now-a.clock_in:null,cell=this.add('td',this.duration(elapsed),tr,'duration');if(staff.state==='gone'&&Number.isFinite(a.clock_out)){const flag=this.add('span','🏁',cell,'finish');flag.setAttribute('role','img');flag.setAttribute('aria-label','Shift completed');}
  }
  if(!previous){const foot=this.add('td','Last API refresh: '+this.date(this.present.attributes.last_api_refresh),this.add('tr',null,this.add('tfoot',null,table)));foot.colSpan=7;foot.title='Last API refresh';}
 }
 time(value){return Number.isFinite(value)?new Intl.DateTimeFormat('en-GB',{timeZone:this._hass?.config?.time_zone||'Europe/London',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(value*1000):'—';}
 date(value){return Number.isFinite(value)?new Intl.DateTimeFormat('en-GB',{timeZone:this._hass?.config?.time_zone||'Europe/London',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(value*1000):'—';}
 duration(value){return Number.isFinite(value)?Math.floor(Math.max(0,value)/3600)+'h '+String(Math.floor(Math.max(0,value)%3600/60)).padStart(2,'0')+'m':'—';}
 render(){}
}

class FFStaffStatus extends FFStaffLive {
 constructor(){super();this.cardKind='status';}
 static getConfigElement(){return editorFor('status');}
 static getStubConfig(hass){return {entry_id:defaultEntry(hass),status:'here',group:'attendance',tap_action:'filter'};}
 getCardSize(){return 2;}
 tapStatus(){const status=this.config.status||'here',action=this.config.tap_action||'filter';if(action==='filter'){const current=this.group?.filter??this.filter;this.selectFilter(current===status?'all':status);}
  else if(action==='more-info'){const entity=this.related().find(x=>x.attributes.rotacloud_kind==='count'&&x.attributes.rotacloud_status===(status==='all'?'present':status));if(entity)this.dispatchEvent(new CustomEvent('hass-more-info',{detail:{entityId:entity.entity_id},bubbles:true,composed:true}));}
  else if(action==='navigate'){const path=this.config.navigation_path;if(typeof path==='string'&&path.startsWith('/')&&!path.startsWith('//')){history.pushState(null,'',path);window.dispatchEvent(new Event('location-changed'));}}
 }
 render(){if(!this.config)return;if(this.retiredAll){this.hidden=true;return;}this.hidden=false;this.shell();this.bindGroup();const root=this.shadowRoot,main=root.querySelector('main');main.className='standalone status-card';this.dataset.cardKind='status';root.querySelector('header').hidden=true;root.querySelector('.error').hidden=true;for(const section of root.querySelectorAll('section'))section.hidden=true;
  const key=this.config.status||'here',count=this.related().find(x=>x.attributes.rotacloud_kind==='count'&&x.attributes.rotacloud_status===(key==='all'?'present':key)),button=root.querySelector('.counts button');if(!button)return;const color=this.config.color||STATUS[key][1],selected=(this.group?.filter??this.filter)===key;button.querySelector('strong').textContent=count&&!['unknown','unavailable'].includes(count.state)?count.state:'—';button.querySelector('strong').style.color=selected?color:'inherit';button.querySelector('small').textContent=this.config.title||STATUS[key][0];button.classList.toggle('selected',selected);button.style.borderColor=selected?color:'';button.setAttribute('aria-pressed',String(selected));button.setAttribute('aria-label',this.config.title||STATUS[key][0]);button.style.cursor=this.config.tap_action==='none'?'default':'pointer';button.querySelector('svg,ha-icon')?.remove();const icon=this.config.icon?this.add('ha-icon',null,button):this.icon(key,button);if(this.config.icon)icon.setAttribute('icon',this.config.icon);icon.style.color=color;icon.style.display='block';icon.style.margin='0 auto 5px';button.prepend(icon);
 }
}

class FFStaffTable extends FFStaffLive {
 constructor(){super();this.cardKind='table';}
 static getConfigElement(){return editorFor('table');}
 static getStubConfig(hass){return {entry_id:defaultEntry(hass),table_type:'live',group:'attendance'};}
 getCardSize(){return 6;}
 canMarkSickness(){return Boolean(this._hass?.user?.id&&this.present?.attributes.sickness_supported);}
 sicknessActions(table,rows,columns){
  const column=columns.indexOf('status');
  if(column<0||!this.canMarkSickness())return;
  const date=this.present.attributes.attendance_date;
  if(!date)return;
  const cells=table.querySelectorAll('tbody tr');
  rows.forEach((staff,index)=>{
   const attributes=staff.attributes;
   if(!attributes.staff_key)return;
   const name=attributes.staff_name||attributes.friendly_name||'Employee';
   for(const pill of cells[index].children[column].querySelectorAll('.pill.status,.pill.sickness')){
    const button=document.createElement('button');
    button.type='button';
    button.className=pill.className+' status-action';
    button.style.cssText=pill.style.cssText;
    button.replaceChildren(...pill.childNodes);
    button.setAttribute('aria-label',button.textContent+' — '+name+': Sickness options');
    button.setAttribute('aria-haspopup','dialog');
    button.title='Sickness options for '+name;
    button.disabled=Boolean(this.sicknessBusy||this.sicknessBlocked?.has(attributes.staff_key));
    button.addEventListener('click',()=>this.openSicknessDialog({entry_id:this.entry(),staff_key:attributes.staff_key,date,name,alreadySick:Boolean(attributes.sickness)}));
    pill.replaceWith(button);
   }
  });
 }
 openSicknessDialog(target){
  if(this.sicknessBusy||!this.canMarkSickness())return;
  let dialog=this.shadowRoot.querySelector('dialog');
  if(!dialog){
   dialog=this.add('dialog',null,this.shadowRoot.querySelector('main'));
   dialog.setAttribute('aria-labelledby','sickness-title');
   dialog.addEventListener('cancel',event=>{if(this.sicknessBusy)event.preventDefault();});
  }
  dialog.replaceChildren();
  this.add('h3',target.alreadySick?'Sickness leave':'Mark as Sickness',dialog).id='sickness-title';
  const date=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',dateStyle:'long'}).format(new Date(target.date+'T00:00:00Z'));
  this.add('p',target.alreadySick?'Sickness leave is already recorded for '+target.name+' on '+date+'. Adjust existing leave in RotaCloud.':'Record Sickness leave for '+target.name+' on '+date+' (all day)?',dialog);
  const actions=this.add('div',null,dialog,'dialog-actions');
  const cancel=this.add('button',target.alreadySick?'Close':'Cancel',actions);
  cancel.type='button';
  cancel.addEventListener('click',()=>dialog.close());
  if(!target.alreadySick){
   const confirm=this.add('button','Mark as Sickness',actions,'dialog-confirm');
   confirm.type='button';
   confirm.addEventListener('click',()=>void this.saveSickness(target,dialog));
  }
  dialog.showModal();
 }
 async saveSickness(target,dialog){
  if(this.sicknessBusy)return;
  this.sicknessBusy=true;
  for(const button of dialog.querySelectorAll('button'))button.disabled=true;
  this.error='';
  this.shadowRoot.querySelector('.notice')?.remove();
  this.render();
  try{
   await recordSickness(this._hass,target);
   if(this.isConnected){
    const notice=this.add('div',target.name+' marked as Sickness for '+target.date+'.',this.shadowRoot.querySelector('main'),'notice');
    notice.setAttribute('role','status');
    this.shadowRoot.querySelector('.primary').before(notice);
   }
  }catch(error){
   this.error=error?.code==='sickness_error'?error.message:'Outcome unknown. Check RotaCloud before trying again.';
   if(this.error.includes('Outcome unknown')){
    this.sicknessBlocked??=new Set();
    this.sicknessBlocked.add(target.staff_key);
   }
  }finally{
   this.sicknessBusy=false;
   if(dialog.open)dialog.close();
   if(this.isConnected)this.render();
  }
 }
 order(rows,value){const sign=this.config.sort_direction==='desc'?-1:1;return [...rows].sort((a,b)=>{const x=value(a),y=value(b);if(x==null&&y!=null)return 1;if(y==null&&x!=null)return -1;return sign*(typeof x==='number'&&typeof y==='number'?x-y:String(x??'').localeCompare(String(y??''),undefined,{numeric:true}));});}
 planningPills(cell,row){
  const names=row.kind==='on_leave'&&Array.isArray(row.leave_types)?row.leave_types.filter(name=>typeof name==='string'&&name.trim()):[];
  const labels=[...new Set(names.length?names:[row.status==='sickness'?SICKNESS[0]:STATUS[row.kind][0]])];
  for(const [index,label]of labels.entries()){
   const pill=row.kind==='on_leave'&&label.toLowerCase()==='sickness'?this.sicknessPill(cell,label):this.add('span',label,cell,'pill');
   if(!pill.classList.contains('sickness'))this.paint(pill,STATUS[row.kind][1]);
   if(index)pill.style.marginLeft='6px';
  }
 }
 planningTable(section,rows){const table=this.add('table',null,this.add('div',null,section,'scroll')),head=this.add('tr',null,this.add('thead',null,table));for(const title of planningColumns)this.add('th',COLUMNS[title],head);const body=this.add('tbody',null,table);if(!rows.length){const cell=this.add('td',this.present.attributes.planning_available===false?'Leave and availability unavailable.':'No staff in this view.',this.add('tr',null,body));cell.colSpan=3;}for(const row of rows){const tr=this.add('tr',null,body);this.add('td',row.name,tr);this.planningPills(this.add('td',null,tr),row);this.add('td',row.times.join(' · '),tr);}return table;}

 render(){if(!this.config)return;this.shell();this.bindGroup();const root=this.shadowRoot,main=root.querySelector('main');main.className='standalone';root.querySelector('.counts').hidden=true;root.querySelector('.planning').hidden=true;root.querySelector('.previous').hidden=true;const section=root.querySelector('.primary');section.replaceChildren();section.hidden=false;this.hidden=false;
  const all=this.related(),counts=all.filter(x=>x.attributes.rotacloud_kind==='count');this.present=counts.find(x=>x.attributes.rotacloud_status==='present');this.dayStart=this.present?.attributes.day_start;const kind=this.config.table_type||'live',planning=['leave','availability'].includes(kind),headers={live:'Dashboard',leave:'On Leave',availability:'Available',yesterday:'Still Clocked In From Yesterday'};root.querySelector('h2').textContent=this.config.title||headers[kind];const refresh=root.querySelector('.refresh');refresh.hidden=this.config.show_refresh===false;refresh.disabled=this.refreshing||!this._hass?.user?.is_admin;refresh.querySelector('span').textContent=this.refreshing?'Refreshing…':'Refresh';const error=root.querySelector('.error');error.hidden=!this.error;error.textContent=this.error;
  if(!this.present||['unknown','unavailable'].includes(this.present.state)){this.add('div','Attendance unavailable. Check the RotaCloud integration.',section,'msg');return;}
  const excluded=this.config.exclude_scheduled_here?new Set(all.filter(x=>x.attributes.rotacloud_kind==='staff'&&((x.attributes.shifts||[]).length||Number.isFinite(x.attributes.scheduled_start)||['here','break','leaving'].includes(x.state))).map(x=>x.attributes.staff_key).filter(x=>x!=null)):new Set();
  const include=x=>!this.config.exclude_scheduled_here||!excluded.has(x.staff_key);
  const filter=this.config.use_group===false?(this.config.filter||'all'):(this.group?.filter??'all'),sort=this.config.sort_by||'staff';let table,rows;
  if(planning){const status=kind==='leave'?'on_leave':'available',source=counts.find(x=>x.attributes.rotacloud_status===status);rows=filter==='all'||filter===status?(source?.attributes.rows||[]).filter(include).map(x=>({...x,kind:status})):[];rows=this.order(rows,x=>sort==='times'?x.times?.[0]:sort==='status'?(x.leave_types?.join(' · ')||STATUS[x.kind][0]):x.name);section.classList.add('planning');table=this.planningTable(section,rows);}
  else {const isPrevious=x=>x.attributes.previous_day===true||(Number.isFinite(this.dayStart)&&!Number.isFinite(x.attributes.clock_out)&&Number.isFinite(x.attributes.clock_in)&&x.attributes.clock_in<this.dayStart);rows=all.filter(x=>x.attributes.rotacloud_kind==='staff'&&include(x.attributes)&&!x.attributes.hide_from_today&&STATUS[x.state]&&isPrevious(x)===(kind==='yesterday')&&matchesStatus(filter,x.state));rows=this.order(rows,x=>{const a=x.attributes;return sort==='status'?STATUS[x.state][0]:sort==='staff'?a.staff_name:sort==='scheduled'?a.scheduled_start:sort==='breaks'?(a.completed_break_seconds||0)+(a.active_break_start?Math.max(0,Date.now()/1000-Math.max(a.active_break_start,this.dayStart||0)):0):sort==='duration'?(a.clock_out?a.shift_duration_seconds:a.clock_in?Date.now()/1000-a.clock_in:null):a[sort];});section.classList.remove('planning');this.attendanceTable(section,rows,kind==='yesterday');section.querySelector('h3')?.remove();table=section.querySelector('table');}
  const hide=this.config.hide_empty??kind==='yesterday';this.hidden=hide&&!rows.length&&(!planning||this.present.attributes.planning_available!==false);
  if(this.config.show_timestamp===false)table.querySelector('tfoot')?.remove();else if(!table.querySelector('tfoot'))this.add('td','Last API refresh: '+this.date(this.present.attributes.last_api_refresh),this.add('tr',null,this.add('tfoot',null,table)));
  const defaults=planning?planningColumns:attendanceColumns,columns=(this.config.columns||defaults).filter(x=>defaults.includes(x)),visible=columns.length?columns:defaults;
  // Reorder existing cells to preserve the same rendering/formatting in every table.
  for(const row of table.querySelectorAll('thead tr,tbody tr')){const cells=[...row.children];if(cells.length===defaults.length){const chosen=visible.map(key=>{const cell=cells[defaults.indexOf(key)];cell.style.textAlign=(planning?key==='status':key!=='staff')?'center':'left';return cell;});row.replaceChildren(...chosen);}else if(cells[0])cells[0].colSpan=visible.length;}
  const foot=table.querySelector('tfoot td');if(foot)foot.colSpan=visible.length;
  if(kind==='live')this.sicknessActions(table,rows,visible);
  table.style.minWidth=(planning?Math.max(240,visible.length*140):Math.max(240,visible.length*135))+'px';
 }
}
if(!customElements.get('ff-staff-status'))customElements.define('ff-staff-status',FFStaffStatus);
if(!customElements.get('ff-staff-table'))customElements.define('ff-staff-table',FFStaffTable);
registerCard('ff-staff-status','RotaCloud Status','One movable status counter, linked to your attendance tables');
registerCard('ff-staff-table','RotaCloud Table','Live attendance, leave, availability or previous-day clockings');
