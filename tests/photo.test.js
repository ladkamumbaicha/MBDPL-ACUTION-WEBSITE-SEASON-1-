import test from 'node:test';import assert from 'node:assert/strict';import {parsePhoto} from '../server/src/photo.js';
const bytes=Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==','base64');
// Construct a RIFF header fixture to exercise the envelope validator, not image decoding.
const fixture=Buffer.alloc(24);fixture.write('RIFF');fixture.writeUInt32LE(16,4);fixture.write('WEBPVP8 ',8);fixture.writeUInt32LE(4,16);
const encode=b=>'data:image/webp;base64,'+b.toString('base64');
test('photo envelope and deterministic content ID',()=>{const p=parsePhoto(encode(fixture));assert.deepEqual(p.bytes,fixture);assert.match(p.id,/^[a-f0-9]{64}$/);assert.equal(p.id,parsePhoto(encode(fixture)).id)});
test('reject wrong format, malformed header and oversized photos',()=>{for(const v of ['data:image/png;base64,AAAA',encode(Buffer.alloc(24)),encode(Buffer.alloc(200001)),null])assert.throws(()=>parsePhoto(v))});
