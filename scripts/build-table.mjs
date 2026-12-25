import {buildSync} from "esbuild";
import fs from "node:fs";
const js=buildSync({entryPoints:["src/app/main.ts"],bundle:true,format:"iife",write:false,minify:true}).outputFiles[0].text;
const html=fs.readFileSync("public/index.html","utf8").replace(/<link [^>]+>/g,"").replace(/<script.*<\/script>/,"").replace("</head>",()=>"<style>"+fs.readFileSync("public/styles.css","utf8")+"</style></head>").replace("</body>",()=>"<script>"+js.replace(/<\/script/gi,"<\\/script")+"</script></body>");
fs.writeFileSync("scripts/Przy-stole.html",html);
