require("dotenv").config();
const express=require("express"),path=require("path");
const app=express(); app.use(express.json({limit:"1mb"})); app.use(express.static(path.join(__dirname,"public")));
app.get("/api/health",(q,s)=>s.json({ok:true,configured:!!process.env.AI_API_KEY&&process.env.AI_API_KEY!=="YOUR_API_KEY_HERE"}));
app.post("/api/chat",async(q,s)=>{
 const ms=q.body?.messages;
 if(!Array.isArray(ms)||!ms.length)return s.status(400).json({error:"پیامی دریافت نشد."});
 if(!process.env.AI_API_KEY||process.env.AI_API_KEY==="YOUR_API_KEY_HERE")return s.status(503).json({error:"کلید API در تنظیمات سرور وارد نشده است."});
 try{
  const base=(process.env.AI_BASE_URL||"https://api.openai.com/v1").replace(/\/+$/,"");
  const resp=await fetch(base+"/chat/completions",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+process.env.AI_API_KEY},body:JSON.stringify({model:process.env.AI_MODEL||"gpt-4o-mini",messages:[{role:"system",content:"تو NOVA AI هستی. دقیق، دوستانه و به زبان کاربر پاسخ بده. برای فارسی، فارسی روان بنویس."},...ms.slice(-16).map(m=>({role:m.role==="assistant"?"assistant":"user",content:String(m.content||"").slice(0,8000)}))],temperature:.7})});
  const raw=await resp.text();let d;try{d=JSON.parse(raw)}catch{return s.status(502).json({error:"سرویس مدل به‌جای JSON پاسخ نامعتبر فرستاد؛ AI_BASE_URL را بررسی کن."})}
  if(!resp.ok)return s.status(502).json({error:d.error?.message||"خطای سرویس مدل: "+resp.status});
  const answer=d.choices?.[0]?.message?.content;if(!answer)return s.status(502).json({error:"پاسخ خالی از مدل دریافت شد."});s.json({answer});
 }catch(e){console.error(e);s.status(500).json({error:"اتصال به سرویس مدل برقرار نشد؛ تنظیمات سرور را بررسی کن."})}
});
app.get("*",(q,s)=>s.sendFile(path.join(__dirname,"public","index.html")));
app.listen(process.env.PORT||3000,()=>console.log("NOVA AI server started"));
