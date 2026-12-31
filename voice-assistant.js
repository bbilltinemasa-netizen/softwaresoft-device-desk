(function(root){
  'use strict';
  const clean=s=>String(s||'').trim().replace(/[.!?]+$/,'').trim();
  const norm=s=>clean(s).toLowerCase().replace(/\s+/g,' ');
  const small={zero:0,oh:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,
    ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,
    twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
  function parseNumber(value){
    const s=norm(value).replace(/(?:xaf|xof|francs?|dollars?|hours?|hrs?)$/,'').trim();
    if(/^\d[\d,]*(?:\.\d+)?$/.test(s))return Number(s.replace(/,/g,''));
    if(s.includes(' point ')){
      const parts=s.split(' point ');
      if(parts.length!==2)return null;
      const whole=parseNumber(parts[0]),fraction=parts[1].split(/\s+/).map(w=>/^\d$/.test(w)?w:small[w]);
      if(whole===null||fraction.some(n=>n===undefined||n>9))return null;
      return Number(whole+'.'+fraction.join(''));
    }
    let total=0,part=0,found=false;
    for(const w of s.replace(/-/g,' ').split(/\s+/)){
      if(w==='and')continue;
      if(w in small){part+=small[w];found=true}
      else if(w==='hundred'&&part){part*=100;found=true}
      else if(w==='thousand'&&part){total+=part*1000;part=0;found=true}
      else if(w==='million'&&part){total+=part*1000000;part=0;found=true}
      else return null;
    }
    return found?total+part:null;
  }
  function parsePhone(value){
    let s=norm(value).replace(/^plus\s*/,'+').replace(/\b(zero|oh|one|two|three|four|five|six|seven|eight|nine)\b/g,w=>String(small[w]));
    if(!/^[+\d\s().-]+$/.test(s))return null;
    const digits=s.replace(/\D/g,'');
    return digits.length>=7&&digits.length<=15?(s.startsWith('+')?'+':'')+digits:null;
  }
  const labels=[
    ['customer','customer name|client name|customer|client'],
    ['contact','whatsapp number|phone number|contact number|contact'],
    ['model','device model|phone model|device|model'],
    ['serviceType','service type|service'],
    ['issue','service details|client request|issue|details'],
    ['labor','agreed amount|service charge|price|amount'],
    ['deposit','deposit received|deposit'],
    ['durationHours','turnaround hours|target hours|duration|turnaround'],
    ['message','client message|client update|reason|message'],
    ['notes','internal notes|notes'],
    ['status','job status|status']
  ];
  const labelPattern=labels.flatMap(x=>x[1].split('|')).sort((a,b)=>b.length-a.length).join('|');
  const labelMatchers=labels.map(([key,pattern])=>[key,new RegExp('^(?:'+pattern+')$','i')]);
  function parseFields(text){
    const s=clean(text).replace(/^(?:fill in|set|enter)\s+/i,'');
    const re=new RegExp('(?:^|[,;]\\s*|\\s+and\\s+|\\s+(?=(?:customer name|device model|service type|agreed amount|deposit received|whatsapp number|internal notes|service details)\\b))('+labelPattern+')\\s+(?:is\\s+|to\\s+)?','gi');
    const matches=[...s.matchAll(re)],out=[];
    for(let i=0;i<matches.length;i++){
      const m=matches[i],key=labelMatchers.find(([,r])=>r.test(m[1]))?.[0];
      const value=clean(s.slice(m.index+m[0].length,i+1<matches.length?matches[i+1].index:s.length)).replace(/[,;]$/,'').trim();
      if(key&&value)out.push({key,value});
    }
    return out;
  }
  const pages={'dashboard':'Dashboard','phone catalog':'Phone catalog','catalog':'Phone catalog','repair jobs':'Repair jobs',
    'jobs':'Repair jobs','services':'Services','collection log':'Collection log','calendar':'Service calendar',
    'service calendar':'Service calendar','promotions':'Promotion services','promotion services':'Promotion services',
    'invoices':'Invoices','settings':'Settings','update resources':'Update resources'};
  function parseIntent(text){
    const s=norm(text).replace(/^(?:please|hey desk|desk assistant|soft control|i want to|can you|could you)\s*[, ]\s*/,'');
    if(/^(?:help|what can you do|commands)$/.test(s))return {type:'help'};
    if(/^(?:previous jobs|recent jobs|job history|show (?:previous|recent) jobs|read (?:previous|recent) jobs)$/.test(s))return {type:'recent'};
    if(/^(?:time left|hours left|active jobs|jobs in progress|show active jobs|what jobs are left)$/.test(s))return {type:'remaining'};
    const timing=s.match(/^(?:time left|hours left|time remaining)(?:\s+for)?\s+(.+)$/);
    if(timing)return {type:'timing',query:timing[1]};
    if(/^(?:new intake|new job|register (?:a |an |new |a new )?(?:phone|device|job)|start (?:a |new )?(?:job|intake|registration))$/.test(s))return {type:'intake'};
    if(/^(?:review|review registration|review intake|review job)$/.test(s))return {type:'review'};
    if(/^(?:next|next field)$/.test(s))return {type:'next'};
    if(/^(?:skip|skip field)$/.test(s))return {type:'skip'};
    if(/^(?:stop listening|stop microphone|stop voice)$/.test(s))return {type:'stop'};
    const selection=s.match(/^select (?:number )?(\d+|one|two|three|four|five)$/);
    if(selection)return {type:'select',index:parseNumber(selection[1])};
    const page=s.match(/^(?:open|show|go to)\s+(.+)$/);
    if(page&&pages[page[1]])return {type:'page',page:pages[page[1]]};
    const actions=[
      [/^(?:update progress|service progress)(?:\s+for)?\s+(.+)$/,'progress'],
      [/^(?:issue receipt|issue outcome)(?:\s+for)?\s+(.+)$/,'outcome'],
      [/^(?:create invoice|invoice)(?:\s+for)?\s+(.+)$/,'invoice'],
      [/^(?:client update|send client update)(?:\s+for)?\s+(.+)$/,'update'],
      [/^(?:edit job|open job)(?:\s+for)?\s+(.+)$/,'edit'],
      [/^(?:intake receipt|show receipt)(?:\s+for)?\s+(.+)$/,'receipt']
    ];
    for(const [re,type] of actions){const m=s.match(re);if(m)return {type,query:m[1]}}
    return null;
  }
  const api={clean,norm,parseNumber,parsePhone,parseFields,parseIntent,pages};
  if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
  if(!root.document)return;
  const doc=root.document,dialog=doc.getElementById('modal'),modalBody=doc.getElementById('modalBody');
  if(!dialog||!modalBody)return;
  const node=(tag,attrs={},...children)=>el(tag,attrs,...children);
  const button=(label,fn,cls='ghost')=>btn(label,fn,cls);
  const recognitionClass=root.SpeechRecognition||root.webkitSpeechRecognition;
  const isIPad=/iPad/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  let panel=null,active=false,listening=false,recognizer=null,speaking=false,restartTimer=0,spokenId=0,greetOnStart=false,dictationMode=false,startTimer=0;
  let guided=false,step=0,filled=new Set(),pendingChoice=null;
  const steps=[
    ['customer','What is the client name?'],['contact','What is the client WhatsApp number, including country code?'],
    ['model','What is the phone model?'],['serviceType','Which service is requested?'],
    ['issue','Describe the service request.'],['labor','What is the agreed amount?'],
    ['deposit','How much was deposited? Say skip to keep zero.'],
    ['durationHours','What is the turnaround in hours? Say skip to keep the current value.']
  ];
  function canUse(){return workspaceSync?.getAccess().state==='approved'}
  function currentForm(){return dialog.open?modalBody.querySelector('form'):null}
  function intakeForm(){const f=currentForm();return f?.elements.namedItem('customer')&&f?.elements.namedItem('serviceType')?f:null}
  function optionValue(control,value){
    const q=norm(value),opts=[...control.options].filter(o=>o.value);
    const aliases={'frp':'frp service','mdm':'mdm service','network unlock':'network unlock service',
      'imei check':'imei check service','icloud creation':'icloud creation service','file transfer':'file transfer service',
      'completed':'completed','pending':'pending','unavailable':'not available','in progress':'in repair'};
    const target=aliases[q]||q;
    const exact=opts.filter(o=>norm(o.value)===target||norm(o.textContent)===target);
    if(exact.length===1)return exact[0].value;
    const partial=opts.filter(o=>norm(o.value).includes(target)||norm(o.textContent).includes(target));
    return target&&partial.length===1?partial[0].value:null;
  }
  function setField(key,value){
    const f=intakeForm();
    let control=f?.elements.namedItem(key);
    if(!control&&dialog.open){
      const title=doc.getElementById('modalTitle').textContent;
      if(['Update service progress','Issue service outcome'].includes(title)){
        if(key==='status')control=modalBody.querySelector('select[aria-label="Current service stage"],select[aria-label="Service outcome"]');
        if(key==='message')control=modalBody.querySelector('textarea');
      }
      if(title==='Send client update'&&key==='message')control=modalBody.querySelector('textarea');
      if(title==='Create invoice'&&key==='labor')control=modalBody.querySelector('[name="charge"]');
    }
    if(!control||control.disabled||control.readOnly)return 'That field is unavailable in the current form. Open the relevant form first.';
    let v=clean(value);
    if(key==='contact'){v=parsePhone(v);if(!v)return 'Please give a phone number with 7 to 15 digits.'}
    if(['labor','deposit','durationHours'].includes(key)){
      v=parseNumber(v);
      if(v===null||v<0||(key==='labor'&&v<=0)||(key==='durationHours'&&v<.25))return 'Please give a valid number for '+key+'.';
    }
    if(control.tagName==='SELECT'){
      v=optionValue(control,v);if(v===null)return 'I could not match that option. Choose one from the form.';
    }
    control.value=String(v);
    control.dispatchEvent(new Event('input',{bubbles:true}));
    control.dispatchEvent(new Event('change',{bubbles:true}));
    filled.add(key);
    return '';
  }
  function nextQuestion(){
    while(step<steps.length&&filled.has(steps[step][0]))step++;
    if(step>=steps.length){guided=false;return 'The intake is ready for review. Say “review registration” to check and sign.'}
    return steps[step][1];
  }
  function jobTimeText(job){
    const t=serviceTiming(job);
    if(t.finished)return job.status;
    if(!Number.isFinite(t.deadline))return 'No time target set';
    const remaining=t.deadline-Date.now();
    if(remaining<=0)return 'Waiting for administrator approval';
    return clockDuration(remaining,true)+' remaining';
  }
  function spokenTime(job){
    const t=serviceTiming(job);
    if(t.finished)return job.status;
    if(!Number.isFinite(t.deadline))return 'No time target set';
    const minutes=Math.ceil((t.deadline-Date.now())/60000);
    if(minutes<=0)return 'Waiting for administrator approval';
    const hours=Math.floor(minutes/60),rest=minutes%60;
    return [hours?hours+' hour'+(hours===1?'':'s'):'',rest?rest+' minute'+(rest===1?'':'s'):''].filter(Boolean).join(' and ')+' remaining';
  }
  function recentJobs(activeOnly=false,query=''){
    let jobs=[...state.jobs].reverse();
    if(activeOnly)jobs=jobs.filter(j=>!finishedStatuses.includes(j.status));
    if(query)jobs=jobs.filter(j=>[j.customer,j.model,j.receiptNumber].some(v=>norm(v).includes(query)));
    return jobs;
  }
  function describeJobs(activeOnly=false,query=''){
    const jobs=recentJobs(activeOnly,query);
    if(!jobs.length)return query?'No matching jobs.':'There are no '+(activeOnly?'active':'previous')+' jobs.';
    const lines=jobs.slice(0,5).map(j=>[j.model,j.customer,spokenTime(j)].filter(Boolean).join(', '));
    return (activeOnly?'Active jobs':'Recent jobs')+'. '+lines.join('. ')+'.'+(jobs.length>5?' Showing the latest five.':'');
  }
  function drawRecent(){
    const list=panel?.querySelector('[data-voice-jobs]');if(!list||!active||!canUse())return;
    const jobs=recentJobs().slice(0,5);
    list.replaceChildren(...(jobs.length?jobs.map(j=>node('div',{class:'voice-job-row'},
      node('strong',{},j.model||'Device'),node('small',{},(j.customer||'Client')+' · '+jobTimeText(j)))):[node('p',{class:'muted'},'No jobs registered yet.')]));
  }
  function openJobAction(type,j){
    if(['progress','outcome','update','edit'].includes(type)&&!workspaceSync.can('jobs'))return 'Your account cannot change jobs.';
    if(type==='invoice'&&!workspaceSync.can('invoices'))return 'Your account cannot create invoices.';
    if(type==='progress')updateServiceProgress(j);
    else if(type==='outcome')issueOutcome(j);
    else if(type==='invoice')invoiceForm(j);
    else if(type==='update')clientUpdateForm(j);
    else if(type==='edit'){guided=false;filled.clear();jobForm(j)}
    else if(type==='receipt')receiptDetail(j);
    return 'Opened '+({progress:'service progress',outcome:'the outcome receipt',invoice:'the invoice',update:'the client update',edit:'the job editor',receipt:'the intake receipt'}[type])+'. Review the form before saving.';
  }
  function findJob(type,query){
    const q=norm(query);
    const jobs=state.jobs.filter(j=>[j.receiptNumber,j.customer,j.model].some(v=>norm(v).includes(q)));
    if(!q||!jobs.length)return 'No matching job. Try a receipt number, client name or device model.';
    if(jobs.length===1)return openJobAction(type,jobs[0]);
    pendingChoice={type,jobs:jobs.slice(0,8)};
    return 'Several jobs match. '+pendingChoice.jobs.map((j,i)=>(i+1)+'. '+j.model+', '+j.customer+', '+(j.receiptNumber||'no receipt number')).join('. ')+'. Say select and the number.';
  }
  function execute(text){
    if(!canUse())return 'Sign in to use the assistant.';
    const intent=parseIntent(text);
    if(intent){
      if(intent.type==='help')return 'Say register a phone, previous jobs, hours left, open services, update progress for a receipt number, issue receipt for a client, or create invoice for a device. In a form, say the field name followed by its value.';
      if(intent.type==='recent')return describeJobs();
      if(intent.type==='remaining')return describeJobs(true);
      if(intent.type==='timing')return describeJobs(false,intent.query);
      if(intent.type==='stop'){stopListening();return 'Microphone stopped.'}
      if(intent.type==='select'){
        const choice=pendingChoice,job=choice?.jobs[intent.index-1];
        if(!job)return 'Choose a number from the matching jobs.';
        pendingChoice=null;return openJobAction(choice.type,job);
      }
      if(intent.type==='intake'||intent.type==='page'||['progress','outcome','invoice','update','edit','receipt'].includes(intent.type)){
        if(dialog.open)return 'Close the current form first, or use its buttons to finish or cancel it.';
        pendingChoice=null;guided=false;filled.clear();step=0;
        if(intent.type==='intake'){
          if(!workspaceSync.can('jobs'))return 'Your account cannot register jobs.';
          jobForm();guided=true;return nextQuestion();
        }
        if(intent.type==='page'){navigate(intent.page);return 'Opened '+intent.page+'.'}
        return findJob(intent.type,intent.query);
      }
      if(intent.type==='review'){
        const f=intakeForm();
        if(f){if(!f.reportValidity())return 'Complete the required fields first.';guided=false;f.requestSubmit();return 'Review the details and have the client authorize and sign the receipt.'}
        const submit=currentForm()?.querySelector('button[type="submit"]');
        if(submit){submit.focus();return 'Review the form and use its button to confirm.'}
        return 'Open a form first.';
      }
      if(intent.type==='next')return guided?nextQuestion():'Open a new intake to start guided registration.';
      if(intent.type==='skip'){
        if(!guided||!['deposit','durationHours','notes'].includes(steps[step]?.[0]))return 'This detail is required. Please answer the question.';
        filled.add(steps[step][0]);return nextQuestion();
      }
    }
    const fields=parseFields(text);
    if(fields.length){
      for(const {key,value} of fields){const error=setField(key,value);if(error)return error}
      return guided?nextQuestion():'Updated the form. Review the fields before saving.';
    }
    if(guided&&intakeForm()){
      const key=steps[step]?.[0];if(!key)return nextQuestion();
      const error=setField(key,text);return error||nextQuestion();
    }
    return 'I did not recognize that command. Say help to hear the available commands.';
  }
  function mount(){
    if(!panel)return;
    if(dialog.open)dialog.insertBefore(panel,modalBody);
    else if(panel.parentElement!==doc.body)doc.body.append(panel);
    panel.hidden=!active;
  }
  function reply(message){
    if(!panel)return;
    panel.querySelector('[data-voice-reply]').textContent=message;
    if((!listening&&!dictationMode)||!panel.querySelector('[data-voice-speak]').checked||!root.speechSynthesis||!root.SpeechSynthesisUtterance)return;
    speaking=true;const id=++spokenId;
    if(recognizer){try{recognizer.abort()}catch{}}
    root.speechSynthesis.cancel();
    const utterance=new root.SpeechSynthesisUtterance(message);
    utterance.lang=panel.querySelector('[data-voice-lang]').value;
    const done=()=>{if(id!==spokenId)return;speaking=false;queueListen()};
    utterance.onend=done;utterance.onerror=done;root.speechSynthesis.speak(utterance);
  }
  function runCommand(text){
    if(!clean(text))return;
    panel.querySelector('[data-voice-heard]').textContent=clean(text);
    reply(execute(text));mount();drawRecent();
    if(dictationMode)panel.querySelector('.voice-command input').focus();
  }
  function queueListen(){
    clearTimeout(restartTimer);
    if(listening&&!speaking&&!doc.hidden)restartTimer=setTimeout(startRecognition,450);
  }
  function startRecognition(){
    if(!listening||speaking||doc.hidden||!recognitionClass)return;
    const r=new recognitionClass();recognizer=r;
    r.lang=panel.querySelector('[data-voice-lang]').value;r.continuous=false;r.interimResults=false;
    clearTimeout(startTimer);
    startTimer=setTimeout(()=>{if(recognizer===r&&listening)offerDictation('Speech recognition did not start. Use keyboard dictation or open the desk in Safari.')},10000);
    r.onstart=()=>{clearTimeout(startTimer);if(greetOnStart){greetOnStart=false;reply('Soft Control Assistant is ready. What would you like to register? You can also ask for previous jobs or hours left.')}};
    r.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)runCommand(e.results[i][0].transcript)};
    r.onerror=e=>{
      if(['not-allowed','service-not-allowed','audio-capture','network','language-not-supported'].includes(e.error))
        offerDictation(e.error==='not-allowed'?'Microphone or speech permission was denied. Use Safari website settings or keyboard dictation.':
          'The browser speech service is unavailable. Use keyboard dictation or open the desk in Safari.');
    };
    r.onend=()=>{clearTimeout(startTimer);if(recognizer===r)recognizer=null;queueListen()};
    try{r.start();panel.querySelector('[data-voice-state]').textContent='Listening…'}
    catch{queueListen()}
  }
  function stopListening(){
    listening=false;speaking=false;greetOnStart=false;spokenId++;clearTimeout(restartTimer);clearTimeout(startTimer);
    if(recognizer){try{recognizer.abort()}catch{}recognizer=null}
    root.speechSynthesis?.cancel();
    if(panel){panel.querySelector('[data-voice-mic]').textContent='Enable microphone';panel.querySelector('[data-voice-state]').textContent='Microphone off'}
  }
  function offerDictation(message){
    stopListening();dictationMode=true;
    panel.querySelector('[data-voice-state]').textContent='Keyboard dictation ready';
    panel.querySelector('[data-voice-reply]').textContent=message+' Tap the command field, then the microphone on your keyboard. Speak and tap Send.';
    panel.querySelector('[data-voice-dictation-help]').hidden=false;
  }
  function useDictation(){
    offerDictation('Keyboard dictation is ready.');
    reply('What would you like to register? You can also ask for previous jobs or hours left.');
    panel.querySelector('.voice-command input').focus();
  }
  function closeAssistant(){
    stopListening();dictationMode=false;active=false;guided=false;pendingChoice=null;filled.clear();step=0;
    if(panel){
      panel.querySelector('[data-voice-heard]').textContent='';
      panel.querySelector('[data-voice-jobs]').replaceChildren();
      panel.querySelector('[data-voice-reply]').textContent='Say “register a phone” to start, or “help” for commands.';
      panel.querySelector('.voice-command input').value='';mount();
    }
  }
  function toggleMic(){
    if(listening){stopListening();return}
    if(!recognitionClass){offerDictation('Speech recognition is unavailable in this browser.');return}
    dictationMode=false;listening=true;greetOnStart=true;panel.querySelector('[data-voice-mic]').textContent='Stop microphone';startRecognition();
  }
  function open(){
    if(!canUse())return;
    if(!panel){
      const mic=button('Enable microphone',toggleMic,'desk-primary');mic.dataset.voiceMic='';
      const close=button('Close',closeAssistant);
      const stateLabel=node('span',{class:'voice-state','data-voice-state':''},'Microphone off');
      const lang=node('select',{'data-voice-lang':'','aria-label':'Speech language'},
        node('option',{value:'en-GB'},'English (UK)'),node('option',{value:'en-US'},'English (US)'));
      const speak=node('input',{type:'checkbox','data-voice-speak':'',checked:true});
      const input=node('input',{type:'text',placeholder:'Type a command or answer','aria-label':'Voice assistant command',autocomplete:'off'});
      const command=node('form',{class:'voice-command'},input,node('button',{type:'submit'},'Send'));
      command.onsubmit=e=>{e.preventDefault();const v=input.value;input.value='';runCommand(v)};
      const dictationHelp=node('div',{class:'voice-dictation-help','data-voice-dictation-help':'',hidden:!isIPad},
        node('strong',{},'iPad keyboard dictation'),
        node('p',{},'Tap Use keyboard dictation, then tap the microphone on the iPad keyboard. Speak your command and tap Send.'),
        node('p',{},'If the keyboard microphone is missing, enable Dictation in Settings → General → Keyboard. For browser voice, open this desk in Safari and set its Website Settings → Microphone to Ask or Allow.'));
      panel=node('section',{class:'voice-panel',role:'region','aria-label':'Soft Control Assistant'},
        node('div',{class:'voice-panel-head'},node('strong',{},'🎙 SOFT CONTROL ASSISTANT'),close),
        node('p',{class:'muted'},'Speak naturally using the supported commands. Your browser may send audio to its speech service.'),
        node('div',{class:'voice-controls'},mic,stateLabel,lang),
        node('label',{class:'voice-speak'},speak,' Read replies aloud'),
        node('p',{class:'voice-heard','data-voice-heard':''}),
        node('p',{class:'voice-reply','data-voice-reply':'',role:'status','aria-live':'polite'},'Say “register a phone” to start, or “help” for commands.'),
        command,button('Use keyboard dictation',useDictation),dictationHelp,button('Show commands',()=>reply(execute('help'))),
        node('details',{class:'voice-recent'},node('summary',{},'Recent jobs and time left'),node('div',{'data-voice-jobs':''})));
    }
    active=true;mount();drawRecent();
  }
  root.DeskVoice={mount,open,close:closeAssistant};
  const top=doc.querySelector('.top-actions');
  if(top){const b=button('🎙 Soft Control',open,'ghost voice-trigger');b.setAttribute('aria-label','Open Soft Control Assistant');top.prepend(b)}
  doc.getElementById('voiceModalOpen')?.addEventListener('click',open);
  dialog.addEventListener('close',()=>{guided=false;pendingChoice=null;mount()});
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden)closeAssistant()});
  setInterval(drawRecent,15000);
})(typeof globalThis!=='undefined'?globalThis:this);
