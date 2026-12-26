import {sample} from "../games/birdCards.ts";
import {portrait} from "./companionView.ts";
import {tableTools,markerEditor,payEggs} from "./tableTools.ts";
import { publicBoard, isPilot, pilotStatus, publish, type PublicBoard } from "./tableLink.ts";
// Ekran Przewodnika (#/guide/<gra>): obrazek gry, jeden krok na karcie, odpowiedzi pod kciukiem.
import type { GuideOption, GuideSlot, GuideSpec, GuideStep } from "../games/guideTypes.ts";
import * as G from "./guide.ts";
import type { GuideState } from "./guide.ts";
import { icon, scene } from "./guideArt.ts";
import { h } from "./dom.ts";
import type { App } from "./main.ts";

export function guideView(app: App): HTMLElement {
  const { spec, state } = app.ui.guide!;
  if(!state || !spec.team || state.pos.vars.basic) closeTable();
  else if((tv && !tv.closed)||isPilot()) updateTable(spec,state);
  if(app.ui.guide!.lesson) return lessonView(app,spec,app.ui.guide!.lesson);
  if (!state) return startView(app, spec);
  return state.end ? endView(app, spec, state) : stepView(app, spec, state);
}

/** Kafelek gry na stronie głównej. */
export function guideTile(spec: GuideSpec): HTMLElement {
  const { min, max } = spec.players;
  return h(
    "a",
    { class: `g-tile g-${spec.theme}`, href: `#/guide/${spec.id}`, "data-guide": spec.id },
    scene(spec.theme),
    h("div", { class: "g-tile-text" }, h("b", null, spec.title), h("span", null, `${min}–${max} graczy`)),
  );
}

function shell(app: App, spec: GuideSpec, top: Node | null, body: (Node | null)[], dock: (Node | null)[], place?: string, table: Node | null = null): HTMLElement {
  return h(
    "main",
    { class: `guide g-${spec.theme} ${place ? `at-${place}` : ""} ${table ? "wide" : ""}` },
    scene(place ?? spec.theme),
    h(
      "header",
      { class: "g-top" },
      h("a", { class: "g-round", href: "#/", "aria-label": "Wstecz" }, "←"),
      top,
      spec.id==="wingspan" && app.ui.guide?.state && !app.ui.guide.lesson ? h("button",{class:"g-chip",type:"button",onclick:()=>{
        const state=app.ui.guide!.state!;
        const box=h("dialog",{class:"mode-dialog","aria-labelledby":"mode-title"},h("h2",{id:"mode-title"},state.pos.vars.basic?"Prowadź rozgrywkę":"Asystent przy stole"),
          h("p",null,state.pos.vars.basic?"Telefon podpowiada kolejne kroki i wskazuje, kto teraz gra.":isPilot()?"Plansze aktualizują się przez Wi-Fi. Zostaw tę kartę otwartą.":"Po przygotowaniu gry wybierz „Okno TV”. Przenieś je na drugi ekran komputera, żeby wszyscy widzieli plansze."),
          h("button",{class:"btn accent wide",onclick:()=>box.close()},"Wróć do partii"),
          !state.end && state.pos.step===spec.turnStart ?
            h("button",{class:"btn wide","data-testid":"switch-guide",onclick:()=>{
              box.close(); app.setGuide(G.switchGuidance(spec,state));
            }},state.pos.vars.basic?"Włącz asystenta przy stole":"Przejdź do prowadzenia tur") :
            !state.end ? h("p",null,"Tryb możesz zmienić na początku tury.") : null,
          !state.end && state.pos.step===spec.turnStart ? h("p",null,"Tura i zapisane plansze zostają. Ruchy w trybie uproszczonym nie aktualizują kart ani punktów. Po powrocie sprawdź plansze.") : null,
          h("button",{class:"btn wide",onclick:()=>{box.close();beginLesson(app,spec);}},"Przećwicz turę bez zapisu"),
          h("a",{class:"btn wide",href:"#/companion",onclick:()=>box.close()},"Otwórz dziennik PC"),
          h("button",{class:"btn wide restart",onclick:()=>{
            if(!window.confirm("Zakończyć bieżącą partię przy stole i usunąć jej zapis?")) return;
            box.close(); app.newGuide();
          }},"Nowa partia i wybór trybu"));
        box.onclose=()=>box.remove();
        document.body.append(box);box.showModal();
      }},"Tryb") : null,
      app.ui.updateReady ? h("button", { type: "button", class: "g-chip", onclick: () => app.applyUpdate() }, "Aktualizuj") : null,
    ),
    h("div", { class: "g-body" }, body),
    h("div", { class: "g-dock" }, dock),
    table,
  );
}

