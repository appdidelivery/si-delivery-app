// Generate actual 192/512px PNG fallback icons from the existing neutral Velo artwork.
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync, deflateSync } from 'node:zlib';
const src=readFileSync(new URL('../public/Logo Vero Delivery.png',import.meta.url));
const w=src.readUInt32BE(16),h=src.readUInt32BE(20);
if(src[24]!==8||src[25]!==6||src[28]!==0)throw Error('PWA source must be non-interlaced RGBA PNG');
const chunks=[];
for(let p=8;p+12<=src.length;){const n=src.readUInt32BE(p);if(src.toString('ascii',p+4,p+8)==='IDAT')chunks.push(src.subarray(p+8,p+8+n));p+=n+12}
const data=inflateSync(Buffer.concat(chunks)),stride=w*4,pixels=Buffer.alloc(w*h*4);
if(data.length!==(stride+1)*h)throw Error('Invalid source PNG');
function paeth(a,b,c){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c}
for(let y=0;y<h;y++){const f=data[y*(stride+1)];if(f>4)throw Error('Invalid PNG filter');for(let x=0;x<stride;x++){const i=y*stride+x,a=x>=4?pixels[i-4]:0,b=y?pixels[i-stride]:0,c=y&&x>=4?pixels[i-stride-4]:0;pixels[i]=(data[y*(stride+1)+1+x]+(f===1?a:f===2?b:f===3?Math.floor((a+b)/2):f===4?paeth(a,b,c):0))&255}}
function chunk(type,body){const t=Buffer.from(type),length=Buffer.alloc(4),crc=Buffer.alloc(4);length.writeUInt32BE(body.length);let v=0xffffffff;for(const byte of Buffer.concat([t,body])){v^=byte;for(let j=0;j<8;j++)v=(v>>>1)^((v&1)?0xedb88320:0)}crc.writeUInt32BE((v^0xffffffff)>>>0);return Buffer.concat([length,t,body,crc])}
for(const n of [192,512]){const rows=Buffer.alloc(n*(n*4+1));for(let y=0;y<n;y++)for(let x=0;x<n;x++){const px=Math.min(w-1,Math.floor((x+.5)*w/n)),py=Math.min(h-1,Math.floor((y+.5)*h/n)),i=(py*w+px)*4,o=y*(n*4+1)+1+x*4;pixels.copy(rows,o,i,i+4)}const header=Buffer.alloc(13);header.writeUInt32BE(n);header.writeUInt32BE(n,4);header[8]=8;header[9]=6;writeFileSync(new URL('../public/velo-pwa-v1-'+n+'.png',import.meta.url),Buffer.concat([src.subarray(0,8),chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]));}
