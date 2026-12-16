const jwksCache=new Map();
const decoder=new TextDecoder();
const bytes=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),character=>character.charCodeAt(0));
const decodedJson=value=>JSON.parse(decoder.decode(bytes(value)));

async function signingKeys(domain,fetchImpl){
  const cached=fetchImpl===fetch?jwksCache.get(domain):null;
  if(cached&&cached.expires>Date.now())return cached.keys;
  const response=await fetchImpl(domain+'/cdn-cgi/access/certs',{signal:AbortSignal.timeout(4000)});
  if(!response.ok)throw Error('Access keys unavailable');
  const result=await response.json();
  if(!Array.isArray(result.keys)||result.keys.length<1||result.keys.length>10)throw Error('Invalid Access keys');
  if(fetchImpl===fetch)jwksCache.set(domain,{keys:result.keys,expires:Date.now()+300000});
  return result.keys;
}

export async function verifyAccessJwt(request,env,{fetchImpl=fetch,now=Math.floor(Date.now()/1000)}={}){
  try{
    const domain=env.ACCESS_TEAM_DOMAIN,aud=env.ACCESS_AUD;
    if(typeof domain!=='string'||!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(domain)||typeof aud!=='string'||!aud||aud.length>128)return false;
    const token=request.headers.get('Cf-Access-Jwt-Assertion');
    if(!token||token.length>8192)return false;
    const parts=token.split('.');if(parts.length!==3||parts.some(part=>!part||!/^[A-Za-z0-9_-]+$/.test(part)))return false;
    const header=decodedJson(parts[0]),claims=decodedJson(parts[1]);
    if(header.alg!=='RS256'||typeof header.kid!=='string'||header.kid.length>128)return false;
    const audienceMatches=claims.aud===aud||Array.isArray(claims.aud)&&claims.aud.includes(aud);
    if(claims.iss!==domain||!audienceMatches||typeof claims.exp!=='number'||claims.exp<=now||claims.exp>now+86400||claims.nbf!==undefined&&(typeof claims.nbf!=='number'||claims.nbf>now)||typeof claims.sub!=='string'||!claims.sub)return false;
    let keys=await signingKeys(domain,fetchImpl);
    let jwk=keys.find(item=>item.kid===header.kid&&item.kty==='RSA'&&item.alg==='RS256'&&item.use==='sig');
    if(!jwk&&fetchImpl===fetch){jwksCache.delete(domain);keys=await signingKeys(domain,fetchImpl);jwk=keys.find(item=>item.kid===header.kid&&item.kty==='RSA'&&item.alg==='RS256'&&item.use==='sig');}
    if(!jwk)return false;
    const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1]));
  }catch{return false;}
}

