// Run with node tests/guide-briefing.test.js. No network or account data.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ctx = vm.createContext({ URLSearchParams });
for (const file of ["betting/prop-data", "betting/prop-research", "betting/bet-props", "core/home-screen", "core/guide-picks", "core/guide-briefing"]) {
  vm.runInContext(fs.readFileSync(__dirname + "/../src/" + file + ".js", "utf8"),ctx,{filename:file});
}
const now = Date.parse("2026-12-25T15:00:00Z");
const day = ctx.homeDay(new Date(now));
const stamp = new Date(now - 5000).toISOString();
const date = new Date(now + 3600000).toISOString();
const game = {id:"44",date,home:{id:"1",name:"Home"},away:{id:"2",name:"Away"}};
const player = {id:"77",team:"1",name:"Test Player",lines:Array.from({length:16},(_,i) => [`2026-12-${String(i+9).padStart(2,"0")}`,"A",1,1,32,18+i%9])};
const slate = {generatedAt:stamp,columns:["date","opp","home","starter","min","pts"],games:[game],players:[player]};
const quote = {commence:date,home:"Home",away:"Away",side:"over",line:19.5,market:"points",price:-110,book:"fanatics",player:player.name,lastUpdate:stamp};
const injuries = {teams:new Map([["1",[]]])};
const screen = (change={},extra={}) => ctx.guideRankProps({now,preferred:"Fanatics",slate,injuries,odds:{generatedAt:stamp,props:[{...quote,...change}]},...extra});
const pick = screen()[0];
assert.equal(pick.playerId,"77");
// At even odds the break-even probability is 50%. Check the inclusive cutoff.
const project = ctx.propProjection;
try {
  for (const [probability, count] of [[.5099, 0], [.51, 1], [.52, 1]]) {
    ctx.propProjection = () => ({ mean: 21, probability });
    assert.equal(screen({price:100}).length, count, "Model probability " + probability);
  }
} finally {
  ctx.propProjection = project;
}
assert.match(ctx.propResearchHref(pick),/id=77&player=Test\+Player&market=points&line=19.5&side=over&odds=-110&book=fanatics/);
for (const bad of [{price:-301},{price:0},{commence:"2026-12-24"},{home:"Other"},{lastUpdate:"2026-12-25T10:00:00Z"},{lastUpdate:"tomorrow"},{line:null},{line:22},{player:"Other"},{side:"under"}]) assert.equal(screen(bad).length,0);
assert.equal(screen({}, {blocked:new Set(["44"])}).length,0);
assert.equal(screen({}, {odds:{generatedAt:stamp,props:[]}}).length,0);
assert.equal(screen({}, {injuries:{teams:new Map([["1",[{id:"77",status:"Questionable"}]]])}}).length,0);
assert.equal(screen({}, {odds:{generatedAt:stamp,props:[{...quote,book:"other",price:105},quote]}})[0].book,"fanatics");
const stats = {header:{competitions:[{status:{type:{completed:true}}}]},boxscore:{players:[{statistics:[{labels:["PTS"],athletes:[{athlete:{id:"77"},stats:["21"]}]}]}]}};
assert.equal(ctx.guideGrade(pick,stats),"won");
assert.equal(ctx.guideGrade({...pick,side:"under"},stats),"lost");
assert.equal(ctx.guideGrade(pick,{}),null);
const board = (id,state,score) => ({sport:"nba",league:{label:"NBA"},event:{id,date,competitions:[{status:{type:{state}}}]},
  competitors:["away","home"].map((homeAway,i)=>({homeAway,score:i ? score : 100,team:{id:String(id+i),shortDisplayName:"Team"+(id+i)}}))});
const boards = [board(8,"pre",0),board(2,"in",101),board(4,"in",120)];
const best = ctx.guideGames(boards,[],day)[0];
assert.equal(best.id,"2");
assert.equal(best.href,`#sports/nba/games/${day}/2`);
assert.equal(ctx.guideGames(boards,[{id:"4"}],day)[0].id,"4");
assert.doesNotMatch(ctx.guideGames(boards,[],day,true)[0].title,/100|101/);
assert.equal(vm.runInContext("Object.keys(guideActions).length",ctx),12);
console.log("Guide screening, grading, ranking and spoiler checks passed.");
