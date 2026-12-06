// node check-inline.mjs —— 只读 templates/*.html|*.txt，不依赖 manifest.json 与仓库任何脚本
import{readFileSync,readdirSync}from'node:fs';
const D='templates',H=readdirSync(D).filter(f=>f.endsWith('.html')),F=[];
const ok=(c,m)=>{if(!c)F.push(m)};
ok(H.length>=9,'变体数='+H.length);
for(const f of H){
  const id=f.replace(/\.html$/,''),h=readFileSync(D+'/'+f,'utf8'),t=readFileSync(D+'/'+id+'.txt','utf8');
  const sub=h.match(/<title>([^<]*)<\/title>/)[1],pre=h.match(/overflow:hidden">([^<]*)<\/div>/)[1];
  ok([...sub].length<=25,id+' 主题行 '+[...sub].length);
  ok([...pre].length<=40,id+' 预览 '+[...pre].length);
  ok(h.includes("default-src 'none'")&&h.includes('frame-ancestors'),id+' CSP');
  for(const a of h.match(/<a\s[^>]*>/g))ok(a.includes('rel="noopener noreferrer"'),id+' 锚点缺 rel');
  for(const i of h.match(/<img\s[^>]*>/g)||[])ok(i.includes('referrerpolicy="no-referrer"'),id+' 图片缺 referrerpolicy');
  const s=x=>[...new Set((x.match(/\{\{\w+\}\}/g)||[]).map(y=>y.slice(2,-2)))];
  ok(s(t).every(n=>s(h).includes(n)),id+' txt 用到 html 没有的变量：'+s(t).filter(n=>!s(h).includes(n)).join(','));
}
const c=['html','txt'].map(e=>readFileSync(D+'/invite-closed-door.'+e,'utf8')).join();
ok(c.includes('提交申请')&&!c.includes('立即报名'),'闭门会按钮');
for(const w of['嘉宾','议程','guest','agenda','highlight'])ok(!c.includes(w),'闭门会含'+w);
console.log(F.length?'FAIL '+F.join(';'):'OK variants='+H.length+' fails=0');
process.exit(F.length?1:0);