const btn = (label: string, run: () => void, attrs: Record<string, unknown> = {}, ic?: string, sub?: string): HTMLElement =>
  h("button", { type: "button", onclick: run, ...attrs, class: `g-btn ${attrs.class ?? ""}` }, ic ? icon(ic) : null, h("span", null, label, sub ? h("small", null, sub) : null));

const avatar = (name: string, i: number): HTMLElement => h("span", { class: `g-avatar p${i}`, "aria-hidden": "true" }, name.trim().charAt(0).toUpperCase());

// ---------- początek ----------

function beginLesson(app:App,spec:GuideSpec){
  const g=app.ui.guide!;
  g.lesson=G.startGuide(spec,g.names,g.choice,true);
  if(spec.team) g.lesson.pos.vars.basic=1;
  app.render();
}

function lessonView(app:App,spec:GuideSpec,s:GuideState){
  const g=app.ui.guide!;
  const update=(next?:GuideState)=>{
    g.lesson=next;
    app.render();
    window.scrollTo(0,0);
  };
  const finished=!!s.end || s.pos.turn>0;
  const next= s.end ? "Koniec gry" : spec.simultaneous ? "Następna runda" :
    spec.rounds && s.pos.step===spec.rounds.start ? "Rozliczenie rundy" :
    "Następna tura · "+s.players[G.currentPlayer(spec,s)];
  const step=finished?null:G.currentStep(spec,s);
  const go:Go=o=>update(G.advance(spec,s,o));
  return shell(app,spec,h("strong",null,"Próba bez zapisu"),[
    h("div",{class:"g-hero"},h("h1",null,spec.title),h("p",null,spec.stages.map(x=>x.label).join(" → "))),
    step ? stepCard(step,s.pos.step,go) : h("section",{class:"g-card"},icon("star","g-medal"),
      h("h2",null,next),h("p",null,"Próba zakończona. Twoja partia pozostała bez zmian.")),
    h("div",{class:"practice-options"},step ? step.options.map(o=>btn(o.label,()=>go(o),{"data-practice":o.go},o.icon,o.sub)) :
      btn("Przećwicz jeszcze raz",()=>beginLesson(app,spec),{class:"main"})),
    h("section",{class:"g-card left learn-rules"},h("h2",null,"Zasady w skrócie"),
      G.rulesFor(spec,s).map(r=>h("details",null,h("summary",null,r.title),h("ul",null,r.lines.map(l=>h("li",null,l))))))
  ],[
    s.trail.length ? btn("↶ Cofnij krok",()=>update(G.back(spec,s))) : null,
    btn(g.state?"Wróć do partii":"Wróć do wyboru trybu",()=>update(),{class:"main","data-testid":"lesson-exit"})
  ],step?.scene);
}

