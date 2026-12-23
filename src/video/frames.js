/* Still-frame grabs from a clip. */

export function waitEv(el,name,ms){return new Promise((res,rej)=>{if(name==='loadedmetadata'&&el.readyState>=1)return res();if(name==='loadeddata'&&el.readyState>=2)return res();const to=setTimeout(()=>{cl();rej(new Error('The video took too long to load'))},ms);const ok=()=>{cl();res()},bad=()=>{cl();rej(new Error("This phone or browser can't read that video format"))};const cl=()=>{clearTimeout(to);el.removeEventListener(name,ok);el.removeEventListener('error',bad)};el.addEventListener(name,ok);el.addEventListener('error',bad)})}
export async function grabFrames(src,{start=0,end=null,count=10,onProg}={}){
 const v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';v.setAttribute('playsinline','');v.setAttribute('muted','');if(/^https?:/.test(src))v.crossOrigin='anonymous';v.src=src;
 await waitEv(v,'loadedmetadata',20000);await waitEv(v,'loadeddata',20000);
 try{await v.play();v.pause()}catch{}
 const dur=v.duration;if(!isFinite(dur)||dur<=0)throw new Error("Couldn't read the video length");
 const a=Math.max(0,Math.min(start||0,dur-0.05)),b=Math.max(a+0.05,Math.min(end&&end>a?end:dur,dur-0.02));
 const n=Math.max(1,count),times=[...Array(n)].map((_,i)=>n===1?(a+b)/2:a+(b-a)*i/(n-1));
 const W=Math.min(960,v.videoWidth||960),H=Math.round((v.videoHeight||540)*W/(v.videoWidth||960));
 const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');const out=[];
 for(let i=0;i<n;i++){v.currentTime=times[i];await waitEv(v,'seeked',10000);g.drawImage(v,0,0,W,H);
  const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.85));if(!blob)throw new Error("Couldn't capture a frame");out.push({t:times[i],blob,url:URL.createObjectURL(blob)});if(onProg)onProg(i+1,n)}
 v.removeAttribute('src');v.load();return out;
}
