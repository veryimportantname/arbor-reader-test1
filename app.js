(() => {
  const synth = window.speechSynthesis;
  const $ = id => document.getElementById(id);
  const textInput = $('text-input'), voiceSelect = $('voice-select'), accentSelect = $('accent-select');
  const play = $('play-button'), pause = $('pause-button'), stop = $('stop-button');
  const status = $('status'), progressBar = $('progress-bar'), progressLabel = $('progress-label');
  const rate = $('rate-range'), pitch = $('pitch-range'), pauseScale = $('pause-range');
  const expressiveToggle = $('interpretation-toggle'), dialogueToggle = $('dialogue-toggle');
  const sceneNote = $('scene-note');
  let voices = [], chunks = [], current = 0, paused = false, runToken = 0;
  let unknownSpeakerTurn = 0, speakerIds = new Map();

  const cues = {
    anger: /\b(angry|furious|rage|enraged|hateful|damn|idiot|traitor|hate| furious)\b/i,
    fear: /\b(afraid|terrified|scared|panic|danger|help me|please don't|don't come|what was that)\b/i,
    sadness: /\b(sad|sorry|miss you|missed|grief|tears|cry|lonely|goodbye|lost)\b/i,
    joy: /\b(happy|wonderful|amazing|incredible|yes!|finally|beautiful|love this|we did it)\b/i,
    uncertainty: /\b(maybe|perhaps|I think|I guess|I don't know|not sure|could be|what if)\b/i,
    confidence: /\b(I promise|I swear|trust me|I know|I will|we can do this|never give up)\b/i,
    whisper: /\b(whisper(?:ed|ing)?|quietly|softly|under (?:his|her|their) breath|murmur(?:ed|ing)?)\b/i,
    shout: /\b(shout(?:ed|ing)?|yell(?:ed|ing)?|scream(?:ed|ing)?|roar(?:ed|ing)?)\b/i
  };

  function setStatus(value){ status.textContent = value; }
  function updateControls(running){
    play.disabled = running && !paused;
    pause.disabled = !running;
    stop.disabled = !running;
    pause.textContent = paused ? '▶ Resume' : 'Ⅱ Pause';
  }
  function updateProgress(){
    const pct = chunks.length ? Math.round(current / chunks.length * 100) : 0;
    progressBar.style.width = pct + '%';
    progressLabel.textContent = pct + '%';
  }
  function loadVoices(){
    if(!synth) return;
    voices = synth.getVoices();
    const old = voiceSelect.value;
    voiceSelect.innerHTML = '';
    if(!voices.length){
      const o=document.createElement('option');o.value='';o.textContent='No browser voices found';voiceSelect.append(o);return;
    }
    voices.forEach((v,i)=>{
      const o=document.createElement('option');o.value=String(i);
      o.textContent=v.name+' ('+v.lang+')'+(v.default?' — Default':'');
      voiceSelect.append(o);
    });
    const accent = accentSelect ? accentSelect.value : 'en-GB';
    const matching = voices.map((v,i)=>({v,i})).filter(x => accent==='auto' ? /^en(-|$)/i.test(x.v.lang) : x.v.lang.toLowerCase().startsWith(accent.toLowerCase()));
    const natural = matching.find(x => /natural|premium|enhanced/i.test(x.v.name));
    const fallbackEnglish = voices.findIndex(v => /^en(-|$)/i.test(v.lang));
    const preferred = natural ? natural.i : matching.length ? matching[0].i : fallbackEnglish >= 0 ? fallbackEnglish : Math.max(0,voices.findIndex(v=>v.default));
    voiceSelect.value = old !== '' && voices[Number(old)] ? old : String(preferred);
  }
  function classify(text, context){
    const combined = text + ' ' + (context || '');
    const caps = (text.match(/[A-Z]/g)||[]).length;
    const letters = (text.match(/[A-Za-z]/g)||[]).length || 1;
    const allCaps = caps / letters > 0.58 && letters > 3;
    const repeatedBang = /!{2,}/.test(text);
    let emotion = 'neutral';
    if(cues.whisper.test(combined)) emotion='whisper';
    else if(cues.shout.test(combined) || allCaps || repeatedBang) emotion='shout';
    else if(cues.anger.test(combined)) emotion='anger';
    else if(cues.fear.test(combined)) emotion='fear';
    else if(cues.sadness.test(combined)) emotion='sadness';
    else if(cues.joy.test(combined)) emotion='joy';
    else if(cues.uncertainty.test(combined) || /\?\s*$/.test(text)) emotion='uncertainty';
    else if(cues.confidence.test(combined)) emotion='confidence';
    const emphasis = !allCaps && /\b[A-Z]{2,}\b/.test(text);
    return {emotion, emphasis};
  }
  function sentenceList(paragraph){
    return paragraph.match(/[^.!?]+(?:[.!?]+["'”’)\]]*|$)/g) || [paragraph];
  }
  function getAttribution(text){
    const m = text.match(/\b([A-Z][a-z][A-Za-z'-]*(?:\s+[A-Z][a-z][A-Za-z'-]*)?)\s+(?:said|asked|replied|whispered|shouted|yelled|muttered|answered|called|cried|snapped)\b|\b(?:said|asked|replied|whispered|shouted|yelled|muttered|answered|called|cried|snapped)\s+([A-Z][a-z][A-Za-z'-]*)/);
    return m ? (m[1] || m[2]) : null;
  }
  function speakerFor(quote, context){
    const named = getAttribution(context);
    if(named){
      const key=named.toLowerCase();
      if(!speakerIds.has(key)) speakerIds.set(key,speakerIds.size);
      return {id:speakerIds.get(key),name:named};
    }
    const pronoun = context.match(/\b(he|she|they)\s+(?:said|asked|replied|whispered|shouted|yelled|muttered|answered|called)\b/i);
    if(pronoun){
      const key=pronoun[1].toLowerCase();
      if(!speakerIds.has(key)) speakerIds.set(key,speakerIds.size);
      return {id:speakerIds.get(key),name:pronoun[1]};
    }
    unknownSpeakerTurn = (unknownSpeakerTurn + 1) % 2;
    const key='unidentified-'+unknownSpeakerTurn;
    if(!speakerIds.has(key)) speakerIds.set(key,speakerIds.size);
    return {id:speakerIds.get(key),name:'Speaker '+(unknownSpeakerTurn+1)};
  }
  function pushPart(output, text, isDialogue, speaker, context){
    const clean=text.trim();
    if(!clean) return;
    const delivery=expressiveToggle.checked ? classify(clean,context) : {emotion:'neutral',emphasis:false};
    if(dialogueToggle.checked && isDialogue && !speaker) speaker=speakerFor(clean,context);
    const shout=delivery.emotion==='shout';
    const emphasisPattern=/\b[A-Z]{2,}\b/g;
    if(delivery.emphasis && !shout && !isDialogue){
      let last=0, match, didSplit=false;
      while((match=emphasisPattern.exec(clean))){
        const before=clean.slice(last,match.index).trim();
        if(before) output.push({text:before,emotion:delivery.emotion,speaker:speaker,emphasis:false});
        output.push({text:match[0],emotion:delivery.emotion,speaker:speaker,emphasis:true});
        last=match.index+match[0].length;didSplit=true;
      }
      const after=clean.slice(last).trim();
      if(after) output.push({text:after,emotion:delivery.emotion,speaker:speaker,emphasis:false});
      if(didSplit) return;
    }
    output.push({text:clean,emotion:delivery.emotion,speaker:speaker,emphasis:delivery.emphasis});
  }
  function parseSentence(sentence, output){
    const quotePattern=/"([^"]+)"|“([^”]+)”|‘([^’]+)’/g;
    let last=0, match, found=false;
    while((match=quotePattern.exec(sentence))){
      found=true;
      pushPart(output,sentence.slice(last,match.index),false,null,sentence);
      const quote=match[1] || match[2] || match[3];
      const context=sentence.slice(0,match.index)+' '+sentence.slice(match.index+match[0].length);
      const speaker=dialogueToggle.checked ? speakerFor(quote,context) : null;
      pushPart(output,quote,true,speaker,context);
      last=match.index+match[0].length;
    }
    if(found) pushPart(output,sentence.slice(last),false,null,sentence);
    else pushPart(output,sentence,false,null,'');
  }
  function buildChunks(text){
    const output=[];
    unknownSpeakerTurn=0;speakerIds=new Map();
    const paragraphs=text.split(/\n\s*\n/).map(s=>s.trim()).filter(Boolean);
    paragraphs.forEach((paragraph,index)=>{
      sentenceList(paragraph).forEach(sentence=>parseSentence(sentence,output));
      if($('paragraph-pauses').checked && index<paragraphs.length-1) output.push({text:'',delay:Math.round(650*Number(pauseScale.value))});
    });
    return output;
  }
  function deliveryFor(item){
    const baseRate=Number(rate.value), basePitch=Number(pitch.value);
    const profiles={
      neutral:{rate:1,pitch:1,volume:0.94},
      anger:{rate:1.06,pitch:1.07,volume:0.99},
      fear:{rate:1.07,pitch:1.10,volume:0.96},
      sadness:{rate:0.88,pitch:0.94,volume:0.88},
      joy:{rate:1.07,pitch:1.08,volume:0.98},
      uncertainty:{rate:0.94,pitch:1.04,volume:0.91},
      confidence:{rate:0.98,pitch:0.98,volume:0.96},
      whisper:{rate:0.90,pitch:0.94,volume:0.66},
      shout:{rate:1.10,pitch:1.14,volume:1}
    };
    const p=profiles[item.emotion] || profiles.neutral;
    let speakerPitch=1, speakerRate=1;
    if(dialogueToggle.checked && item.speaker){
      speakerPitch=item.speaker.id%2===0 ? 0.96 : 1.045;
      speakerRate=item.speaker.id%2===0 ? 0.985 : 1.025;
    }
    return {
      rate:Math.max(0.65,Math.min(1.35,baseRate*p.rate*speakerRate*(item.emphasis?1.05:1))),
      pitch:Math.max(0.5,Math.min(2,basePitch*p.pitch*speakerPitch*(item.emphasis?1.10:1))),
      volume:Math.max(0,Math.min(1,p.volume*(item.emphasis?1:1)))
    };
  }
  function speakNext(token){
    if(token!==runToken || paused)return;
    if(current>=chunks.length){
      setStatus('Finished');updateControls(false);updateProgress();return;
    }
    const item=chunks[current];
    if(item.delay){
      current++;updateProgress();
      window.setTimeout(()=>speakNext(token),item.delay);
      return;
    }
    const utterance=new SpeechSynthesisUtterance(item.text);
    const voice=voices[Number(voiceSelect.value)];if(voice)utterance.voice=voice;
    const delivery=deliveryFor(item);
    utterance.rate=delivery.rate;utterance.pitch=delivery.pitch;utterance.volume=delivery.volume;
    utterance.onend=()=>{
      if(token!==runToken)return;
      current++;updateProgress();
      if(item.speaker && dialogueToggle.checked) sceneNote.textContent='Reading '+item.speaker.name+' · '+item.emotion+' delivery';
      else sceneNote.textContent='Reading with '+item.emotion+' delivery cues.';
      speakNext(token);
    };
    utterance.onerror=(event)=>{
      if(token!==runToken)return;
      if(event.error!=='canceled'&&event.error!=='interrupted'){
        setStatus('Voice playback error');updateControls(false);
      }
    };
    synth.speak(utterance);
  }
  play.addEventListener('click',()=>{
    if(!synth){setStatus('Speech is not supported in this browser');return;}
    if(paused){paused=false;synth.resume();setStatus('Reading');updateControls(true);return;}
    const text=textInput.value.trim();if(!text){setStatus('Add some text first');return;}
    synth.cancel();runToken++;chunks=buildChunks(text);current=0;paused=false;
    updateProgress();setStatus('Reading');updateControls(true);
    sceneNote.textContent='Interpreting '+chunks.filter(c=>c.text).length+' reading segments.';
    speakNext(runToken);
  });
  pause.addEventListener('click',()=>{
    if(!synth)return;
    if(paused){paused=false;synth.resume();setStatus('Reading');}
    else{paused=true;synth.pause();setStatus('Paused');}
    updateControls(true);
  });
  stop.addEventListener('click',()=>{
    runToken++;if(synth)synth.cancel();paused=false;current=0;chunks=[];
    setStatus('Stopped');updateControls(false);updateProgress();
    sceneNote.textContent='Stopped. Your text has not been sent anywhere.';
  });
  rate.addEventListener('input',()=> $('rate-value').textContent=Number(rate.value).toFixed(2).replace(/0$/,'')+'×');
  pitch.addEventListener('input',()=> $('pitch-value').textContent=Number(pitch.value).toFixed(2));
  pauseScale.addEventListener('input',()=> $('pause-value').textContent=Number(pauseScale.value).toFixed(1)+'×');
  expressiveToggle.addEventListener('change',()=>{
    sceneNote.textContent=expressiveToggle.checked?'Expressive cues are on. Arbor will infer delivery from the writing.':'Expressive cues are off. Arbor will use your base voice settings.';
  });
  dialogueToggle.addEventListener('change',()=>{
    sceneNote.textContent=dialogueToggle.checked?'Speaker variation is on. Detected dialogue turns will receive subtle vocal shifts.':'Speaker variation is off. Dialogue will use one consistent vocal profile.';
  });
  if(accentSelect) accentSelect.addEventListener('change',()=>{loadVoices();sceneNote.textContent='Accent preference updated. The closest available voice on this device has been selected.';});
  if(synth){loadVoices();synth.addEventListener?.('voiceschanged',loadVoices);}
  else $('support-note').textContent='Speech playback is not available in this browser. Try a current version of Safari, Chrome, or Edge.';
  $('support-note').textContent='Accent and voice quality depend on the voices installed on your device. This prototype can shape pacing, pauses, pitch, and emphasis, but it cannot clone the old Arbor voice or fully perform human-like shouting and whispering.';
  updateControls(false);updateProgress();
})();