function startView(app: App, spec: GuideSpec): HTMLElement {
  const g = app.ui.guide!;
  const rerender = () => app.render();
  return shell(
    app,
    spec,
    null,
    [
      h("div", { class: "g-hero" }, h("h1", null, spec.title), h("p", null, spec.subtitle)),
      h("section",{class:"g-card left mode-select"},h("h2",null,"Jak chcesz grać?"),
        h("button",{type:"button","data-testid":"lesson-start",onclick:()=>beginLesson(app,spec)},
          h("b",null,"Naucz mnie gry →"),h("span",null,"Przećwicz turę i sprawdź zasady bez zapisywania partii.")),
        spec.team ? [
        ...[true,false].map(basic=>h("button",{type:"button","aria-pressed":String(!!g.basic===basic),onclick:()=>{g.basic=basic;rerender();}},
          h("b",null,basic?"Prowadź rozgrywkę":"Asystent przy stole"),
          h("span",null,basic?"Telefon podpowiada kolejne kroki i przekazuje turę.":isPilot()?"Telefon steruje, a ekran stołu pokazuje plansze i punkty.":"Plansze, moce i punkty za ptaki i cele. Okno TV na drugim ekranie komputera."))),
        h("a",{href:"#/companion"},"Gram na PC · osobny dziennik →")] :
        h("p",{class:"g-note"},"Żeby rozpocząć partię z prowadzeniem tur, wybierz graczy poniżej.")),
      h(
        "section",
        { class: "g-card left" },
        h("h2", null, "Kto gra?"),
        h("p", { class: "g-note" }, spec.firstPlayerHint),
        g.names.map((name, i) =>
          h(
            "div",
            { class: "g-player" },
            avatar(name || String(i + 1), i),
            h("input", { type: "text", value: name, placeholder: `Gracz ${i + 1}`, maxlength: "24", "aria-label": `Imię gracza ${i + 1}`, oninput: (e: Event) => { g.names[i] = (e.target as HTMLInputElement).value; } }),
            g.names.length > spec.players.min ? h("button", { type: "button", class: "g-x", "aria-label": `Usuń gracza ${i + 1}`, onclick: () => { g.names.splice(i, 1); rerender(); } }, "✕") : null,
          ),
        ),
        g.names.length < spec.players.max ? h("button", { type: "button", class: "g-link", "data-testid": "guide-add", onclick: () => { g.names.push(""); rerender(); } }, "+ Dodaj gracza") : null,
        h("h2", null, spec.choice.label),
        h(
          "div",
          { class: "g-choice", role: "radiogroup", "aria-label": spec.choice.label },
          spec.choice.options.map((o) =>
            h("button", { type: "button", role: "radio", "data-choice": o.value, "aria-checked": String(g.choice === o.value), onclick: () => { g.choice = o.value; rerender(); } }, h("b", null, o.label), h("span", null, o.hint)),
          ),
        ),
      ),
    ],
    [btn("Rozkładamy grę", () => app.startGuide(false), { class: "main", "data-testid": "guide-start" }), h("div", { class: "g-tools" }, h("button", { type: "button", "data-testid": "guide-skip-setup", onclick: () => app.startGuide(true) }, "Gra już rozłożona, od razu gramy"))],
  );
}

// ---------- krok ----------

type Go = (o: GuideOption) => void;

function slotsRow(slots: GuideSlot[], go: Go): HTMLElement {
  return h(
    "div",
    { class: "g-slots", style: `--n:${slots.length}` },
    slots.map((x, i) => {
      const known=x.kind==="bird"?sample.find(b=>b.name===x.name):undefined;
      const body = [known?portrait(known):icon(x.icon), h("b", {class:x.bonus?"slot-total":""}, x.label,x.bonus?" +"+x.bonus:null), x.extra ? h("i", null, "+") : null, x.order ? h("em", null, x.order) : null];
      const attrs = { class: `g-slot ${x.activating?"activating":""} ${x.kind} ${x.power ? `pow-${x.power}` : ""}`, "data-slot": i };
      return x.tap ? h("button", { ...attrs, type: "button", "aria-label": `${x.name}. ${x.tap.label}`, onclick: () => go(x.tap!) }, body) : h("span", { ...attrs, "aria-hidden": "true" }, body);
    }),
  );
}

/** Pas planszy: cały jest przyciskiem, a ptaki na nim można dotknąć osobno. */
function panel(o: Omit<GuideOption, "go"> & { go?: string }, go: Go): HTMLElement {
  const text = [o.icon ? icon(o.icon) : null, h("span", null, h("small", null, o.label), h("b", null, o.sub))];
  return h(
    "div",
    { class: `g-panel t-${o.tone} ${o.slots ? "" : "bare"}` },
    o.go ? h("button", { type: "button", class: "g-panel-go", "data-go": o.go, "data-tone": o.tone, onclick: () => go(o as GuideOption) }, text) : h("div", { class: "g-panel-go" }, text),
    o.slots ? slotsRow(o.slots, go) : null,
  );
}

