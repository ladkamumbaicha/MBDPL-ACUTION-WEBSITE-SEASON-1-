import {createHash,timingSafeEqual} from 'node:crypto'
export function adminConfig(env=process.env){
  const pin=env.ADMIN_PIN||env.ADMIN_PASSWORD||'';
  const secret=env.JWT_SECRET||'';
  if (!pin || secret.trim().length<32) throw Object.assign(new Error('Admin configuration missing. Set ADMIN_PIN and JWT_SECRET (32+ characters) in Production and redeploy.'),{status:503});
  return {pin,secret};
}
export function matchesPin(input,expected){
  if(typeof input!=='string'||input.length>256) return false;
  const hash=x=>createHash('sha256').update(x).digest();
  return timingSafeEqual(hash(input),hash(expected));
}
