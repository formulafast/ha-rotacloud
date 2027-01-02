const {test, before, after} = require("node:test");
const assert = require("node:assert/strict");
const {chromium} = require("playwright");
const path = require("node:path");
let browser;
before(async () => { browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH || undefined}); });
after(async () => { await browser?.close(); });

async function loadCard(page,name) {
 await page.route('http://fixture.local/',route=>route.fulfill({contentType:'text/html',body:'<body style="margin:0;background:#121212"></body>'}));
 if(page.url()!=='http://fixture.local/')await page.goto('http://fixture.local/');
 await page.route('http://fixture.local/cards/**',route=>route.fulfill({contentType:'text/javascript',path:path.join(__dirname,'../custom_components/rotacloud_attendance/frontend/',new URL(route.request().url()).pathname.split('/').at(-1))}));
 await page.addScriptTag({type:'module',url:'http://fixture.local/cards/'+name});
}

async function fixture(t, width=1024) {
  const page=await browser.newPage({viewport:{width,height:900}});
  t.after(()=>page.close());
  const errors=[]; page.on("pageerror", e=>errors.push(e.message));
  t.after(()=>assert.deepEqual(errors,[]));
  await page.setContent('<body style="margin:0;background:#252525"></body>');
  await loadCard(page,"staff-terminal.js");
  await page.evaluate(()=>{
    Object.defineProperty(window,'isSecureContext',{value:true,configurable:true});
    window.geoCalls=[];
    Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(success,error,options){geoCalls.push(options);success({coords:{latitude:51,longitude:-1,accuracy:10},timestamp:Date.now()});}}});
    window.calls=[]; window.status="out"; window.mode="normal";
    window.card=document.createElement("ff-staff-terminal");
    card.setConfig({entry_id:"fictional-entry"});
    card.hass={user:{id:"admin",is_admin:true},config:{time_zone:"Europe/London"},connection:{},callWS:async msg=>{
      calls.push(msg);
      const now=Math.floor(Date.now()/1000);
      if(msg.type.endsWith("identify")) {
        const result={token:"a".repeat(43),name:"Alex",state:status,device_location_required:true,
          actions:status==="out"?["clock_in"]:status==="break"?["end_break","clock_out"]:["start_break","clock_out"],
          clock_in:now-3600,scheduled_end:now+3600,break_seconds:600,break_seconds_today:780,active_break_start:now-60,
          shifts:status==="out"?[{id:7,start:now-600,end:now+3600}]:[]};
        if(mode==="multiple") result.shifts.push({id:8,start:now,end:now+7200});
        if(mode==="defer") return await new Promise(resolve=>{window.resolveIdentify=()=>resolve(result);});
        return result;
      }
      if(mode==="uncertain") throw new Error("connection lost");
      status=msg.action==="clock_out"?"out":msg.action==="start_break"?"break":"here";
      return {action:msg.action,state:status,clock_in:now,clock_out:now,scheduled_end:now+3600,
        shift_seconds:3600,break_seconds:600,last_break_seconds:60,last_break_start:now};
    }};
    document.body.append(card);
  });
  return page;
}
async function pin(page){for(const n of ["1","2","3","4"]) await page.getByRole("button",{name:n,exact:true}).click();}

test("live clock in, breaks and clock out; responsive card",async t=>{
  const page=await fixture(t,390);
  for(const [button,title] of [["CLOCK IN","Clocked in"],["START BREAK","Break started"],["END BREAK","Break ended"],["CLOCK OUT","Clocked out"]]){
    await pin(page);
    await page.getByRole("heading",{name:"Hello, Alex"}).waitFor();
    if(button === "START BREAK") assert.equal(await page.locator(".stat").filter({hasText:"Total Break Time"}).locator("strong").textContent(),"0h 13m");
    assert.equal(await page.evaluate(()=>card.pin),"");
    await page.getByRole("button",{name:button,exact:true}).click();
    await page.getByRole("heading",{name:title,exact:true}).waitFor();
    await page.getByRole("button",{name:"Done",exact:true}).click();
  }
  const calls=await page.evaluate(()=>calls);
  assert.equal(calls.length,8);
  assert.deepEqual(calls.filter(x=>x.type.endsWith("act")).map(x=>x.action),["clock_in","start_break","end_break","clock_out"]);
  assert.equal(calls[1].shift_id,7);
  assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  if(process.env.FF_SCREENSHOT_DIR) await page.screenshot({path:path.join(process.env.FF_SCREENSHOT_DIR,"terminal-mobile.png"),fullPage:true});
});
test("multiple shifts require explicit selection",async t=>{
  const page=await fixture(t); await page.evaluate(()=>{mode="multiple";});
  await pin(page);
  const clock=page.getByRole("button",{name:"CLOCK IN",exact:true});
  await clock.waitFor(); assert.equal(await clock.isDisabled(),true);
  await page.getByRole("combobox").selectOption("8");
  await clock.click();
  await page.getByRole("heading",{name:"Clocked in",exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>calls.at(-1).shift_id),8);
});
test("late PIN response cannot reveal a cancelled employee session",async t=>{
  const page=await fixture(t); await page.evaluate(()=>{mode="defer";});
  await pin(page); await page.waitForFunction(()=>window.resolveIdentify);
  await page.evaluate(()=>{card.reset();resolveIdentify();});
  await page.getByRole("heading",{name:"Enter your PIN"}).waitFor();
  assert.equal(await page.evaluate(()=>card.person),null);
  assert.equal(await page.getByRole("heading",{name:"Hello, Alex"}).count(),0);
});
test("duplicate taps send one mutation; uncertain failure invites reconciliation",async t=>{
  const page=await fixture(t); await pin(page);
  await page.getByRole("heading",{name:"Hello, Alex"}).waitFor();
  await page.evaluate(()=>{mode="uncertain";card.act("clock_in");card.act("clock_in");});
  await page.getByText("Outcome unknown. Check RotaCloud before trying again.",{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>calls.filter(x=>x.type.endsWith("act")).length),1);
  assert.equal(await page.evaluate(()=>card.person),null);
});
test("non-admin users can clock in; signed-out users cannot enter a PIN",async t=>{
  const page=await fixture(t);
  await page.evaluate(()=>{card.hass={...card._hass,user:{id:"staff",is_admin:false}};});
  await pin(page);
  await page.getByRole("button",{name:"CLOCK IN",exact:true}).click();
  await page.getByRole("heading",{name:"Clocked in",exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>calls.length),2);
  await page.evaluate(()=>{card.hass={...card._hass,user:null};});
  await page.getByText("Sign in to Home Assistant to use the terminal.",{exact:true}).waitFor();
  assert.equal(await page.getByRole("button").count(),0);
});

