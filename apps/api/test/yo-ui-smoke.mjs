import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const source=readFileSync(new URL('../../web/public/yo-community-demo.html',import.meta.url),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const index=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');
assert(index.includes("sha256-"+createHash('sha256').update(source).digest('base64')));
const init=source.indexOf("document.getElementById('home').onclick");
class E {
  constructor(tag){this.tag=tag;this.children=[];this.textContent='';this.value='';this.id='';this.classList={add(){},remove(){},toggle(){}}}
  append(...items){this.children.push(...items)}
  replaceChildren(...items){this.children=[...items]}
  prepend(...items){this.children.unshift(...items)}
  setAttribute(){}
  removeAttribute(){}
  focus(){}
  querySelector(){return null}
  get allText(){return this.textContent+this.children.map(x=>typeof x==='string'?x:x.allText).join(' ')}
}
const ids=Object.fromEntries(['sidebar','conversation','home','chats','channels','member'].map(x=>[x,new E('div')]));
const doc={getElementById:id=>ids[id]||null,createElement:t=>new E(t),createTextNode:t=>String(t),querySelectorAll:()=>[]};
const window={matchMedia:()=>({matches:false}),scrollTo(){}};
const location={href:'https://example.test/',origin:'https://example.test',hash:''};
let failSpaces=true,failTopics=true;
const fetch=async u=>{const path=new URL(u).pathname; const bad=path==='/api/yo/spaces'?failSpaces:path.endsWith('/topics')?failTopics:false;
return{ok:!bad,json:async()=>({items:path==='/api/yo/spaces'?[{id:3,title:'Թեմատիկ',kind:'topic_chat',subscriber_count:1}]:[{id:7,title:'Ընդհանուր',is_general:1,message_count:0}],nextBefore:null,categories:[]})}};
const ctx=vm.createContext({document:doc,window,location,history:{state:{},pushState(){},replaceState(){}},fetch,URL,console,clearInterval});
const exec=s=>vm.runInContext(s,ctx);
exec(source.slice(0,init));
exec("memberSession=()=>{};home(false)");
assert(ids.sidebar.allText.includes('…'));
assert(!ids.sidebar.allText.includes('0 ⌄'));
assert(ids.conversation.allText.includes('…'));
await exec("loadSpaces().then(restoreURL)");
assert(ids.conversation.allText.includes('—'));
assert(ids.sidebar.allText.includes('Համայնքների ցանկը չբեռնվեց'));
failSpaces=false;
const find=(el,text)=>el.textContent===text?el:el.children.filter(x=>x instanceof E).map(x=>find(x,text)).find(Boolean);
await find(ids.sidebar,'Կրկին փորձել').onclick();
assert(ids.sidebar.allText.includes('1 հանրային համայնք'));
assert(ids.conversation.allText.includes('1'));
await exec("openSpace(groups[1].spaces[0],null,false)");
assert(ids.conversation.allText.includes('Թեմաները չեն բեռնվել'));
assert(!ids.conversation.allText.includes('Թեմաները բեռնվում են'));
failTopics=false;
await find(ids.conversation,'Կրկին փորձել').onclick();
assert(ids.conversation.allText.includes('Թեմաներ · 1'));
assert(ids.conversation.allText.includes('Ընդհանուր'));
assert(!ids.conversation.allText.includes('Թեմաները չեն բեռնվել'));
console.log('PASS: CSP, loading states, directory retry and topic retry');
