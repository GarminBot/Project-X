const sh=require('../web/node_modules/sharp');
(async()=>{const d='png/monster-erweitert-desktop-ganz.png',h='png/monster-erweitert-handy-ganz.png';
const n=await sh(h).metadata(),st=Math.ceil(n.height/4),u=[];
for(let i=0;i<4;i++)u.push({input:await sh(h).extract({left:0,top:i*st,width:780,height:Math.min(st,n.height-i*st)}).toBuffer(),left:60+i*840,top:60});
const b=await sh({create:{width:60+4*840,height:st+120,channels:3,background:'#d9d9d9'}}).composite(u).png().toBuffer();
await sh(b).resize(2000).png().toFile('png/Monster-Startseite-Handy.png');
require('fs').copyFileSync(d,'png/Monster-Startseite-Laptop.png');
const a=await sh(d).extract({left:0,top:1980,width:1440,height:720}).resize(1000).toBuffer();
const c=await sh(d).extract({left:0,top:3720,width:1440,height:680}).resize(1000).toBuffer();
await sh({create:{width:1000,height:984,channels:3,background:'#888'}}).composite([{input:a,left:0,top:0},{input:c,left:0,top:510}]).png().toFile('png/_p.png')})()