async function liveFixture(t,width=1440){
  const page=await browser.newPage({viewport:{width,height:850}});t.after(()=>page.close());
  const errors=[];page.on("pageerror",e=>errors.push(e.message));t.after(()=>assert.deepEqual(errors,[]));
  await page.route("**/rotacloud_attendance/static/logo.png*",route=>route.fulfill({contentType:"image/png",path:path.join(__dirname,"../custom_components/rotacloud_attendance/frontend/logo.png")}));
  await page.setContent('<base href="http://fixture.local/"><body style="margin:0;background:#121212"></body>');
  await loadCard(page,"staff-live.js");
  await page.evaluate(()=>{
    const now=Math.floor(Date.now()/1000);window.states={};
    for(const status of ["present","here","break","leaving","due","late","gone"])states['sensor.count_'+status]={entity_id:'sensor.count_'+status,state:"1",attributes:{rotacloud_kind:"count",rotacloud_status:status,last_api_refresh:now}};
    for(const [name,status,deltaIn,deltaOut] of [["Alex","late",300,null],["Morgan","gone",-240,600],["Taylor","here",-60,null],["Casey","gone",120,-300]])states['sensor.'+name]={entity_id:'sensor.'+name,state:status,attributes:{rotacloud_kind:"staff",staff_name:name,scheduled_start:now-3600,scheduled_end:now+3600,clock_in:now-3600+deltaIn,clock_out:deltaOut===null?null:now+3600+deltaOut,clock_in_delta_seconds:deltaIn,clock_out_delta_seconds:deltaOut,completed_break_seconds:180,shift_duration_seconds:7200}};
    window.card=document.createElement("ff-staff-table");card.setConfig({});card.hass={states,config:{time_zone:"Europe/London"}};document.body.append(card);
  });return page;
}
test("status filter accepts one click across HA updates between pointer down and up",async t=>{
 const page=await modularFixture(t);await page.evaluate(()=>{window.table=addCard('ff-staff-table');window.counter=addCard('ff-staff-status',{status:'gone'});});
 const button=page.locator('ff-staff-status').getByRole('button',{name:'Gone',exact:true}),box=await button.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
 await page.evaluate(()=>{window.buttonBefore=counter.shadowRoot.querySelector('button');for(let i=0;i<5;i++){states['sensor.count_gone'].attributes.last_api_refresh++;counter.hass={...hass,states};table.hass={...hass,states};}});
 await page.mouse.up();assert.equal(await button.getAttribute('aria-pressed'),'true');assert.equal(await page.evaluate(()=>buttonBefore===counter.shadowRoot.querySelector('button')),true);assert.equal(await page.locator('ff-staff-table tbody tr').count(),2);
 await button.focus();await page.keyboard.press('Enter');assert.equal(await button.getAttribute('aria-pressed'),'false');assert.equal(await page.locator('ff-staff-table tbody tr').count(),4);
});
test("live status/timing pills, colours, centred columns, icons and completion flags",async t=>{
  const page=await liveFixture(t);
  assert.equal(await page.locator(".pill.status").count(),4);assert.equal(await page.locator(".counts svg").count(),0);
  assert.equal(await page.getByRole("img",{name:"Shift completed",exact:true}).count(),2);
  const late=page.locator(".timing").filter({hasText:"5m late"}).first();assert.equal(await late.evaluate(n=>getComputedStyle(n).color),"rgb(239, 68, 68)");
  const early=page.locator(".timing").filter({hasText:"4m early"});assert.equal(await early.evaluate(n=>getComputedStyle(n).color),"rgb(234, 179, 8)");
  for(const column of [2,3,6,7])assert.equal(await page.locator(`tbody tr:first-child td:nth-child(${column})`).evaluate(n=>getComputedStyle(n).textAlign),"center");
  assert.equal(await page.locator(".finish").first().evaluate(n=>getComputedStyle(n).right),"12px");
  assert.equal(await page.locator("tbody tr:first-child td:first-child").evaluate(n=>getComputedStyle(n).color),"rgb(255, 255, 255)");
  await page.waitForFunction(()=>card.shadowRoot.querySelector('h2').textContent==='Dashboard');
  if(process.env.FF_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.FF_SCREENSHOT_DIR,"live-attendance-desktop.png"),fullPage:true});
});
test("live applies integration thresholds/colours independently and has mobile scrolling",async t=>{
  const page=await liveFixture(t,390);
  await page.evaluate(()=>{states["sensor.count_present"].attributes.display_options={clock_in_late:{minutes:5,color:[0,255,255]},clock_out_late:{minutes:0,color:[128,0,128]},clock_in_early:{minutes:3,color:[0,255,0]},clock_out_early:{minutes:6,color:[255,0,255]}};card.hass={states};});
  const pills=await page.locator(".timing").allTextContents();assert.deepEqual(pills.sort(),["10m late","4m early"].sort());
  assert.equal(await page.locator(".timing").filter({hasText:"10m late"}).evaluate(n=>getComputedStyle(n).color),"rgb(128, 0, 128)");
  assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  assert.equal(await page.locator(".scroll").evaluate(n=>n.scrollWidth>n.clientWidth),true);
  if(process.env.FF_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.FF_SCREENSHOT_DIR,"live-attendance-mobile.png"),fullPage:true});
});

