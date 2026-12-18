import {createHash} from 'node:crypto'
export function parsePhoto(value){
 if(typeof value!=='string'||value.length>280000||!/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) throw Object.assign(Error('Invalid WebP photo'),{status:400});
 const bytes=Buffer.from(value.split(',')[1],'base64');
 if(bytes.length<20||bytes.length>200000||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP'||bytes.readUInt32LE(4)+8!==bytes.length||!['VP8 ','VP8L','VP8X'].includes(bytes.toString('ascii',12,16))) throw Object.assign(Error('Invalid or oversized WebP photo'),{status:400});
 return {bytes,id:createHash('sha256').update(bytes).digest('hex')};
}
