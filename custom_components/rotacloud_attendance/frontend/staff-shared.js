// Shared browser plumbing. Explicit authenticated actions only; no API polling or stored credentials.
export const STATUS = {here:['Here','#22c55e'],break:['On break','#eab308'],leaving:['Leaving','#a78bfa'],due:['Due','#60a5fa'],late:['Late','#ef4444'],gone:['Gone','#9ca3af'],on_leave:['On Leave','#f472b6'],available:['Available','#2dd4bf']};
export const SICKNESS = ['Sickness','#f5b827'];
export const COLUMNS = {staff:'Staff',status:'Status',scheduled:'Scheduled',clock_in:'Clock-in',clock_out:'Clock-out',breaks:'Breaks today',duration:'Shift duration',times:'Times'};
export const attendanceColumns = ['staff','status','scheduled','clock_in','clock_out','breaks','duration'];
export const planningColumns = ['staff','status','times'];
const sicknessRequests=new Map();
const ticks=new Set(), scopes=new WeakMap(), refreshing=new Map();
let timer;
export function subscribeTick(fn){ticks.add(fn);if(!timer)timer=setInterval(()=>{if(!document.hidden)for(const cb of ticks)cb();},60000);return ()=>{ticks.delete(fn);if(!ticks.size){clearInterval(timer);timer=null;}};}
const projections=new WeakMap();
function projection(hass){if(!hass)return {states:[],entries:[],signatures:new Map()};let p=projections.get(hass);if(!p){const states=Object.values(hass.states||{}).filter(x=>['count','staff'].includes(x.attributes.rotacloud_kind)),entries=states.filter(x=>x.attributes.rotacloud_kind==='count'&&x.attributes.rotacloud_status==='present'&&x.attributes.config_entry_id).map(x=>({value:x.attributes.config_entry_id,label:x.attributes.integration_name||x.attributes.friendly_name||'RotaCloud Attendance'}));p={states,entries,signatures:new Map()};projections.set(hass,p);}return p;}
export function integrations(hass){return projection(hass).entries;}
export function defaultEntry(hass){const entries=integrations(hass);return entries.length===1?entries[0].value:'';}
export function statesFor(hass,entry){return projection(hass).states.filter(x=>!entry||x.attributes.config_entry_id===entry);}
export function stateSignature(hass,entry,status){const p=projection(hass),key=JSON.stringify([entry,status]);if(!p.signatures.has(key)){const states=statesFor(hass,entry).filter(x=>!status||(x.attributes.rotacloud_kind==='count'&&x.attributes.rotacloud_status===(status==='all'?'present':status)));p.signatures.set(key,JSON.stringify([hass?.user?.is_admin,hass?.config?.time_zone,states.map(x=>[x.entity_id,x.state,x.attributes])]));}return p.signatures.get(key);}
function scopeFor(card){if(card.preview)return card;let node=card;while(node){if(['hui-card-preview','hui-card-picker','hui-dialog-edit-card'].includes(node.localName))return card;if(node.localName==='hui-view')return node;node=node.parentNode||node.host;}return document.body;}
export function joinGroup(card,entry,name,callback){if(!name)return null;const scope=scopeFor(card);let groups=scopes.get(scope);if(!groups){groups=new Map();scopes.set(scope,groups);}const key=JSON.stringify([entry,name]);let group=groups.get(key);if(!group){group={filter:null,listeners:new Set()};groups.set(key,group);}group.listeners.add(callback);return {get filter(){return group.filter;},select(value){group.filter=value;for(const cb of group.listeners)cb();},leave(){group.listeners.delete(callback);if(!group.listeners.size)groups.delete(key);}};}
export function refreshData(hass,entry){if(refreshing.has(entry))return refreshing.get(entry);const task=Promise.resolve().then(()=>hass.callWS({type:'rotacloud_attendance/refresh',entry_id:entry})).finally(()=>refreshing.delete(entry));refreshing.set(entry,task);return task;}
export function recordSickness(hass, target) {
 const key=JSON.stringify([target.entry_id,target.staff_key,target.date]);
 if(sicknessRequests.has(key))return sicknessRequests.get(key);
 let timeout;
 const task=Promise.race([
  Promise.resolve().then(()=>hass.callWS({type:'rotacloud_attendance/sickness',entry_id:target.entry_id,staff_key:target.staff_key,date:target.date})),
  new Promise((resolve,reject)=>{timeout=setTimeout(()=>reject(new Error('timeout')),100000);})
 ]).finally(()=>{clearTimeout(timeout);sicknessRequests.delete(key);});
 sicknessRequests.set(key,task);
 return task;
}
export function registerCard(type,name,description){window.customCards=window.customCards||[];if(!window.customCards.some(x=>x.type===type))window.customCards.push({type,name,description,preview:true});}
export function editorFor(kind){const editor=document.createElement('ff-rotacloud-editor');editor.kind=kind;return editor;}
export function matchesStatus(filter,status){return filter==='all'||(filter==='here'?['here','break','leaving'].includes(status):filter===status);}
const choices=items=>Object.entries(items).map(([value,label])=>({value,label:Array.isArray(label)?label[0]:label}));
class FFRotaCloudEditor extends HTMLElement {
 constructor(){super();this.attachShadow({mode:'open'});}
 setConfig(config){this.config={...config};this.render();}
 set hass(value){this._hass=value;const sig=JSON.stringify(integrations(value));if(sig!==this.signature){this.signature=sig;this.render();}}
 render(){if(!this.config)return;const c=this.config,k=this.kind||'dashboard';this.shadowRoot.replaceChildren();const style=document.createElement('style');style.textContent=':host{display:block;color:var(--primary-text-color);font-family:var(--paper-font-body1_-_font-family,Arial)}label{display:block;margin:14px 0 5px}input:not([type=checkbox]),select{box-sizing:border-box;width:100%;font:inherit;color:inherit;background:var(--card-background-color,#fff);border:1px solid var(--divider-color,#aaa);border-radius:6px;padding:10px}small{display:block;color:var(--secondary-text-color);margin-top:4px}fieldset{border:1px solid var(--divider-color,#aaa);margin-top:14px}fieldset label{display:flex;gap:8px;margin:8px}';this.shadowRoot.append(style);
  const emit=(key,value)=>{this.config={...this.config,[key]:value};if(key==='table_type'){delete this.config.columns;delete this.config.sort_by;}this.dispatchEvent(new CustomEvent('config-changed',{detail:{config:{...this.config}},bubbles:true,composed:true}));if(key==='table_type')this.render();};
  const field=(key,label,options={},fallback='')=>{const wrap=document.createElement('label');wrap.textContent=label;const input=document.createElement(options.choices?'select':'input');if(options.choices){for(const choice of options.choices){const opt=document.createElement('option');opt.value=choice.value;opt.textContent=choice.label;input.append(opt);}}else input.type=options.type||'text';input.setAttribute('aria-label',label);if(input.type==='checkbox')input.checked=c[key]??fallback;else input.value=c[key]??fallback;input.addEventListener('change',()=>emit(key,input.type==='checkbox'?input.checked:input.value));wrap.append(input);if(options.help){const help=document.createElement('small');help.textContent=options.help;wrap.append(help);}this.shadowRoot.append(wrap);};
  const entries=[...integrations(this._hass)],current=c.entry_id;if(current&&!entries.some(x=>x.value===current))entries.push({value:current,label:current});field('entry_id','Integration',{choices:[{value:'',label:'Automatic (one integration)'},...entries]});
  if(k==='status')field('status','Status',{choices:choices(STATUS)},'here');
  if(k==='table')field('table_type','Table',{choices:choices({live:'Live attendance',leave:'Leave',availability:'Availability',yesterday:'Still clocked in from yesterday'})},'live');
  field('title',k==='terminal'?'Heading':'Title',{help:'Leave empty to use the default heading.'});
  if(k==='terminal'){field('subtitle','Subtitle',{},'Staff clocking terminal');field('layout','Layout',{choices:choices({comfortable:'Comfortable',compact:'Compact'})},'comfortable');return;}
  field('group','Filter group',{help:k==='dashboard'?'Optional. Use the same group on related Status and Table cards.':'Cards in the same view, integration and group share the selected filter.'},k==='dashboard'?'':'attendance');
  if(k==='status'){field('icon','Icon',{help:'Optional HA icon, for example mdi:check. Leave empty for the designed icon.'});field('color','Colour',{type:'color'},STATUS[c.status||'here']?.[1]||'#ff6600');field('tap_action','Click behaviour',{choices:choices({filter:'Filter linked tables',none:'No action','more-info':'Entity details',navigate:'Navigate'})},'filter');field('navigation_path','Navigation path',{help:'Used only when Click behaviour is Navigate.'});return;}
  if(k==='table'){const planning=['leave','availability'].includes(c.table_type),columns=planning?planningColumns:attendanceColumns;field('filter','Default filter',{help:'Used only when Respond to linked Status cards is off. Linked tables show everything when no Status card is selected.',choices:[{value:'all',label:'No filter (show everything)'},...choices(STATUS)]},'all');field('exclude_scheduled_here','Exclude Staff already Scheduled/Here',{type:'checkbox',help:'Hide staff with a shift scheduled today or currently clocked in, including breaks and leaving. Applied to this table only.'},false);field('use_group','Respond to linked Status cards',{type:'checkbox'},true);field('sort_by','Sort by',{choices:choices(planning?{staff:'Staff',status:'Status',times:'Times'}:Object.fromEntries(attendanceColumns.map(x=>[x,COLUMNS[x]])))},'staff');field('sort_direction','Sort direction',{choices:choices({asc:'Ascending',desc:'Descending'})},'asc');field('hide_empty','Hide when empty',{type:'checkbox'},c.table_type==='yesterday');field('show_refresh','Show Refresh button',{type:'checkbox'},true);field('show_timestamp','Show last API refresh',{type:'checkbox'},true);
   const set=document.createElement('fieldset'),legend=document.createElement('legend');legend.textContent='Visible columns';set.append(legend);const chosen=c.columns||columns;for(const column of columns){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=chosen.includes(column);input.setAttribute('aria-label',COLUMNS[column]);input.addEventListener('change',()=>{const selected=[...set.querySelectorAll('input')].filter(x=>x.checked).map(x=>x.dataset.column);if(!selected.length){input.checked=true;return;}emit('columns',selected);});input.dataset.column=column;label.append(input,document.createTextNode(COLUMNS[column]));set.append(label);}this.shadowRoot.append(set);
  }
 }
}
if(!customElements.get('ff-rotacloud-editor'))customElements.define('ff-rotacloud-editor',FFRotaCloudEditor);