test("retired Dashboard and Clocked In card are absent; counters start unselected",async t=>{
 const page=await modularFixture(t);await page.evaluate(()=>{for(const status of ['here','break','leaving','due','late','gone','on_leave','available'])addCard('ff-staff-status',{status});addCard('ff-staff-table');});
 assert.equal(await page.evaluate(()=>customElements.get('ff-staff-live')===undefined),true);
 assert.equal(await page.evaluate(()=>window.customCards.some(c=>c.type==='ff-staff-live')),false);
 assert.equal(await page.locator('[data-filter="all"]').count(),0);assert.equal(await page.locator('button[aria-pressed="true"]').count(),0);
 assert.match(await page.locator('tfoot').textContent(),/^Last API refresh: /);
 assert.equal(await page.locator('[data-filter="here"] strong').evaluate(n=>getComputedStyle(n).color),'rgb(255, 255, 255)');
 assert.equal(await page.locator('[data-filter="here"] svg').evaluate(n=>getComputedStyle(n).color),'rgb(34, 197, 94)');
 await page.locator('[data-filter="here"]').click();assert.equal(await page.locator('[data-filter="here"] strong').evaluate(n=>getComputedStyle(n).color),'rgb(34, 197, 94)');
 await page.locator('[data-filter="here"]').click();assert.equal(await page.locator('button[aria-pressed="true"]').count(),0);
});
test("manual refresh calls HA once per press and never refreshes on render",async t=>{
 const page=await liveFixture(t);
 await page.evaluate(()=>{window.refreshCalls=[];card.hass={...card._hass,user:{is_admin:true},callWS:async message=>{refreshCalls.push(message);await new Promise(r=>setTimeout(r,50));return {planning_available:true};}};for(const state of Object.values(states))state.attributes.config_entry_id='example-entry';card.render();card.render();});
 assert.equal(await page.evaluate(()=>refreshCalls.length),0);
 await page.evaluate(()=>{card.refresh();card.refresh();});
 await page.waitForFunction(()=>!card.refreshing);
 assert.deepEqual(await page.evaluate(()=>refreshCalls),[{type:'rotacloud_attendance/refresh',entry_id:'example-entry'}]);
});
test("daily break warnings remain beside totals in the standalone table",async t=>{
 const page=await liveFixture(t);await page.evaluate(()=>{states['sensor.Alex'].attributes.break_warning=true;states['sensor.Alex'].attributes.active_break_start=Date.now()/1000-60;card.hass={...card._hass,states};});
 assert.equal(await page.getByRole('img',{name:'Break minimum not met',exact:true}).count(),1);
 assert.equal((await page.locator('tbody tr').first().locator('td').nth(5).textContent()).includes('active'),false);
});
test("terminal supports focused physical keypad and separates break controls",async t=>{
 const page=await fixture(t);
 await page.evaluate(()=>{status='break';card.focus();});
 await page.keyboard.type('1234');
 await page.getByRole('heading',{name:'Hello, Alex'}).waitFor();
 assert.deepEqual(await page.locator('.stat small').allTextContents(),['Current Break','Total Break Time','Clocked In','Scheduled Finish']);
 assert.equal(await page.getByRole('button',{name:'END BREAK',exact:true}).locator('svg').count(),1);
 assert.equal(await page.locator('hr.divider').count(),1);
 assert.equal(await page.getByText('RotaCloud attendance',{exact:true}).count(),0);
 if(process.env.FF_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.FF_SCREENSHOT_DIR,'terminal-break-layout.png'),fullPage:true});
});

async function modularFixture(t,width=1440){
 const page=await liveFixture(t,width);
 await page.evaluate(()=>{
  card.remove();window.cards=[];
  for(const state of Object.values(states))state.attributes.config_entry_id='entry-a';
  states['sensor.count_present'].attributes.day_start=Math.floor(Date.now()/1000)-7200;
  states['sensor.count_present'].attributes.integration_name='Venue';
  states['sensor.count_present'].attributes.planning_available=true;
  for(const [kind,name,times]of [['on_leave','Riley',['All Day']],['available','Jordan',['09:00 – 13:00']]])states['sensor.'+kind]={entity_id:'sensor.'+kind,state:'1',attributes:{rotacloud_kind:'count',rotacloud_status:kind,config_entry_id:'entry-a',rows:[{name,times}]}};
  states['sensor.old']={entity_id:'sensor.old',state:'here',attributes:{rotacloud_kind:'staff',staff_name:'Yesterday',config_entry_id:'entry-a',previous_day:true,clock_in:Date.now()/1000-86400,completed_break_seconds:0}};
  window.wsCalls=[];window.hass={states,user:{id:'admin',is_admin:true},config:{time_zone:'Europe/London'},connection:{},callWS:async message=>{wsCalls.push(message);await new Promise(r=>setTimeout(r,20));return {planning_available:true};}};
  window.addCard=(type,config={},parent=document.body)=>{const c=document.createElement(type);c.setConfig(config);c.hass=hass;parent.append(c);cards.push(c);return c;};
 });return page;
}

test('card picker and visual editors cover every card without a PIN-length field',async t=>{
 const page=await modularFixture(t);await loadCard(page,'staff-terminal.js');
 const result=await page.evaluate(()=>{
  const kinds=['ff-staff-status','ff-staff-table','ff-staff-terminal'];
  return kinds.map(type=>{const constructor=customElements.get(type),stub=constructor.getStubConfig(hass),editor=constructor.getConfigElement();editor.setConfig({type:'custom:'+type,...stub});editor.hass=hass;document.body.append(editor);return {type,stub,fields:[...editor.shadowRoot.querySelectorAll('input,select')].map(x=>x.getAttribute('aria-label')),registered:window.customCards.some(c=>c.type===type)};});
 });
 assert.ok(result.every(x=>x.registered&&x.stub.entry_id==='entry-a'));
 assert.ok(result[0].fields.includes('Click behaviour'));
 assert.ok(result[1].fields.includes('Visible columns')===false);
 assert.ok(result[1].fields.includes('Clock-in'));
 assert.ok(result[2].fields.includes('Layout'));
 assert.ok(!result[2].fields.some(x=>/pin/i.test(x)));
 // A real editor change emits the full configuration, preserving unknown/legacy fields.
 await page.evaluate(()=>{const e=document.querySelector('ff-rotacloud-editor');e.setConfig({type:'custom:ff-staff-status',status:'here',group:'team',custom_option:7});e.addEventListener('config-changed',event=>window.edited=event.detail.config);});
 await page.getByRole('textbox',{name:'Title',exact:true}).first().fill('Working now');
 await page.getByRole('textbox',{name:'Title',exact:true}).first().blur();
 assert.deepEqual(await page.evaluate(()=>edited),{type:'custom:ff-staff-status',status:'here',group:'team',custom_option:7,title:'Working now'});
});