import { progress } from "../engine/progress.ts";
export function goalCalculator(goal:NonNullable<GuideStep["calculator"]>) {
  const result=h("output",{"aria-live":"polite"});
  const input=h("input",{type:"number",inputMode:"numeric",min:0,step:1,placeholder:"0",style:"width:6em;min-height:44px;font-size:1rem"});
  input.oninput=()=>{
    const n=input.valueAsNumber;
    if(!Number.isSafeInteger(n)||n<0){
      result.textContent=input.value || input.validity.badInput?"Wpisz liczbę całkowitą od zera.":"";
      return;
    }
    const p=progress(n,goal.tiers);
    result.textContent=p.points+" "+goal.unit+(p.next?" · Do "+p.nextPoints+" "+goal.unit+" brakuje "+p.missing:" · Najwyższy próg");
  };
  return h("details",null,h("summary",null,"Sprawdź punkty"),h("label",null,goal.label+" ",input),h("div",null,result));
}

function stepCard(step: GuideStep, id: string, go: Go): HTMLElement {
  const lines = step.lines ?? [];
  const gains = step.gains;
  return h(
    "section",
    { class: `g-card ${lines.length > 3 ? "long" : ""}`, role: "status", "data-testid": "guide-step", "data-step": id },
    icon(step.icon, "g-medal"),
    h("h2", null, step.title),
    gains ? h("div", { class: "g-gains", "aria-hidden": "true" }, Array.from({ length: gains.n }, () => icon(gains.icon))) : null,
    step.calculator ? goalCalculator(step.calculator) : null,
    step.row ? slotsRow(step.row, go) : null,
    step.offers?.map((l) => h("p", { class: "g-offer" }, h("b", null, "Możesz"), h("span", null, l))),
    lines.length === 1 ? h("p", { class: "g-line" }, lines[0]) : lines.length ? h("ol", null, lines.map((l) => h("li", null, l))) : null,
    step.note ? h("p", { class: "g-note" }, step.note) : null,
    step.alert ? h("p", { class: "g-alert" }, icon("p_pink"), h("span", null, step.alert)) : null,
    step.danger ? h("p", { class: "g-danger" }, step.danger) : null,
  );
}

/** Wszyscy gracze jak w grze: czyja tura, ile punktów, a po dotknięciu plansza tej osoby. */
function teamBar(app: App, spec: GuideSpec, s: GuideState, now: number | null): HTMLElement {
  const c = G.context(spec, s);
  return h(
    "div",
    { class: "g-team" },
    s.players.map((name, p) => {
      const points = spec.team!.points(c, p);
      return h("button", { type: "button", class: p === now ? "on" : "", "data-peek": p, "aria-label": `Plansza: ${name}, punkty: ${points}`, onclick: () => app.guidePeek(p) }, avatar(name, p), h("b", null, points));
    }),
  );
}

/** Duży ekran (komputer, telewizor): plansze wszystkich naraz. Na telefonie ukryte. */
function tableView(app: App, spec: GuideSpec, s: GuideState, now: number | null): HTMLElement {
  const c = G.context(spec, s);
  const go: Go = (o) => app.setGuide(G.advance(spec, s, o));
  return h(
    "aside",
    { class: `g-table c${Math.min(3, Math.ceil(s.players.length / 2))}`, "aria-label": "Plansze wszystkich graczy" },
    s.players.map((name, p) =>
      h(
        "section",
        { class: p === now ? "on" : "" },
        h("div", { class: "g-peek" }, avatar(name, p), h("h2", null, name), h("b", null, icon("star"), spec.team!.points(c, p))),
        h("div", { class: "g-panels" }, spec.team!.board(c, p).map((o) => panel(o, go))),
      ),
    ),
  );
}

