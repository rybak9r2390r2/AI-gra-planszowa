import { h } from "./dom.ts";

export function birdBanner(){
  const art=h("div",{class:"bird-art","aria-hidden":"true"});
  art.innerHTML=`<svg viewBox="0 0 640 260" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMaxYMid slice">
    <defs>
      <linearGradient id="dawn" x2="0" y2="1"><stop stop-color="#81c6bf"/><stop offset=".76" stop-color="#fae2ad"/></linearGradient>
      <linearGradient id="mist"><stop stop-color="#103f40"/><stop offset=".51" stop-color="#103f40" stop-opacity="0"/></linearGradient>
      <path id="fir" d="M0 0l-7 22 4-2-9 18 6-3-10 20 14-3v9h4v-9l14 3-10-20 6 3-9-18 4 2z"/>
    </defs>
    <path fill="url(#dawn)" d="M0 0h640v260H0z"/>
    <circle cx="460" cy="106" r="87" fill="#ffedbf"/>
    <path fill="#fff3cd" opacity=".6" d="M213 72h150l-56-6-21-9-15 6zM506 101h163l-66-14-31 6z"/>
    <path fill="#76aba2" d="M0 160L232 78l68 41 35-12 87 36 87-22 98-59 45 14v184H0z"/>
    <path fill="#46877f" d="M0 87Q193 72 298 136T537 152L640 98v162H0z"/>
    <path fill="#256563" d="M0 113Q167 80 273 159T640 149v111H0z"/>
    <g fill="#174e4c">${Array.from({length:42},(_,i)=>'<use href="#fir" transform="translate('+(i*16)+' '+(140+55*Math.sin(i/13)+13*Math.cos(i*13))+') scale('+(1.6+.5*Math.cos(i*7))+')"/>').join("")}</g>
    <path fill="#103f40" d="M0 160q245 87 640 42v58H0z"/>
    <path fill="url(#mist)" d="M0 0h640v260H0z"/>
    <g fill="none" stroke="#255553" stroke-width="2.5" stroke-linecap="round"><path d="M264 63q12-1 18 7 6-10 19-12M304 39q6 0 11 5 5-7 12-7M321 76q7-1 10 4 4-6 10-7"/></g>
    <path d="M644 145Q535 214 294 230q97 2 188-11l-32 41h18l31-44q85-14 145-36z" fill="#152f36"/>
    <g fill="#eaa151" stroke="#b65a34" stroke-width="4"><path d="M438 174l2 28-14 8 26-4M465 174l-2 26-9 5 22-4"/></g>
    <path fill="#163950" d="M477 157l84 47-8 9-91-27z"/>
    <path fill="#f3a342" d="M407 96q-37 60 17 91 45 25 86-15l-41-74z"/>
    <path fill="#ffdf94" d="M398 115q-13 51 35 73-25-30-13-68z"/>
    <path fill="#15688b" d="M384 87q21-70 81-27 20 14 29 60l39 62q-73-1-96-67z"/>
    <path fill="#1c4051" d="M381 87q47-20 86 5l-41 19-27-12-79 7z"/>
    <path fill="#fff6de" d="M403 103l37-5-17 30-28-4z"/>
    <path fill="#e87b33" d="M421 92l47-7-24 23-22-3z"/>
    <circle cx="411" cy="83" r="9" fill="#fff2c2"/><circle cx="411" cy="83" r="6.8" fill="#112830"/><circle cx="409" cy="81" r="2" fill="white"/>
    <path fill="#103d5a" d="M446 122q32-32 65 21l28 43q-78 3-93-64"/>
    <path fill="#27a4b2" d="M440 123q24-40 66 8l17 30q-37-35-83-38M394 69q28-34 70-5l-32-5z"/>
    <path fill="#1d759a" d="M450 128q39 5 74 47-48-7-74-47"/>
    <path fill="#70d8cc" d="M459 120l20 5-15 2zM474 132l19 6-16 1zM485 147l20 8-18-3z"/>
    <path fill="#082f36" d="M640 117q-57 43-59 122l-73 21h132z"/>
    <path fill="#498d76" d="M602 190q-56-8-61-49 42 5 61 49M584 228q-49 20-72 0 37-22 72 0M610 164q-8-49 25-64-4 40-25 64"/>
  </svg>`;
  return art;
}