test('separate status cards filter only their linked view, group and integration',async t=>{
 const page=await modularFixture(t);
 await page.evaluate(()=>{
  const view=document.createElement('hui-view');document.body.append(view);window.statusCard=addCard('ff-staff-status',{status:'gone',group:'team'},view);window.table=addCard('ff-staff-table',{group:'team'},view);window.independent=addCard('ff-staff-table',{group:'other'},view);
  const second=document.createElement('hui-view');document.body.append(second);window.second=addCard('ff-staff-table',{group:'team'},second);
  window.otherEntry=addCard('ff-staff-table',{entry_id:'entry-b',group:'team'},view);
 });
 const status=page.locator('ff-staff-status');await status.getByRole('button',{name:'Gone',exact:true}).click();
 assert.equal(await page.evaluate(()=>table.shadowRoot.querySelectorAll('tbody tr').length),2);
 assert.equal(await page.evaluate(()=>independent.shadowRoot.querySelectorAll('tbody tr').length),4);
 assert.equal(await page.evaluate(()=>second.shadowRoot.querySelectorAll('tbody tr').length),4);
 assert.equal(await page.evaluate(()=>otherEntry.group.filter),null);
 await status.getByRole('button',{name:'Gone',exact:true}).click();
 assert.equal(await page.evaluate(()=>table.shadowRoot.querySelectorAll('tbody tr').length),4);
 assert.equal(await page.evaluate(()=>wsCalls.length),0);
});

test('table variants retain styling, select columns, sort, hide empty and label refresh',async t=>{
 const page=await modularFixture(t);
 await page.evaluate(()=>{
  window.table=addCard('ff-staff-table',{columns:['staff','clock_in','status'],sort_by:'staff',sort_direction:'desc',use_group:false,title:'Team'});
  window.leave=addCard('ff-staff-table',{table_type:'leave'});window.available=addCard('ff-staff-table',{table_type:'availability'});window.yesterday=addCard('ff-staff-table',{table_type:'yesterday'});
 });
 const table=page.locator('ff-staff-table').nth(0);
 assert.deepEqual(await table.locator('th').allTextContents(),['Staff','Clock-in','Status']);
 assert.equal(await table.locator('tbody tr').first().locator('td').first().textContent(),'Taylor');
 assert.match(await table.locator('tfoot').textContent(),/^Last API refresh: /);
 assert.equal(await table.locator('.pill.status').count(),4);
 assert.match(await page.locator('ff-staff-table').nth(1).locator('tbody').textContent(),/Riley.*All Day/);
 assert.match(await page.locator('ff-staff-table').nth(2).locator('tbody').textContent(),/Jordan.*09:00/);
 assert.match(await page.locator('ff-staff-table').nth(3).locator('tbody').textContent(),/Yesterday/);
 await page.evaluate(()=>{delete states['sensor.old'];for(const c of cards)c.hass={...hass,states};});
 assert.equal(await page.evaluate(()=>yesterday.hidden),true);assert.equal(await page.locator('ff-staff-table').nth(3).isVisible(),false);
 await page.evaluate(()=>table.setConfig({show_timestamp:false,show_refresh:false,filter:'here',use_group:false}));
 assert.equal(await table.locator('tfoot').count(),0);assert.equal(await table.getByRole('button',{name:'Refresh',exact:true}).count(),0);
 assert.equal(await table.locator('tbody tr').count(),1);
});

test('cards share refresh and a single local timer and release it on removal',async t=>{
 const page=await modularFixture(t);await loadCard(page,'staff-terminal.js');
 await page.evaluate(()=>{window.intervalStarts=0;window.intervalEnds=0;const start=window.setInterval.bind(window),end=window.clearInterval.bind(window);window.setInterval=(...args)=>{intervalStarts++;window.tick=args[0];return start(...args);};window.clearInterval=id=>{intervalEnds++;end(id);};
  window.a=addCard('ff-staff-table');window.b=addCard('ff-staff-table',{table_type:'leave'});window.terminal=addCard('ff-staff-terminal');for(let i=0;i<9;i++)addCard('ff-staff-status',{status:'here'});
 });
 assert.equal(await page.evaluate(()=>intervalStarts),1);
 await page.evaluate(()=>{tick();for(let i=0;i<10;i++){const value={...hass,states:{...states,'sensor.unrelated':{entity_id:'sensor.unrelated',state:String(i),attributes:{}}}};for(const c of cards)c.hass=value;}});
 assert.equal(await page.evaluate(()=>wsCalls.length),0);
 await page.evaluate(()=>{a.refresh();b.refresh();});await page.waitForFunction(()=>!a.refreshing&&!b.refreshing);
 assert.equal(await page.evaluate(()=>wsCalls.length),1);
 await page.evaluate(()=>{for(const c of cards)c.remove();});
 assert.equal(await page.evaluate(()=>intervalEnds),1);
});

test('terminal editor options preserve PIN clocking and automatic integration selection',async t=>{
 const page=await fixture(t);await page.evaluate(()=>{card.setConfig({title:'Clocking',subtitle:'Formula Fast',layout:'compact'});card.hass={...card._hass,states:{'sensor.present':{entity_id:'sensor.present',state:'1',attributes:{rotacloud_kind:'count',rotacloud_status:'present',config_entry_id:'automatic-entry'}}}};});
 assert.equal(await page.getByRole('heading',{name:'Clocking',exact:true}).count(),1);
 await pin(page);await page.getByRole('heading',{name:'Hello, Alex'}).waitFor();
 assert.equal(await page.evaluate(()=>calls[0].entry_id),'automatic-entry');
});

test('preview filters are isolated and integration selection never mixes staff',async t=>{
 const page=await modularFixture(t);
 await page.evaluate(()=>{
  window.table=addCard('ff-staff-table',{group:'same'});
  const preview=document.createElement('hui-card-preview');document.body.append(preview);window.previewStatus=addCard('ff-staff-status',{status:'gone',group:'same'},preview);
  const now=Date.now()/1000;states['sensor.other_count']={entity_id:'sensor.other_count',state:'1',attributes:{rotacloud_kind:'count',rotacloud_status:'present',config_entry_id:'entry-b',last_api_refresh:now}};
  states['sensor.other_staff']={entity_id:'sensor.other_staff',state:'here',attributes:{rotacloud_kind:'staff',staff_name:'Other venue',config_entry_id:'entry-b'}};
  window.hass={...hass,states};window.other=addCard('ff-staff-table',{entry_id:'entry-b'});
  window.explicit=addCard('ff-staff-table',{entry_id:'entry-a'});
  // Automatic selection must require a choice when more than one integration exists.
  window.ambiguous=addCard('ff-staff-table');
 });
 await page.locator('ff-staff-status').getByRole('button',{name:'Gone',exact:true}).click();
 assert.equal(await page.evaluate(()=>table.shadowRoot.querySelectorAll('tbody tr').length),4);
 assert.match(await page.evaluate(()=>other.shadowRoot.querySelector('tbody').textContent),/^Other venueHere/);
 assert.equal(await page.evaluate(()=>explicit.shadowRoot.querySelectorAll('tbody tr').length),4);
 assert.match(await page.evaluate(()=>ambiguous.shadowRoot.textContent),/Attendance unavailable/);
});

