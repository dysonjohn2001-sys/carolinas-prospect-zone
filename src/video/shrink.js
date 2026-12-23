/* On-device shrink for clips over the stored-file limit. */
import {waitEv} from './frames.js';

export const MAX_PICK=700*1048576,STORE_MAX=32*1048576,STORE_TARGET=29*1048576,MAX_KEEP=180;
export const mb=b=>(b/1048576).toFixed(b<10485760?1:0)+' MB';
/* With sound, the recorder picks its own codecs: a video-only codec list would refuse the audio track. */
function recType(audio){if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream)return null;return (audio?['video/mp4','video/webm']:['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm']).find(t=>{try{return MediaRecorder.isTypeSupported(t)}catch{return false}})||null}
/* `audio:true` keeps the sound: the clip's audio is routed into the recording and not to the speaker. */
export async function shrinkVideo(src,{start=0,end=null,onProg,signal,audio=false}={}){
 const mt=recType(audio);if(!mt)throw new Error("This browser can't shrink videos. Trim the clip in your Photos app to under 32 MB, or try Safari or Chrome.");
 const v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';v.setAttribute('playsinline','');v.setAttribute('muted','');if(/^https?:/.test(src))v.crossOrigin='anonymous';v.src=src;
 await waitEv(v,'loadedmetadata',30000);await waitEv(v,'loadeddata',30000);
 const dur=v.duration;if(!isFinite(dur)||dur<=0)throw new Error("Couldn't read the video length");
 const a=Math.max(0,Math.min(start||0,dur-0.2)),b=Math.min(dur,end&&end>a?end:dur),len=b-a;
 if(len>MAX_KEEP+0.5)throw new Error(`Mark a part of ${MAX_KEEP/60} minutes or less to keep.`);
 const vw=v.videoWidth||1280,vh=v.videoHeight||720,sc=Math.min(1,1280/Math.max(vw,vh));
 const W=Math.max(2,Math.round(vw*sc/2)*2),H=Math.max(2,Math.round(vh*sc/2)*2);
 const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');
 const bps=Math.max(500000,Math.min(5000000,Math.floor(STORE_TARGET*8/len*.9)));
 if(Math.abs(v.currentTime-a)>.01){v.currentTime=a;await waitEv(v,'seeked',15000)}
 g.drawImage(v,0,0,W,H);
 const stream=c.captureStream(30);let actx=null;
 if(audio){try{actx=new (window.AudioContext||window.webkitAudioContext)();v.muted=false;v.removeAttribute('muted');const dst=actx.createMediaStreamDestination();actx.createMediaElementSource(v).connect(dst);dst.stream.getAudioTracks().forEach(t=>stream.addTrack(t))}catch{actx=null;v.muted=true}}
 const rec=new MediaRecorder(stream,{mimeType:mt,videoBitsPerSecond:audio?Math.max(400000,bps-96000):bps,...(audio?{audioBitsPerSecond:96000}:{})}),chunks=[];
 rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};
 const stopped=new Promise(r=>rec.onstop=r);
 let done=false,abort=false,raf=0,vfc=0;
 const finish=()=>{if(done)return;done=true;cancelAnimationFrame(raf);if(vfc&&v.cancelVideoFrameCallback)v.cancelVideoFrameCallback(vfc);v.pause();try{rec.stop()}catch{}};
 if(signal)signal.addEventListener('abort',()=>{abort=true;finish()});
 const step=()=>{if(done)return;g.drawImage(v,0,0,W,H);if(onProg)onProg(Math.min(len,v.currentTime-a),len);if(v.currentTime>=b-.02||v.ended){finish();return}schedule2()};
 const schedule2=()=>{if(v.requestVideoFrameCallback)vfc=v.requestVideoFrameCallback(step);else raf=requestAnimationFrame(step)};
 v.addEventListener('ended',finish,{once:true});
 rec.start(1000);
 try{await v.play()}catch(err){finish();await stopped;throw new Error("Couldn't play the video to shrink it. Keep the screen on and try again.",{cause:err})}
 schedule2();
 const guard=setInterval(()=>{if(!done&&v.currentTime>=b-.02)finish()},250);
 await stopped;clearInterval(guard);stream.getTracks().forEach(t=>t.stop());if(actx)actx.close().catch(()=>{});v.removeAttribute('src');v.load();
 if(abort)throw Object.assign(new Error('Stopped.'),{code:'cancelled'});
 const type=mt.split(';')[0];const blob=new Blob(chunks,{type});
 if(!blob.size)throw new Error("Shrinking didn't produce a video. Keep the screen on and try again.");
 if(blob.size>STORE_MAX)throw new Error(`Still ${mb(blob.size)} after shrinking. Mark a shorter part and try again.`);
 return {blob,type,len,W,H};
}
