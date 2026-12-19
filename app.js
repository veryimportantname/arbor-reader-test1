(() => {
  const synth = window.speechSynthesis;
  const $ = id => document.getElementById(id);
  const textInput = $('text-input'), voiceSelect = $('voice-select');
  const play = $('play-button'), pause = $('pause-button'), stop = $('stop-button');
  const status = $('status'), progressBar = $('progress-bar'), progressLabel = $('progress-label');
  const rate = $('rate-range'), pitch = $('pitch-range'), pauseScale = $('pause-range');
  let voices = [], chunks = [], current = 0, paused = false, runToken = 0;

  function setStatus(value){ status.textContent = value; }
  function updateControls(running){ play.disabled = running && !paused; pause.disabled = !running; stop.disabled = !running; pause.textContent = paused ? '▶ Resume' : 'Ⅱ Pause'; }
  function updateProgress(){ const pct = chunks.length ? Math.round(current / chunks.length * 100) : 0; progressBar.style.width = pct + '%'; progressLabel.textContent = pct + '%'; }
  function loadVoices(){
    voices = synth ? synth.getVoices() : [];
    const old = voiceSelect.value; voiceSelect.innerHTML = '';
    if(!voices.length){ const o=document.createElement('option');o.value='';o.textContent='No browser voices found';voiceSelect.append(o);return; }
    voices.forEach((v,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=`${v.name} (${v.lang})${v.default?' — Default':''}`;voiceSelect.append(o);});
    const preferred = voices.findIndex(v => /en/i.test(v.lang) && /natural|premium|enhanced/i.test(v.name));
    voiceSelect.value = old !== '' && voices[Number(old)] ? old : String(preferred >= 0 ? preferred : Math.max(0,voices.findIndex(v=>v.default)));
  }
  function splitText(text){
    const paragraphs = text.split(/\n\s*\n/).map(s=>s.trim()).filter(Boolean);
    const output=[];
    paragraphs.forEach((p,pi)=>{
      const sentences=p.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g)||[p];
      sentences.forEach(s=>{const clean=s.trim();if(clean)output.push({text:clean,delay:0});});
      if($('paragraph-pauses').checked && pi < paragraphs.length-1) output.push({text:'',delay:700*Number(pauseScale.value)});
    });
    return output;
  }
  function speakNext(token){
    if(token!==runToken || paused)return;
    if(current>=chunks.length){setStatus('Finished');updateControls(false);updateProgress();return;}
    const item=chunks[current];
    if(item.delay){current++;updateProgress();window.setTimeout(()=>speakNext(token),item.delay);return;}
    const utterance=new SpeechSynthesisUtterance(item.text);
    const voice=voices[Number(voiceSelect.value)];if(voice)utterance.voice=voice;
    utterance.rate=Number(rate.value);utterance.pitch=Number(pitch.value);
    utterance.onend=()=>{if(token!==runToken)return;current++;updateProgress();speakNext(token);};
    utterance.onerror=(event)=>{if(token!==runToken)return;if(event.error!=='canceled'&&event.error!=='interrupted'){setStatus('Voice playback error');updateControls(false);}};
    synth.speak(utterance);
  }
  play.addEventListener('click',()=>{
    if(!synth){setStatus('Speech is not supported in this browser');return;}
    if(paused){paused=false;synth.resume();setStatus('Reading');updateControls(true);return;}
    const text=textInput.value.trim();if(!text){setStatus('Add some text first');return;}
    synth.cancel();runToken++;chunks=splitText(text);current=0;paused=false;updateProgress();setStatus('Reading');updateControls(true);speakNext(runToken);
  });
  pause.addEventListener('click',()=>{if(!synth)return;if(paused){paused=false;synth.resume();setStatus('Reading');}else{paused=true;synth.pause();setStatus('Paused');}updateControls(true);});
  stop.addEventListener('click',()=>{runToken++;if(synth)synth.cancel();paused=false;current=0;chunks=[];setStatus('Stopped');updateControls(false);updateProgress();});
  rate.addEventListener('input',()=> $('rate-value').textContent=Number(rate.value).toFixed(2).replace(/0$/,'')+'×');
  pitch.addEventListener('input',()=> $('pitch-value').textContent=Number(pitch.value).toFixed(2));
  pauseScale.addEventListener('input',()=> $('pause-value').textContent=Number(pauseScale.value).toFixed(1)+'×');
  if(synth){loadVoices();synth.addEventListener?.('voiceschanged',loadVoices);}else{$('support-note').textContent='Your browser does not support the Web Speech speechSynthesis feature. Try a current version of Safari, Chrome, or Edge.';}
  if(!synth)$('support-note').textContent='Speech playback is not available in this browser. Try a current version of Safari, Chrome, or Edge.';
  updateControls(false);updateProgress();
})();