test('reconnecting a card restores its current filter subscription without leaking timers',async t=>{
 const page=await modularFixture(t);
 await page.evaluate(()=>{window.table=addCard('ff-staff-table');window.status=addCard('ff-staff-status',{status:'gone'});table.remove();document.body.append(table);});
 await page.locator('ff-staff-status').getByRole('button',{name:'Gone',exact:true}).click();
 assert.equal(await page.evaluate(()=>table.shadowRoot.querySelectorAll('tbody tr').length),2);
});

test('compact card layout scrolls tables on mobile and keeps status buttons stable',async t=>{
 const page=await modularFixture(t,390);
 await page.evaluate(()=>{document.body.style.color='white';window.table=addCard('ff-staff-table');window.counter=addCard('ff-staff-status',{status:'gone',title:'Finished',color:'#00cccc',icon:'mdi:flag-checkered'});});
 const button=page.locator('ff-staff-status').getByRole('button',{name:'Finished',exact:true}),box=await button.boundingBox();
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
 await page.evaluate(()=>{states['sensor.count_gone'].state='2';counter.hass={...hass,states};});await page.mouse.up();
 assert.equal(await button.getAttribute('aria-pressed'),'true');
 assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
 assert.equal(await button.locator('ha-icon').getAttribute('icon'),'mdi:flag-checkered');
 assert.equal(await page.locator('ff-staff-table').locator('tbody tr').count(),2);
 if(process.env.FF_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.FF_SCREENSHOT_DIR,'modular-mobile.png'),fullPage:true});
});

test('Sections grid sizes, resizing widths and shared filters work together',async t=>{
 const page=await modularFixture(t,1100);await loadCard(page,'staff-terminal.js');
 const sizes=await page.evaluate(()=>{
  document.body.style.color='white';const section=document.createElement('hui-view');section.style.cssText='display:grid;grid-template-columns:repeat(12,minmax(0,1fr));grid-auto-rows:minmax(56px,auto);gap:8px;width:100%;max-width:1000px;margin:auto';document.body.append(section);
  for(const status of ['here','break','due','gone']){const c=addCard('ff-staff-status',{status},section);c.style.cssText='grid-column:span 3;grid-row:span 2';}
  window.sectionTable=addCard('ff-staff-table',{},section);sectionTable.style.gridColumn='span 12';window.sectionTerminal=addCard('ff-staff-terminal',{layout:'compact'},section);sectionTerminal.style.gridColumn='span 6';
  return [cards[0].getGridOptions(),sectionTable.getGridOptions(),sectionTerminal.getGridOptions()];
 });
 assert.equal(sizes[0].columns,3);assert.equal(sizes[0].rows,2);
 assert.equal(sizes[1].columns,12);assert.equal(sizes[1].rows,'auto');
 assert.equal(sizes[2].columns,12);
 await page.locator('ff-staff-status').last().getByRole('button',{name:'Gone',exact:true}).click();
 assert.equal(await page.evaluate(()=>sectionTable.shadowRoot.querySelectorAll('tbody tr').length),2);
 assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
 await page.evaluate(()=>sectionTable.style.gridColumn='span 6');
 assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
 if(process.env.FF_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.FF_SCREENSHOT_DIR,'modular-sections.png'),fullPage:true});
});

test('Status click behaviours preserve grouping and use safe HA navigation/details events',async t=>{
 const page=await modularFixture(t);
 await page.evaluate(()=>{window.actionCard=addCard('ff-staff-status',{status:'here',tap_action:'more-info'});actionCard.addEventListener('hass-more-info',e=>window.detail=e.detail);});
 await page.locator('ff-staff-status').getByRole('button',{name:'Here',exact:true}).click();
 assert.deepEqual(await page.evaluate(()=>detail),{entityId:'sensor.count_here'});
 await page.evaluate(()=>actionCard.setConfig({status:'here',tap_action:'none'}));
 await page.locator('ff-staff-status').getByRole('button',{name:'Here',exact:true}).click();assert.equal(await page.evaluate(()=>actionCard.group.filter),null);
 await page.evaluate(()=>{actionCard.setConfig({status:'here',tap_action:'navigate',navigation_path:'/staff/terminal'});window.navigation=0;addEventListener('location-changed',()=>navigation++);actionCard.tapStatus();});
 assert.equal(await page.evaluate(()=>location.pathname),'/staff/terminal');assert.equal(await page.evaluate(()=>navigation),1);
 await page.evaluate(()=>{actionCard.setConfig({status:'here',tap_action:'navigate',navigation_path:'//external.example'});actionCard.tapStatus();});
 assert.equal(await page.evaluate(()=>navigation),1);
});

test('Here includes break and leaving; repeated selection restores all rows',async t=>{
 const page=await modularFixture(t);
 await page.evaluate(()=>{
  for(const [name,status] of [['On break','break'],['Leaving soon','leaving']])states['sensor.'+status]={entity_id:'sensor.'+status,state:status,attributes:{rotacloud_kind:'staff',staff_name:name,config_entry_id:'entry-a',clock_in:Date.now()/1000-2000}};
  states['sensor.count_here'].state='3';window.hass={...hass,states};window.table=addCard('ff-staff-table');window.counter=addCard('ff-staff-status',{status:'here'});
 });
 assert.equal(await page.locator('tbody tr').count(),6);
 await page.locator('ff-staff-status').getByRole('button',{name:'Here',exact:true}).click();
 assert.equal(await page.locator('tbody tr').count(),3);
 assert.equal(await page.locator('ff-staff-status strong').textContent(),'3');
 assert.match(await page.locator('tbody').textContent(),/On break/);assert.match(await page.locator('tbody').textContent(),/Leaving soon/);
 await page.locator('ff-staff-status').getByRole('button',{name:'Here',exact:true}).click();assert.equal(await page.locator('tbody tr').count(),6);
});

