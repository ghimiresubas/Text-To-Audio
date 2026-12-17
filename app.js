// Load the UI first; a CDN/import failure must not leave the voice selector empty.
let SanoTTS = null;
const $ = (s) => document.querySelector(s);
const script = $("#script"), language = $("#language"), voice = $("#voice"), style = $("#style"), speed = $("#speed");
const generate = $("#generate"), stop = $("#stop"), status = $("#status"), player = $("#player");
const voices = {
 "ne-NP":[
  {id:"nepali",name:"Nepali · Classic",note:"Neural voice · larger model",quality:"classic"},
  {id:"ne-nano",name:"Nepali · Nano",note:"Small neural voice · quick first download",quality:"compact"}
 ],
 "hi-IN":[
  {id:"hindi",name:"Hindi · Classic",note:"Larger neural model · best available quality",quality:"classic"},
  {id:"hi-nano",name:"Hindi · Nano",note:"Small neural voice · quick first download",quality:"compact"}
 ],
 "en-US":[
  {id:"amy",name:"Amy · Classic",note:"English neural voice · strongest published naturalness score in this model family",quality:"classic"},
  {id:"kristin",name:"Kristin · Classic",note:"English neural voice",quality:"classic"},
  {id:"hfc",name:"HFC · Classic",note:"English neural speaker",quality:"classic"},
  {id:"amy-nano",name:"Amy · Compact",note:"Compact English neural voice",quality:"compact"},
  {id:"kristin-nano",name:"Kristin · Compact",note:"Small English neural model",quality:"compact"},
  {id:"hfc-nano",name:"HFC · Compact",note:"Small English neural model",quality:"compact"}
 ]
};
const presets = {
 documentary:{rate:.93}, emotional:{rate:.92}, news:{rate:1.05}, story:{rate:.96},
 cinematic:{rate:.88}, calm:{rate:.91}, professional:{rate:1}, conversational:{rate:1.02}, energetic:{rate:1.12}
};
let engine=null, busy=false, token=0, generatedBlob=null, objectUrl=null;
const sampleText = {
 "ne-NP":"नमस्कार। इतिहास, समाज र समयका कथाहरूलाई स्पष्ट र प्रभावशाली आवाजमा सुनौँ।",
 "hi-IN":"नमस्कार। इतिहास, समाज और समय की कहानियों को एक स्पष्ट और प्रभावशाली आवाज़ में सुनिए।",
 "en-US":"Welcome to Text to Audio. Turn your words into clear narration for documentaries, news and stories."
};
function setStatus(message){status.textContent=message}
function updateVoices(){
 const list=voices[language.value]||[];
 voice.innerHTML="";
 list.forEach((item)=>{const option=document.createElement("option");option.value=item.id;option.textContent=item.name;voice.append(option)});
 const selected=list[0];$("#voiceNote").textContent=selected.note;
 $("#languageFlag").textContent=language.value==="ne-NP"?"🇳🇵":language.value==="hi-IN"?"🇮🇳":"🇺🇸";
}
function updateVoiceNote(){const item=(voices[language.value]||[]).find(v=>v.id===voice.value);$("#voiceNote").textContent=item?item.note:"Choose a voice model."}
function splitText(value,max=150){
 const sentences=value.match(/[^.!?।॥！？\n]+[.!?।॥！？\n]*/gu)||[value], chunks=[];let current="";
 for(const sentence of sentences){if((current+sentence).length<=max){current+=sentence;continue}
  if(current.trim())chunks.push(current.trim());let rest=sentence.trim();
  while(rest.length>max){let cut=Math.max(rest.lastIndexOf(" ",max),rest.lastIndexOf(",",max),rest.lastIndexOf("।",max));if(cut<60)cut=max;chunks.push(rest.slice(0,cut+1).trim());rest=rest.slice(cut+1).trim()}
  current=rest;
 }
 if(current.trim())chunks.push(current.trim());return chunks.length?chunks:[value];
}
function resample(input,rate){
 if(Math.abs(rate-1)<.005)return input;
 const length=Math.max(1,Math.floor(input.length/rate)), output=new Float32Array(length);
 for(let i=0;i<length;i++){const position=i*rate,lo=Math.floor(position),hi=Math.min(input.length-1,lo+1),mix=position-lo;output[i]=(input[lo]||0)*(1-mix)+(input[hi]||0)*mix}
 return output;
}
function combine(parts){const length=parts.reduce((sum,part)=>sum+part.length,0),output=new Float32Array(length);let offset=0;for(const part of parts){output.set(part,offset);offset+=part.length}return output}
function toWav(samples,sampleRate){
 const buffer=new ArrayBuffer(44+samples.length*2),view=new DataView(buffer);
 const write=(offset,text)=>{for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i))};
 write(0,"RIFF");view.setUint32(4,36+samples.length*2,true);write(8,"WAVE");write(12,"fmt ");view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);write(36,"data");view.setUint32(40,samples.length*2,true);
 let offset=44;for(let i=0;i<samples.length;i++,offset+=2){const sample=Math.max(-1,Math.min(1,samples[i]));view.setInt16(offset,sample<0?sample*32768:sample*32767,true)}
 return new Blob([buffer],{type:"audio/wav"});
}
function fileName(){const base=script.value.trim().slice(0,36).replace(/[^\p{L}\p{N}]+/gu,"-").replace(/^-|-$/g,"").toLowerCase();return (base||"text-to-audio")+".wav"}
async function loadEngine(){
 setStatus("Loading the free neural speech engine…");
 $("#engineStatus").textContent="Loading neural engine…";
 $("#engineDot").style.background="#f4c77c";
 const importUrls=[
  "https://esm.sh/sanotts-web@0.4.0?bundle",
  "https://cdn.jsdelivr.net/npm/sanotts-web@0.4.0/+esm"
 ];
 let importError=null;
 for(const url of importUrls){
  try{
   const module=await import(url);
   if(module?.SanoTTS){SanoTTS=module.SanoTTS;break}
   importError=new Error("The speech package did not expose SanoTTS.");
  }catch(error){importError=error;console.warn("Could not load speech module from",url,error)}
 }
 if(!SanoTTS){
  console.error(importError);
  $("#engineStatus").textContent="Voice engine unavailable";
  $("#engineDot").style.background="#ff9b87";
  setStatus("Voice engine could not load. Check your internet connection, then reload this page. Your voice choices are still available.");
  generate.disabled=true;
  return;
 }
 try{
  engine=await SanoTTS.load();
  $("#engineStatus").textContent="Neural engine ready";
  $("#engineDot").style.background="#6be3a6";
  generate.disabled=false;
  setStatus("Ready. Add your script, choose a voice model, and generate audio.");
 }catch(error){
  console.error("SanoTTS engine initialization failed:",error);
  $("#engineStatus").textContent="Engine could not start";
  $("#engineDot").style.background="#ff9b87";
  setStatus("Voice engine setup failed: "+(error?.message||"Please reload and try again."));
  generate.disabled=true;
 }
}
async function createAudio(text,save=true){
 if(!engine){setStatus("The voice engine is still loading.");return}
 if(busy)return;
 busy=true;const current=++token;generate.disabled=true;$("#preview").disabled=true;stop.disabled=false;
 $("#progressTrack").hidden=false;$("#progressFill").style.width="0%";$("#resultCard").hidden=true;
 const chunks=splitText(text),parts=[];let sampleRate=null;
 try{
  for(let i=0;i<chunks.length;i++){
   if(current!==token)throw new Error("cancelled");
   setStatus("Generating voice · "+(i+1)+" of "+chunks.length+" parts…");
   $("#progressFill").style.width=Math.round(i/chunks.length*100)+"%";
   const result=await engine.synthesize(chunks[i],{voice:voice.value});
   const pcm=result?.pcm ?? result?.samples;
   const sr=Number(result?.sr ?? result?.sampleRate);
   if(!pcm||!pcm.length)throw new Error("The speech engine returned no audio samples.");
   if(!Number.isFinite(sr)||sr<=0)throw new Error("The speech engine returned an invalid audio sample rate.");
   if(sampleRate===null)sampleRate=sr;else if(sampleRate!==sr)throw new Error("The selected voice returned inconsistent audio sample rates.");
   const combinedRate=Number(speed.value)*presets[style.value].rate;
   parts.push(resample(pcm,combinedRate));
  }
  if(current!==token)throw new Error("cancelled");
  const audio=combine(parts);
  if(save){
   generatedBlob=toWav(audio,sampleRate);
   if(objectUrl)URL.revokeObjectURL(objectUrl);
   objectUrl=URL.createObjectURL(generatedBlob);player.src=objectUrl;
   $("#duration").textContent=Math.round(audio.length/sampleRate)+" SEC · WAV";
   $("#resultCard").hidden=false;$("#download").disabled=false;
   setStatus("Your audio is ready. Listen or download the WAV file.");
   player.play().catch(()=>{});
  }else{
   const previewBlob=toWav(audio,sampleRate);const previewUrl=URL.createObjectURL(previewBlob);player.src=previewUrl;$("#resultCard").hidden=false;$("#duration").textContent="VOICE PREVIEW";setStatus("Voice preview ready.");player.play().catch(()=>{});setTimeout(()=>URL.revokeObjectURL(previewUrl),120000);
  }
  $("#progressFill").style.width="100%";
 }catch(error){
  if(error.message==="cancelled")setStatus("Generation stopped.");
  else{console.error(error);setStatus("Generation error: "+(error.message||"Try another voice or shorter text."));}
 }finally{
  if(current===token){busy=false;generate.disabled=false;$("#preview").disabled=false;stop.disabled=true;setTimeout(()=>{$("#progressTrack").hidden=true},900);}
 }
}
language.addEventListener("change",()=>{updateVoices();script.placeholder=language.value==="ne-NP"?"यहाँ आफ्नो स्क्रिप्ट लेख्नुहोस् वा टाँस्नुहोस्…":"Type or paste your script here.";});
voice.addEventListener("change",updateVoiceNote);
script.addEventListener("input",()=>{$("#count").textContent=script.value.length.toLocaleString()});
speed.addEventListener("input",()=>{$("#speedValue").textContent=Number(speed.value).toFixed(2)+"×"});
style.addEventListener("change",()=>{const effective=Number(speed.value)*presets[style.value].rate;$("#speedValue").textContent=effective.toFixed(2)+"×"});
$("#sample").addEventListener("click",()=>{script.value=sampleText[language.value];$("#count").textContent=script.value.length.toLocaleString()});
$("#clear").addEventListener("click",()=>{token++;busy=false;player.pause();script.value="";$("#count").textContent="0";$("#resultCard").hidden=true;generatedBlob=null;$("#download").disabled=true;generate.disabled=!engine;stop.disabled=true;setStatus("Script cleared. Add a new one whenever you're ready.")});
generate.addEventListener("click",()=>{const text=script.value.trim();if(!text){setStatus("Please add your script first.");script.focus();return}createAudio(text,true)});
$("#preview").addEventListener("click",()=>createAudio(sampleText[language.value],false));
stop.addEventListener("click",()=>{token++;busy=false;player.pause();generate.disabled=!engine;$("#preview").disabled=false;stop.disabled=true;setStatus("Generation stopped.");$("#progressTrack").hidden=true});
$("#download").addEventListener("click",()=>{if(!generatedBlob)return;const url=URL.createObjectURL(generatedBlob),anchor=document.createElement("a");anchor.href=url;anchor.download=fileName();document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)});
$("#year").textContent=new Date().getFullYear();
updateVoices();
// Keep model options available even while the neural engine downloads.
updateVoiceNote();
loadEngine();