// node check-inline.mjs  ——  只用 node 标准库，不 import 仓库任何脚本
import{readFileSync,readdirSync}from'node:fs';
const D='templates',M=JSON.parse(readFileSync(D+'/manifest.json','utf8')),F=[];
const ok=(c,m)=>{if(!c)F.push(m)};
ok(M.variants.length>=9,'变体数');
for(const v of M.variants){
  const h=readFileSync(D+'/'+v.id+'.html','utf8'),t=readFileSync(D+'/'+v.id+'.txt','utf8');
  ok([...v.subject].length<=25,v.id+' 主题行>25');
  ok([...v.preheader].length<=40,v.id+' 预览>40');
  ok(v.trigger&&v.trigger.event&&v.trigger.condition&&v.timing,v.id+' 缺触发或时机');
  const s=(h+t).match(/\{\{\w+\}\}/g).map(x=>x.slice(2,-2));
  ok([...new Set(s)].sort().join()===v.variables.map(x=>x.name).sort().join(),v.id+' 变量不一致');
  ok(h.includes('Content-Security-Policy'),v.id+' 缺 CSP');
  for(const a of h.match(/<a\s[^>]*>/g))ok(a.includes('rel="noopener noreferrer"'),v.id+' 锚点缺 rel');
  for(const i of h.match(/<img\s[^>]*>/g)||[])ok(i.includes('referrerpolicy="no-referrer"'),v.id+' 图片缺 referrerpolicy');
}
const c=['html','txt'].map(e=>readFileSync(D+'/invite-closed-door.'+e,'utf8')).join();
ok(c.includes('提交申请')&&!c.includes('立即报名'),'闭门会按钮');
for(const w of['嘉宾','议程','guest','agenda','highlight'])ok(!c.includes(w),'闭门会含'+w);
ok(readdirSync(D).filter(f=>f.endsWith('.txt')).length===M.variants.length,'txt 份数');
console.log(F.length?'FAIL '+F.join(';'):'OK variants='+M.variants.length+' fails=0');
process.exit(F.length?1:0);