function peekSheet(app: App, spec: GuideSpec, s: GuideState, p: number): HTMLElement {
  const close = () => app.guidePeek(null);
  const c = G.context(spec, s);
  const go: Go = (o) => app.setGuide(G.advance(spec, s, o));
  return sheet(spec, close, `Plansza: ${s.players[p]}`, [
    h("div", { class: "g-peek" }, avatar(s.players[p], p), h("h2", null, s.players[p]), h("b", { "data-testid": "guide-peek-points" }, icon("star"), spec.team!.points(c, p))),
    h("div", { class: "g-panels" }, spec.team!.board(c, p).map((o) => panel(o, go))),
    h("p", { class: "g-note" }, spec.team!.note),
  ]);
}

function stepView(app: App, spec: GuideSpec, s: GuideState): HTMLElement {
  const g = app.ui.guide!;
  const step = G.currentStep(spec, s);
  const player = G.currentPlayer(spec, s);
  const stage = spec.stages.findIndex((x) => x.id === step.stage);
  const everyone = !!step.everyone || !!spec.simultaneous || !!spec.rounds && s.pos.step === spec.rounds.start;
  const setup = step.stage ? null : G.setupProgress(spec, s);
  const status = step.stage ? G.statusFor(spec, s) : [];
  // Rundy o różnej długości: kropki to kostki akcji, jak na planszy.
  const c = G.context(spec, s);
  const cubes = Array.isArray(spec.rounds?.turnsEach) ? spec.rounds.turnsEach : null;
  const each = cubes?.[c.round] ?? 0;
  const steps = setup ? setup.of : cubes ? (everyone ? 0 : each) : spec.stages.length;
  const at = setup ? setup.at - 1 : cubes ? each - c.left : stage;
  const top = h(
    "div",
    { class: "g-who", "data-testid": "guide-player" },
    step.stage && !everyone && s.players.length > 1 ? avatar(s.players[player], player) : null,
    h("div", null, h("b", null, setup ? "Przygotowanie" : spec.simultaneous ? `Runda ${s.pos.turn + 1} z ${spec.simultaneous}` : everyone ? "Wszyscy razem" : s.players.length > 1 ? s.players[player] : `Tura ${s.pos.turn + 1}`), h("span", null, setup ? `Krok ${setup.at} z ${setup.of}` : cubes && !everyone ? `Runda ${c.round + 1} z ${cubes.length} · zostało: ${c.left}` : spec.stages[stage].label)),
  );
  const commit:Go=o=>app.setGuide(G.advance(spec,s,o));
  const run:Go=o=>{
    if(spec.id==="wingspan" && ["place","power"].includes(s.pos.step) && ["next","white"].includes(o.go)){
      payEggs(c,o,commit);
    } else commit(o);
  };
  const assist=!!spec.team && !s.pos.vars.basic && !setup;
  const remote=!!(assist && (isPilot() || (tv && !tv.closed)));
  const panels = step.options.some((o) => o.tone);
  const pics = step.options.length > 2;
  return h(
    "div",
    null,
    shell(
      app,
      spec,
      top,
      [
        assist && !remote ? teamBar(app, spec, s, everyone ? null : player) : null,
        h("div", { class: `g-dots ${cubes && !setup ? "cubes" : ""}`, "aria-hidden": "true" }, Array.from({ length: steps }, (_, i) => h("i", { class: i === at ? "on" : i < at ? "done" : "" }))),
        G.lastRound(s) ? h("p", { class: "g-banner" }, spec.end.kind === "score" ? "Ostatnie tury!" : "Ostatnia runda!") : null,
        panels
          ? h("section", { class: "g-ask", "data-testid": "guide-step", "data-step": s.pos.step }, h("h2", null, step.title), step.note ? h("p", null, step.note) : null, h("div", { class: "g-panels" }, step.options.map((o) => panel(remote?{...o,slots:undefined}:o, run))))
          : stepCard(step, s.pos.step, run),
        assist && spec.id==="wingspan" && s.pos.step==="fix" ? markerEditor(c,run) : null,
        assist && !step.resolving && spec.id==="wingspan" && ["turn","las","laka","woda","place"].includes(s.pos.step) ? tableTools(c,s.pos.step,run) : null,
        step.rules ? h("div", { class: "g-topics" }, G.rulesFor(spec, s).map((r) => h("button", { type: "button", "data-topic": r.title, onclick: () => app.guideSheet(r.title) }, icon(r.icon), r.title))) : null,
        remote && s.pos.step===spec.turnStart ? h("details",{class:"pilot-boards"},
          h("summary",null,"Plansze graczy i korekta"),teamBar(app,spec,s,player)) : null,
        status.length ? h("ul", { class: `g-status n${status.length}`, "aria-label": "Ile zostało" }, status.map((x) => h("li", { class: x.low ? "low" : "", title: x.label }, icon(x.icon), h("b", null, x.value), h("span", null, x.label)))) : null,
      ],
      [
        panels ? null : h(
          "div",
          { class: `g-options ${step.pad ? "pad" : pics ? "pics" : ""}`, style: step.pad ? `--n:${step.pad}` : "" },
          // Przy pytaniu zostaje odpowiedź, a kto gra dalej, jest pod nią mniejszym drukiem.
          step.options.map((o, i) => {
            const next = !step.pad && (o.go === "next" || o.go === "last") ? G.nextLabel(spec, s, o) : "";
            const asked = step.options.length > 1;
            return btn(next && !asked ? next : o.label, () => run(o), { class: i === 0 && !step.pad && !pics ? "main" : "", "data-go": o.go, ...(step.pad ? { "data-num": o.label } : {}) }, o.icon, asked ? step.resolving ? o.sub : next || o.sub : "");
          }),
        ),
        h(
          "div",
          { class: "g-tools" },
          h("button", { type: "button", "data-testid": "guide-back", disabled: !s.trail.length, onclick: () => app.setGuide(G.back(spec, s)) }, "↶ Cofnij"),
          assist && isPilot() ? pilotStatus() : assist ? h("button",{type:"button","data-testid":"guide-tv",onclick:()=>{
            if(remote) closeTable();
            else {
              tv=window.open("","_blank","popup,width=1240,height=800");
              if(!tv){app.toast("Zezwól na otwarcie okna TV w przeglądarce.");return;}
              tv.document.title="Stół · "+spec.title;
              document.querySelectorAll('style,link[rel="stylesheet"]').forEach(el=>tv!.document.head.appendChild(el.cloneNode(true)));
              const opened=tv;
              tv.addEventListener("pagehide",()=>{if(tv===opened){tv=null;app.render();}});
            }
            app.render();
          }},remote?"Odłącz TV":"Okno TV") : null,
          setup
            ? h("button", { type: "button", "data-testid": "guide-skip", onclick: () => app.setGuide(G.advance(spec, s, { go: spec.rounds?.start ?? spec.turnStart })) }, "Pomiń")
            : [
                h("button", { type: "button", "data-testid": "guide-rules", onclick: () => app.guideSheet("") }, "Zasady"),
                G.lastRound(s) || (spec.end.kind === "score" && !spec.end.button) ? null : h("button", { type: "button", "data-testid": "guide-end", onclick: () => app.setGuide(G.openEnd(s)) }, spec.end.kind === "coop" ? "Koniec gry?" : spec.end.button),
              ],
        ),
      ],
      step.scene,
      assist && !remote ? tableView(app, spec, s, everyone ? null : player) : null,
    ),
    g.sheet === null ? null : rulesSheet(app, spec, s, g.sheet),
    g.peek === null || !spec.team ? null : peekSheet(app, spec, s, g.peek),
  );
}