test('optional Table exclusion uses stable staff keys, not duplicate names, with no requests',async t=>{
 const page=await modularFixture(t);
 await page.evaluate(()=>{
  states['sensor.Taylor'].attributes.staff_key='present';states['sensor.Casey'].attributes.staff_key='scheduled';
  states['sensor.Casey'].attributes.shifts=[{id:1}];
  states['sensor.available'].attributes.rows=[{staff_key:'present',name:'Same Name',times:['All Day']},{staff_key:'scheduled',name:'Same Name',times:['All Day']},{staff_key:'free',name:'Same Name',times:['14:00 – 18:00']}];
  window.hass={...hass,states};window.table=addCard('ff-staff-table',{table_type:'availability'});
 });
 assert.equal(await page.locator('tbody tr').count(),3);
 await page.evaluate(()=>table.setConfig({...table.config,exclude_scheduled_here:true}));
 assert.equal(await page.locator('tbody tr').count(),1);assert.match(await page.locator('tbody').textContent(),/14:00/);
 await page.evaluate(()=>table.setConfig({...table.config,exclude_scheduled_here:false}));assert.equal(await page.locator('tbody tr').count(),3);
 assert.equal(await page.evaluate(()=>wsCalls.length),0);
 const fields=await page.evaluate(()=>{const editor=customElements.get('ff-staff-table').getConfigElement();editor.setConfig({});return [...editor.shadowRoot.querySelectorAll('input')].map(n=>n.getAttribute('aria-label'));});
 assert.ok(fields.includes('Exclude Staff already Scheduled/Here'));
});

test('Terminal Start Break is green/play and End Break is yellow/pause',async t=>{
 const page=await fixture(t);await page.evaluate(()=>window.status='here');await pin(page);
 const start=page.getByRole('button',{name:'START BREAK',exact:true});assert.match(await start.getAttribute('class'),/green/);assert.equal(await start.locator('svg path').getAttribute('d'),'M8 4l12 8-12 8Z');
 await start.click();await page.getByRole('button',{name:'Done',exact:true}).click();await pin(page);
 const end=page.getByRole('button',{name:'END BREAK',exact:true});assert.match(await end.getAttribute('class'),/yellow/);assert.equal(await end.evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(234, 179, 8)');assert.equal(await end.locator('svg path').getAttribute('d'),'M7 4v16M17 4v16');
});

test('legacy Clocked In status card is retired rather than becoming a duplicate Here',async t=>{
 const page=await modularFixture(t);await page.evaluate(()=>{window.old=addCard('ff-staff-status',{status:'all'});});
 assert.equal(await page.locator('ff-staff-status').isVisible(),false);
});

test('linked tables ignore saved defaults until a Status card is selected',async t=>{
 const page=await modularFixture(t);await page.evaluate(()=>{window.table=addCard('ff-staff-table',{filter:'gone'});window.counter=addCard('ff-staff-status',{status:'gone'});});
 assert.equal(await page.locator('tbody tr').count(),4);
 await page.locator('ff-staff-status').getByRole('button',{name:'Gone',exact:true}).click();assert.equal(await page.locator('tbody tr').count(),2);
 await page.locator('ff-staff-status').getByRole('button',{name:'Gone',exact:true}).click();assert.equal(await page.locator('tbody tr').count(),4);
});

async function sicknessFixture(t,width=1440){
 const page=await modularFixture(t,width);
 await page.evaluate(()=>{
  hass.user={id:'staff',is_admin:false};
  Object.assign(states['sensor.count_present'].attributes,{sickness_supported:true,attendance_date:'2026-12-29'});
  for(const [key,state] of Object.entries(states))if(state.attributes.rotacloud_kind==='staff')state.attributes.staff_key=key==='sensor.Alex'?'1':key;
  window.sicknessMode='success';
  hass.callWS=async msg=>{wsCalls.push(msg);if(sicknessMode==='uncertain')throw Error('connection lost');
   await new Promise(r=>setTimeout(r,30));
   states['sensor.Alex']={...states['sensor.Alex'],state:'sickness',attributes:{...states['sensor.Alex'].attributes,sickness:true,hide_from_today:true}};
   states['sensor.on_leave'].attributes.rows.push({staff_key:'1',name:'Alex',times:['All Day'],status:'sickness'});
   for(const c of cards)c.hass={...hass,states:{...states}};
   return {status:'recorded',date:msg.date};
  };
  window.table=addCard('ff-staff-table');window.leave=addCard('ff-staff-table',{table_type:'leave'});
 });return page;
}

test('signed-in staff can confirm all-day sickness once; cancel makes no API call',async t=>{
 const page=await sicknessFixture(t,390);
 const table=page.locator('ff-staff-table').first();
 await table.getByRole('button',{name:'Late — Alex: Sickness options',exact:true}).click();
 const dialog=table.getByRole('dialog');
 assert.match(await dialog.textContent(),/Alex.*29 December 2026.*all day/);
 if(process.env.FF_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.FF_SCREENSHOT_DIR,'sickness-confirm-mobile.png'),fullPage:true});
 await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.equal(await page.evaluate(()=>wsCalls.length),0);
 await table.getByRole('button',{name:'Late — Alex: Sickness options',exact:true}).click();
 await page.evaluate(()=>{const button=table.shadowRoot.querySelector('.dialog-confirm');button.click();button.click();});
 await table.getByRole('status').waitFor();
 assert.deepEqual(await page.evaluate(()=>wsCalls),[{type:'rotacloud_attendance/sickness',entry_id:'entry-a',staff_key:'1',date:'2026-12-29'}]);
 assert.equal(await table.getByRole('button',{name:'Late — Alex: Sickness options',exact:true}).count(),0);
 assert.equal(await table.locator('tbody tr').count(),3);
 const pill=page.locator('ff-staff-table').nth(1).locator('.pill.sickness');
 assert.equal(await pill.textContent(),'Sickness');
 assert.equal(await pill.locator('svg').count(),1);
 assert.equal(await pill.evaluate(x=>getComputedStyle(x).color),'rgb(245, 184, 39)');
 if(process.env.FF_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.FF_SCREENSHOT_DIR,'sickness-saved-mobile.png'),fullPage:true});
});

