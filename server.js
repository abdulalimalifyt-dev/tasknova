require('dotenv').config();
const express = require('express');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const path = require('path');
const app = express();
const db = new Database(process.env.DB_PATH || 'tasknova.sqlite');
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
db.exec(`CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,description TEXT NOT NULL,reward INTEGER NOT NULL,active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS submissions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL,task_id INTEGER NOT NULL,proof TEXT NOT NULL,status TEXT DEFAULT 'pending',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS wallets(user_id TEXT PRIMARY KEY,balance INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT,amount INTEGER,note TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS withdrawals(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT,amount INTEGER,method TEXT,account TEXT,status TEXT DEFAULT 'pending',created_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
function verifyInitData(initData){
 if(!process.env.BOT_TOKEN || !initData) return null;
 const p=new URLSearchParams(initData); const hash=p.get('hash'); if(!hash) return null; p.delete('hash');
 const data=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}=${v}`).join('\n');
 const secret=crypto.createHmac('sha256','WebAppData').update(process.env.BOT_TOKEN).digest();
 const check=crypto.createHmac('sha256',secret).update(data).digest('hex');
 if(!crypto.timingSafeEqual(Buffer.from(check),Buffer.from(hash))) return null;
 try{return JSON.parse(p.get('user')||'{}')}catch{return null;}
}
function auth(req,res,next){const user=verifyInitData(req.headers['x-telegram-init-data']);if(!user?.id)return res.status(401).json({error:'Telegram authentication required'});req.user=user;next();}
function admin(req,res,next){const h=req.headers.authorization||'';const expected='Basic '+Buffer.from(`${process.env.ADMIN_USER||''}:${process.env.ADMIN_PASSWORD||''}`).toString('base64');if(!process.env.ADMIN_USER||!process.env.ADMIN_PASSWORD||h!==expected)return res.status(401).set('WWW-Authenticate','Basic realm="TaskNova Admin"').send('Admin login required');next();}
app.get('/api/me',auth,(req,res)=>{db.prepare('INSERT OR IGNORE INTO wallets(user_id) VALUES(?)').run(String(req.user.id));const wallet=db.prepare('SELECT balance FROM wallets WHERE user_id=?').get(String(req.user.id));res.json({user:req.user,balance:wallet.balance});});
app.get('/api/tasks',auth,(req,res)=>res.json(db.prepare('SELECT id,title,description,reward FROM tasks WHERE active=1 ORDER BY id DESC').all()));
app.post('/api/submit',auth,(req,res)=>{const {taskId,proof}=req.body;if(!taskId||!proof||String(proof).length>1000)return res.status(400).json({error:'Task and proof are required'});const t=db.prepare('SELECT id FROM tasks WHERE id=? AND active=1').get(taskId);if(!t)return res.status(404).json({error:'Task not found'});const r=db.prepare('INSERT INTO submissions(user_id,task_id,proof) VALUES(?,?,?)').run(String(req.user.id),taskId,String(proof));res.json({ok:true,id:r.lastInsertRowid});});
app.post('/api/withdraw',auth,(req,res)=>{const {amount,method,account}=req.body;const n=Number(amount);if(!Number.isInteger(n)||n<50||!['bKash','Nagad'].includes(method)||!account)return res.status(400).json({error:'Minimum ৳50; choose bKash or Nagad and enter account'});const uid=String(req.user.id);const tx=db.transaction(()=>{const w=db.prepare('SELECT balance FROM wallets WHERE user_id=?').get(uid);if(!w||w.balance<n)throw new Error('Insufficient balance');db.prepare('UPDATE wallets SET balance=balance-? WHERE user_id=?').run(n,uid);db.prepare('INSERT INTO withdrawals(user_id,amount,method,account) VALUES(?,?,?,?)').run(uid,n,method,String(account));db.prepare('INSERT INTO ledger(user_id,amount,note) VALUES(?,?,?)').run(uid,-n,'Withdrawal requested');});try{tx();res.json({ok:true});}catch(e){res.status(400).json({error:e.message});}});
app.get('/admin',admin,(req,res)=>res.sendFile(path.join(__dirname,'public','admin.html')));
app.get('/api/admin/submissions',admin,(req,res)=>res.json(db.prepare(`SELECT s.*,t.title FROM submissions s JOIN tasks t ON t.id=s.task_id WHERE s.status='pending' ORDER BY s.id`).all()));
app.post('/api/admin/review',admin,(req,res)=>{const {id,decision}=req.body;if(!['approve','reject'].includes(decision))return res.status(400).json({error:'Invalid decision'});const s=db.prepare('SELECT * FROM submissions WHERE id=? AND status=\'pending\'').get(id);if(!s)return res.status(404).json({error:'Submission not found'});const task=db.prepare('SELECT reward FROM tasks WHERE id=?').get(s.task_id);const tx=db.transaction(()=>{db.prepare('UPDATE submissions SET status=? WHERE id=?').run(decision==='approve'?'approved':'rejected',id);if(decision==='approve'){db.prepare('INSERT OR IGNORE INTO wallets(user_id) VALUES(?)').run(s.user_id);db.prepare('UPDATE wallets SET balance=balance+? WHERE user_id=?').run(task.reward,s.user_id);db.prepare('INSERT INTO ledger(user_id,amount,note) VALUES(?,?,?)').run(s.user_id,task.reward,'Task approved');}});tx();res.json({ok:true});});
app.post('/api/admin/tasks',admin,(req,res)=>{const {title,description,reward}=req.body;if(!title||!description||!Number.isInteger(Number(reward))||Number(reward)<1)return res.status(400).json({error:'Invalid task'});const r=db.prepare('INSERT INTO tasks(title,description,reward) VALUES(?,?,?)').run(title,description,Number(reward));res.json({id:r.lastInsertRowid});});
app.get('/api/admin/withdrawals',admin,(req,res)=>res.json(db.prepare('SELECT * FROM withdrawals ORDER BY id DESC').all()));
app.post('/api/admin/withdrawals/status',admin,(req,res)=>{const {id,status}=req.body;if(!['paid','rejected'].includes(status))return res.status(400).json({error:'Invalid status'});const w=db.prepare('SELECT * FROM withdrawals WHERE id=? AND status=\'pending\'').get(id);if(!w)return res.status(404).json({error:'Request not found'});const tx=db.transaction(()=>{db.prepare('UPDATE withdrawals SET status=? WHERE id=?').run(status,id);if(status==='rejected'){db.prepare('UPDATE wallets SET balance=balance+? WHERE user_id=?').run(w.amount,w.user_id);db.prepare('INSERT INTO ledger(user_id,amount,note) VALUES(?,?,?)').run(w.user_id,w.amount,'Withdrawal rejected/refunded');}});tx();res.json({ok:true});});
app.get('/health',(req,res)=>res.json({ok:true}));
const port=process.env.PORT||3000;app.listen(port,()=>console.log(`TaskNova running on ${port}`));