function sheet(spec: GuideSpec, close: () => void, label: string, body: (Node | null)[]): HTMLElement {
  return h(
    "div",
    { class: `g-backdrop g-${spec.theme}`, onclick: (e: Event) => { if (e.target === e.currentTarget) close(); }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Escape") close(); } },
    h("div", { class: "g-sheet", role: "dialog", "aria-modal": "true", "aria-label": label, "data-testid": "guide-sheet" }, body, btn("Zamknij", close, { class: "main", "data-testid": "guide-sheet-close" })),
  );
}

function rulesSheet(app: App, spec: GuideSpec, s: GuideState, open: string): HTMLElement {
  const all = G.rulesFor(spec, s);
  const shown = open ? all.filter((r) => r.title === open) : all;
  return sheet(spec, () => app.guideSheet(null), open || "Zasady w skrócie", shown.map((r) => h("details", { open: !!open }, h("summary", null, icon(r.icon), r.title), h("ul", null, r.lines.map((l) => h("li", null, l))))));
}

// ---------- koniec gry ----------

function endView(app: App, spec: GuideSpec, s: GuideState): HTMLElement {
  const set = (next: GuideState) => () => app.setGuide(next);
  const end = spec.end;
  const list = (items: string[]) => h("ul", null, items.map((l) => h("li", null, l)));
  const tools = (label: string) => h("div", { class: "g-tools" }, h("button", { type: "button", "data-testid": "guide-back", onclick: set(G.back(spec, s)) }, label));
  if (s.end === "open" && end.kind === "coop") {
    return shell(
      app,
      spec,
      null,
      [
        h("section", { class: "g-card" }, icon("crown", "g-medal"), h("h2", null, "Wygrana: oba warunki"), list(end.win)),
        h("section", { class: "g-card plain" }, h("h2", null, "Przegrana: wystarczy jeden"), list(end.lose)),
      ],
      [h("div", { class: "g-options" }, btn("Wygraliśmy!", set(G.setEnd(s, "win")), { class: "main", "data-testid": "guide-win" }), btn("Przegraliśmy", set(G.setEnd(s, "lose")), { "data-testid": "guide-lose" })), tools("↶ Gramy dalej")],
    );
  }
  if (end.kind === "score") {
    const c = G.context(spec, s);
    if (!G.lastRound(s)) {
      return shell(app, spec, null, [h("section", { class: "g-card" }, icon("flag", "g-medal"), h("h2", null, end.question), end.lines!(c).map((l) => h("p", { class: "g-line" }, l)))], [
        h("div", { class: "g-options" }, btn("Tak, ostatnie tury", set(G.playLastRound(s, spec)), { class: "main", "data-testid": "guide-last" })),
        tools("↶ Jeszcze nie"),
      ]);
    }
    const note = c.v("basic") ? "Wpiszcie punkty za ptaki i cele w arkuszu." : end.note(c);
    return shell(app, spec, null, [h("section", { class: "g-card" }, icon("star", "g-medal"), h("h2", null, c.v("basic")?"Punktacja":end.title), h("ol", null, end.score(c).map((l) => h("li", null, l))), note ? h("p", { class: "g-note" }, note) : null)], [
      btn("Policz punkty", () => app.scoreGuide(), { class: "main", "data-testid": "guide-score" }),
      h("div", { class: "g-tools" }, h("button", { type: "button", "data-testid": "guide-back", onclick: set(G.back(spec, s)) }, "↶ Cofnij"), h("button", { type: "button", "data-testid": "guide-new", onclick: () => app.newGuide() }, "Nowa gra")),
    ]);
  }
  if (s.end === "open" && end.kind === "race") {
    const rivals = G.contenders(spec, s);
    if (!G.lastRound(s) && rivals === s.players) {
      return shell(app, spec, null, [h("section", { class: "g-card" }, icon("flag", "g-medal"), h("h2", null, end.question), h("p", { class: "g-line" }, end.lines[0]))], [
        h("div", { class: "g-options" }, btn("Tak, dogrywamy rundę", set(G.playLastRound(s)), { class: "main", "data-testid": "guide-last" })),
        tools("↶ Jeszcze nie"),
      ]);
    }
    return shell(
      app,
      spec,
      null,
      [
        h(
          "section",
          { class: "g-card" },
          icon("crown", "g-medal"),
          h("h2", null, end.pick),
          h("div", { class: "g-pick" }, rivals.map((p, i) => h("button", { type: "button", "aria-pressed": String(s.winners.includes(i)), "data-winner": i, onclick: set(G.toggleWinner(s, i)) }, avatar(p, i), p))),
          h("p", { class: "g-note" }, rivals === s.players ? end.tie : end.rival!.tie),
        ),
      ],
      [btn("Ogłoś wynik!", set({ ...s, end: "win" }), { class: "main", "data-testid": "guide-announce", disabled: !s.winners.length }), tools("↶ Cofnij")],
    );
  }
  const won = s.end === "win";
  const reason = won ? null : G.lostReason(spec, s);
  const names = end.kind === "race" ? G.contenders(spec, s).filter((_, i) => s.winners.includes(i)) : s.players;
  const count = end.kind === "coop" ? (won ? end.winCount : end.loseCount) : null;
  const change = (d: number) => () => app.setGuide(G.setCount(spec, s, s.count + d));
  return shell(
    app,
    spec,
    null,
    [
      h(
        "section",
        { class: "g-card", role: "status", "data-testid": "guide-result" },
        icon(won ? "crown" : "orc", "g-medal"),
        h("h2", null, !won ? "Klęska" : names.length > 1 && end.kind === "race" ? "Remis!" : end.kind === "race" ? "Wygrywa" : "Zwycięstwo!"),
        reason ? h("p", { class: "g-line" }, reason) : null,
        h("p", { class: "g-names" }, names.join(", ")),
        count
          ? [
              h("p", { class: "g-line" }, count.label),
              h("div", { class: "g-count" }, h("button", { type: "button", "aria-label": "Mniej", onclick: change(-1) }, "−"), h("b", { "data-testid": "guide-count" }, s.count), h("button", { type: "button", "aria-label": "Więcej", onclick: change(1) }, "+")),
            ]
          : null,
        end.kind === "coop" ? h("p", { class: "g-note" }, end.note) : null,
      ),
    ],
    [btn("Nowa gra", () => app.newGuide(), { class: "main", "data-testid": "guide-new" }), tools("↶ Cofnij")],
  );
}

let tv:Window|null=null;
export function closeTable(){
  if(isPilot())publish(null);
  const opened=tv;
  tv=null;
  if(opened && !opened.closed) opened.close();
}
function updateTable(spec:GuideSpec,s:GuideState){
  if(!spec.team) return;
  const board=publicBoard(spec,s);
  if(isPilot()){publish(board);return;}
  if(!tv || tv.closed)return;
  try { if(tv.location.href!=="about:blank"){tv=null;return;} tv.document.body.replaceChildren(renderTable(board)); } catch { tv=null; }
}

export function renderTable(board:PublicBoard){
  const active=board.now!==null && board.activeTone
    ? board.players[board.now]?.rows.find(row=>row.tone===board.activeTone) : undefined;
  const sequence=active?.slots?.flatMap((slot,i)=>slot.order ? [{order:slot.order,field:i+1}] : [])
    .sort((a,b)=>a.order-b.order).map(x=>x.field) ?? [];
  const cards=board.players.map(({name,points,rows},p)=>h("section",{class:p===board.now?"active":""},
    h("header",null,avatar(name,p),h("b",null,name),h("strong",null,points+" pkt")),
    rows.map(o=>{
      const row=panel(o,()=>{});
      if(o===active) row.classList.add("acting");
      return row;
    })));
  const track=board.left===null?null:h("div",{class:"tv-cubes"},
    h("span",null,"Pozostałe ruchy · "+board.left),
    Array.from({length:Math.min(8,board.left)},()=>h("i")));
  return h("main",{class:"guide g-birds tv-screen"},
    h("header",null,h("span",null,board.title),h("strong",null,board.heading),h("span",null,board.step)),
    track,
    h("div",{class:"tv-boards",style:"--cols:"+Math.max(2,Math.ceil(cards.length/2))},cards),
    h("footer",null,active ? h("strong",null,active.label+" · "+(sequence.length ?
      "Brązowe moce · "+sequence.map(i=>"pole "+i).join(" → ") : "Bez brązowych mocy")) : board.note,
      board.reaction ? h("span",{class:"tv-reaction"},board.reaction) : null));
}