test('uncertain sickness response blocks a repeated tap and shows reconciliation message',async t=>{
 const page=await sicknessFixture(t);
 await page.evaluate(()=>{sicknessMode='uncertain';});
 const table=page.locator('ff-staff-table').first();
 await table.getByRole('button',{name:'Late — Alex: Sickness options',exact:true}).click();
 await table.getByRole('dialog').getByRole('button',{name:'Mark as Sickness',exact:true}).click();
 await table.getByText('Outcome unknown. Check RotaCloud before trying again.',{exact:true}).waitFor();
 assert.equal(await table.getByRole('button',{name:'Late — Alex: Sickness options',exact:true}).isDisabled(),true);
 assert.equal(await page.evaluate(()=>wsCalls.length),1);
});

test('staff who clocked today retain attendance and a secondary Sickness pill',async t=>{
 const page=await sicknessFixture(t);
 await page.evaluate(()=>{states['sensor.Taylor'].attributes.sickness=true;for(const c of cards)c.hass={...hass,states:{...states}};});
 const row=page.locator('ff-staff-table').first().locator('tbody tr').filter({hasText:'Taylor'});
 assert.equal(await row.locator('.pill.status').textContent(),'Here');
 assert.equal(await row.locator('.pill.sickness').textContent(),'Sickness');
 assert.equal(await row.getByRole('button').count(),2);
 await row.getByRole('button',{name:'Here — Taylor: Sickness options',exact:true}).click();
 const dialog=page.locator('ff-staff-table').first().getByRole('dialog');
 assert.match(await dialog.textContent(),/already recorded for Taylor/);
 assert.equal(await dialog.getByRole('button',{name:'Mark as Sickness',exact:true}).count(),0);
 await dialog.getByRole('button',{name:'Close',exact:true}).click();
 await row.getByRole('button',{name:'Sickness — Taylor: Sickness options',exact:true}).click();
 await dialog.getByRole('button',{name:'Close',exact:true}).click();
 assert.equal(await page.evaluate(()=>wsCalls.length),0);
});


test('every Today attendance status opens Sickness options by keyboard or click, with no name buttons',async t=>{
 const page=await sicknessFixture(t);
 const table=page.locator('ff-staff-table').first();
 assert.equal(await table.locator('tbody td:first-child button').count(),0);
 assert.equal(await table.locator('.sickness-action').count(),0);
 for(const [state,label]of [['due','Due'],['late','Late'],['here','Here'],['break','On break'],['leaving','Leaving'],['gone','Gone']]){
  await page.evaluate(state=>{states['sensor.Alex']={...states['sensor.Alex'],state};window.table.hass={...hass,states:{...states}};},state);
  const pill=table.getByRole('button',{name:label+' — Alex: Sickness options',exact:true});
  assert.equal(await pill.textContent(),label);
  assert.equal(await pill.getAttribute('aria-haspopup'),'dialog');
  await pill.focus();await page.keyboard.press(state==='due'?'Space':'Enter');
  const dialog=table.getByRole('dialog');await dialog.waitFor();
  assert.match(await dialog.textContent(),/Alex.*29 December 2026/);
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
 }
 assert.equal(await page.evaluate(()=>wsCalls.length),0);
 // Action follows the Status column even when Staff is hidden or columns reordered.
 await page.evaluate(()=>window.table.setConfig({columns:['clock_in','status'],use_group:false}));
 await table.getByRole('button',{name:'Gone — Alex: Sickness options',exact:true}).click();
 await table.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
 await page.evaluate(()=>window.table.setConfig({columns:['staff','clock_in']}));
 assert.equal(await table.locator('.status-action').count(),0);
 assert.equal(await page.evaluate(()=>wsCalls.length),0);
});

test('On Leave pills use API category names with generic fallback, multiple types and safe text',async t=>{
 const page=await modularFixture(t,390);
 await page.evaluate(()=>{
  states['sensor.on_leave'].attributes.rows=[
   {name:'Holiday staff',times:['All Day'],leave_types:['Holiday']},
   {name:'Compassionate staff',times:['09:00 – 13:00'],leave_types:['Compassionate']},
   {name:'Other staff',times:['All Day'],leave_types:['Other']},
   {name:'Custom staff',times:['All Day'],leave_types:['Custom Venue Leave']},
   {name:'Missing type',times:['All Day']},
   {name:'Mixed staff',times:['AM · exact times not provided','PM · exact times not provided'],status:'sickness',leave_types:['Holiday','Sickness','Holiday']},
   {name:'Safe text',times:['All Day'],leave_types:['<img src=x onerror="window.injected=true">']}
  ];
  window.leave=addCard('ff-staff-table',{table_type:'leave',sort_by:'staff'});
  window.available=addCard('ff-staff-table',{table_type:'availability'});
 });
 const table=page.locator('ff-staff-table').first();
 for(const [staff,labels]of [['Holiday staff',['Holiday']],['Compassionate staff',['Compassionate']],['Other staff',['Other']],['Custom staff',['Custom Venue Leave']],['Missing type',['On Leave']],['Mixed staff',['Holiday','Sickness']]]){
  const row=table.locator('tbody tr').filter({hasText:staff});
  assert.deepEqual(await row.locator('.pill').allTextContents(),labels);
 }
 const sickness=table.locator('tbody tr').filter({hasText:'Mixed staff'}).locator('.pill.sickness');
 assert.equal(await sickness.evaluate(x=>getComputedStyle(x).color),'rgb(245, 184, 39)');
 assert.equal(await sickness.locator('svg').count(),1);
 assert.equal(await table.locator('tbody img').count(),0);
 assert.equal(await page.evaluate(()=>Boolean(window.injected)),false);
 assert.match(await page.locator('ff-staff-table').nth(1).locator('.pill').textContent(),/Available/);
 assert.equal(await page.evaluate(()=>wsCalls.length),0);
 if(process.env.FF_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.FF_SCREENSHOT_DIR,'leave-types-mobile.png'),fullPage:true});
 await page.evaluate(()=>leave.setConfig({...leave.config,sort_by:'status'}));
 assert.match(await table.locator('tbody tr').first().textContent(),/^Safe text/);
});

