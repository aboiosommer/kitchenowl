import {mkdir,cp,readFile,writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
await mkdir('dist',{recursive:true});
for(const f of ['index.html','style.css','catalog.json','manifest.webmanifest','manzil.svg']) await cp('public/'+f,'dist/'+f);
const config=process.env.MANZIL_FIREBASE_CONFIG;
if(!config) throw Error('Set MANZIL_FIREBASE_CONFIG to Firebase web configuration JSON');
const parsed=JSON.parse(config);
for(const key of ['apiKey','authDomain','projectId','appId']) if(typeof parsed[key]!=='string'||!parsed[key]) throw Error('Missing '+key);
await build({entryPoints:['public/app.js'],bundle:true,format:'esm',outfile:'dist/app.js',plugins:[{name:'firebase-config',setup(b){b.onResolve({filter:/^\.\/firebase-config\.js$/},()=>({path:'config',namespace:'manzil'}));b.onLoad({filter:/.*/,namespace:'manzil'},()=>({contents:'export const firebaseConfig = '+JSON.stringify(parsed),loader:'js'}));}}]});
