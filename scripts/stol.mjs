import { createInterface } from "node:readline/promises";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const key=()=>randomBytes(18).toString("base64url");
const privateIp=ip=>/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);

export function tableServer(html,ip,port=8766){
  const origin="http://"+ip+":"+port;
  const screen="/tv/"+key(), pilot="/pilot/"+key();
  let board=null, last=0, revision=0, viewer=0;
  const server=createServer(async(req,res)=>{
    const send=(status,body,type="text/plain")=>{
      res.writeHead(status,{"Content-Type":type+"; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY"});
      res.end(body);
    };
    const route=req.url;
    if(req.headers.host!==ip+":"+port || (req.headers.origin && req.headers.origin!==origin)) return send(403,"");
    if(req.method==="GET" && (route===screen || route===pilot)){
      const mode=route===screen?"viewer":"pilot";
      return send(200,html.replace("<head>",'<head><meta name="table-mode" content="'+mode+'">'),"text/html");
    }
    const now=Date.now();
    if(req.method==="GET" && route===screen+"/state"){
      viewer=now;
      const age=now-last;
      return send(200,JSON.stringify({revision,board,online:age<9000,join:board && age<30000?null:origin+pilot+"#/guide/wingspan"}),"application/json");
    }
    if(req.method==="POST" && route===pilot+"/state"){
      if(req.headers.origin!==origin || req.headers["content-type"]!=="application/json") return send(403,"");
      try{
        let text="";
        req.setEncoding("utf8");
        for await(const part of req){text+=part;if(text.length>40000)return send(413,"");}
        const value=JSON.parse(text);
        if(value!==null && (!Array.isArray(value.players)||value.players.length>5||!value.players.length)) return send(400,"");
        if(JSON.stringify(board)!==text)revision++;
        board=value;last=Date.now();
        return send(200,JSON.stringify({viewer:last-viewer<8000}),"application/json");
      }catch{return send(400,"");}
    }
    send(404,"Nieprawidłowy adres stołu.");
  });
  return {server,screen:origin+screen,pilot:origin+pilot};
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const addresses=Object.values(networkInterfaces()).flat().filter(a=>a && a.family==="IPv4" && !a.internal && privateIp(a.address)).map(a=>a.address);
  let ip=process.argv[2]||addresses[0];
  if(addresses.length>1 && !process.argv[2]){
    const prompt=createInterface({input:process.stdin,output:process.stdout});
    addresses.forEach((v,i)=>console.log((i+1)+". "+Object.entries(networkInterfaces()).find(([,rows])=>rows?.some(a=>a.address===v))?.[0]+" · "+v));
    const choice=await prompt.question("Podaj numer sieci wspólnej z telefonem: ");
    prompt.close();
    ip=addresses[Number(choice)-1];
  }
  if(!addresses.includes(ip))throw Error("Połącz komputer z prywatną siecią Wi-Fi. Dostępne adresy: "+addresses.join(", "));
  const html=readFileSync(process.argv[3]||new URL("./Przy-stole.html",import.meta.url),"utf8");
  const {server,screen}=tableServer(html,ip);
  server.on("error",err=>{console.error("Nie udało się otworzyć stołu.",err.message);process.exitCode=1;});
  server.listen(8766,ip,()=>{
    console.log("Otwórz na ekranie stołu i zeskanuj kod telefonem:\n\n"+screen+"\n\nUżywaj tylko w zaufanej sieci domowej. Połączenie HTTP nie jest szyfrowane. Ctrl+C kończy sesję.");
    if(process.platform==="win32" && process.env.STOL_OTWORZ==="1"){
      const browser=spawn("explorer.exe",[screen],{windowsHide:true,stdio:"ignore"});
      browser.on("error",()=>console.log("Otwórz powyższy adres w przeglądarce."));
    }
  });
}