test('terminal displays rejection stage and reason as safe text without success',async t=>{
 const page=await fixture(t,390);
 await page.evaluate(()=>{
  const original=card._hass.callWS;
  card.hass={...card._hass,callWS:async message=>{
   if(message.type.endsWith('/act'))throw {code:'terminal_error',message:'RotaCloud rejected terminal activation (HTTP 422). Missing terminal location. No attendance action was sent. <img src=x onerror="window.injected=true">'};
   return original(message);
  }};
 });
 await pin(page);
 await page.getByRole('button',{name:'CLOCK IN',exact:true}).click();
 await page.locator('.err').waitFor();
 assert.match(await page.locator('.err').textContent(),/terminal activation.*422.*Missing terminal location.*No attendance action was sent/);
 assert.equal(await page.locator('.err img').count(),0);
 assert.equal(await page.evaluate(()=>Boolean(window.injected)),false);
 assert.equal(await page.getByRole('heading',{name:'Clocked in',exact:true}).count(),0);
});

test('device location is requested only on action, is fresh, and accompanies all four actions',async t=>{
 const page=await fixture(t);assert.equal(await page.evaluate(()=>geoCalls.length),0);
 for(const action of ['CLOCK IN','START BREAK','END BREAK','CLOCK OUT']){
  await pin(page);await page.getByRole('heading',{name:'Hello, Alex'}).waitFor();
  const count=await page.evaluate(()=>geoCalls.length);
  await page.getByRole('button',{name:action,exact:true}).click();
  await page.getByRole('button',{name:'Done',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>geoCalls.length),count+1);
  const call=await page.evaluate(()=>calls.at(-1));
  assert.deepEqual(Object.keys(call.password).sort(),['accuracy','lat','lng','timestamp']);
  assert.equal(call.password.lat,51);assert.equal(call.password.accuracy,10);
  assert.deepEqual(await page.evaluate(()=>geoCalls.at(-1)),{enableHighAccuracy:true,maximumAge:0,timeout:10000});
  await page.getByRole('button',{name:'Done',exact:true}).click();
 }
});

test('location permissions, insecure context, unavailable, stale and invalid positions fail before act',async t=>{
 const page=await fixture(t);
 for(const mode of ['insecure','absent','denied','unavailable','timeout','stale','invalid','throw','oldserver']){
  await page.evaluate(mode=>{
   card.reset();Object.defineProperty(window,'isSecureContext',{value:mode!=='insecure',configurable:true});
   Object.defineProperty(navigator,'geolocation',{configurable:true,value:mode==='absent'?undefined:{getCurrentPosition(ok,fail){
    if(mode==='throw')throw new Error('fictional');
    if(['denied','unavailable','timeout'].includes(mode))return fail({code:{denied:1,unavailable:2,timeout:3}[mode]});
    ok({coords:{latitude:mode==='invalid'?NaN:51,longitude:-1,accuracy:10},timestamp:Date.now()-(mode==='stale'?61000:0)});
   }}});
  },mode);
  await pin(page);await page.getByRole('heading',{name:'Hello, Alex'}).waitFor();
  if(mode==='oldserver')await page.evaluate(()=>{delete card.person.device_location_required;});
  await page.getByRole('button',{name:'CLOCK IN',exact:true}).click();
  await page.getByRole('heading',{name:'Enter your PIN',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>calls.filter(c=>c.type.endsWith('/act')).length),0,mode);
  assert.ok(await page.locator('.err').textContent());
 }
});

test('cancel, disconnect, account and entry changes discard late device positions',async t=>{
 const page=await fixture(t);
 for(const change of ['cancel','disconnect','user','entry']){
  await page.evaluate(()=>{
   if(!card.isConnected)document.body.append(card);
   Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(ok){window.resolvePosition=()=>ok({coords:{latitude:51,longitude:-1,accuracy:10},timestamp:Date.now()});}}});
  });
  await pin(page);await page.getByRole('button',{name:'CLOCK IN',exact:true}).click();
  await page.getByText('Getting device location…',{exact:true}).waitFor();
  if(change==='cancel')await page.getByRole('button',{name:'Cancel',exact:true}).click();
  else await page.evaluate(change=>{
   if(change==='disconnect')card.remove();
   if(change==='user')card.hass={...card._hass,user:{id:'other'}};
   if(change==='entry')card.setConfig({entry_id:'other-entry'});
  },change);
  await page.evaluate(()=>resolvePosition());
  assert.equal(await page.evaluate(()=>calls.filter(c=>c.type.endsWith('/act')).length),0,change);
  assert.equal(await page.evaluate(()=>card.person),null);
 }
});

test('an unanswered permission prompt has a bounded deadline and no attendance write',async t=>{
 const page=await fixture(t);
 await page.evaluate(()=>{Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(){}}});});
 await page.clock.install();await pin(page);
 await page.getByRole('button',{name:'CLOCK IN',exact:true}).click();
 await page.clock.fastForward(12001);
 await page.getByText(/Device location timed out/).waitFor();
 assert.equal(await page.evaluate(()=>calls.filter(c=>c.type.endsWith('/act')).length),0);
});

test('disabled GPS clocks all four actions over HTTP without calling any location API',async t=>{
 const page=await fixture(t);
 await page.evaluate(()=>{
  Object.defineProperty(window,'isSecureContext',{value:false,configurable:true});
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(){throw new Error('GPS must never be requested');}}});
  const original=card._hass.callWS;
  card.hass={...card._hass,callWS:async msg=>{
   const result=await original(msg);
   if(msg.type.endsWith('/identify'))result.device_location_required=false;
   return result;
  }};
 });
 for(const action of ['CLOCK IN','START BREAK','END BREAK','CLOCK OUT']){
  await pin(page);await page.getByRole('heading',{name:'Hello, Alex'}).waitFor();
  await page.getByRole('button',{name:action,exact:true}).click();
  await page.getByRole('button',{name:'Done',exact:true}).waitFor();
  const msg=await page.evaluate(()=>calls.at(-1));
  assert.equal(Object.hasOwn(msg,'password'),false);
  assert.equal(await page.getByText('Getting device location…',{exact:true}).count(),0);
  await page.getByRole('button',{name:'Done',exact:true}).click();
 }
 assert.equal(await page.evaluate(()=>geoCalls.length),0);
 assert.equal(await page.evaluate(()=>calls.filter(c=>c.type.endsWith('/act')).length),4);
});
