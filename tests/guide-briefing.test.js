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
assert.equal(pick.hits,8);
assert.equal(screen({side:"under"})[0].hits,2);
assert.equal(screen({price:-200}).length,1);
const shifted = minutes => new Date(Date.parse(date) + minutes * 60000).toISOString();
for (const gap of [-15,10,15]) assert.equal(screen({commence:shifted(gap)}).length,1);
assert.equal(screen({}, {slate:{...slate,players:[{...player,lines:player.lines.slice(-9)}]}}).length,0);
const incomplete = player.lines.map(r => [...r]);
incomplete.at(-1)[5] = null;
assert.equal(screen({}, {slate:{...slate,players:[{...player,lines:incomplete}]}}).length,0);
assert.match(ctx.propResearchHref(pick),/id=77&player=Test\+Player&market=points&line=19.5&side=over&odds=-110&book=fanatics/);
for (const bad of [{price:-201},{commence:shifted(16)},{commence:"invalid"},{away:"Other"},{price:0},{commence:"2026-12-24"},{home:"Other"},{lastUpdate:"2026-12-25T10:00:00Z"},{lastUpdate:"tomorrow"},{line:null},{line:22},{player:"Other"},{side:"invalid"}]) assert.equal(screen(bad).length,0);
assert.equal(screen({}, {blocked:new Set(["44"])}).length,0);
assert.equal(screen({}, {odds:{generatedAt:stamp,props:[]}}).length,0);
assert.equal(screen({}, {injuries:{teams:new Map([["1",[{id:"77",status:"Questionable"}]]])}}).length,0);
assert.equal(screen({}, {odds:{generatedAt:stamp,props:[{...quote,book:"other",price:-110},quote]}})[0].book,"fanatics");
// Only the last ten appearances count. No projections, minutes or edge gate.
ctx.propProjection = () => { throw Error("Unexpected projection"); };
const players = [7,9,10,9].map((hits,i) => ({
  ...player, id:String(80+i), name:"Player "+i,
  lines:player.lines.map((r,j) => [...r.slice(0,4),12,j >= 16-hits ? 21 : 12])
}));
const props = players.map((p,i) => ({...quote,player:p.name,price:[150,-125,-200,105][i]}));
const rank = rows => screen({}, {slate:{...slate,players},odds:{generatedAt:stamp,props:rows}});
const bestLines = rank([...props,{...props[2],line:21.5,price:200},{...props[1],book:"other",price:-105}]);
assert.deepEqual(Array.from(bestLines,p=>[p.playerId,p.hits,p.odds]),[["82",10,-200],["83",9,105],["81",9,-105]]);
assert.equal(rank(props.slice(0,2)).length,2);
assert.equal(rank([{...props[1],side:"under"},props[1],{...props[1],line:18.5}]).length,1);
assert.equal(screen({}, {now:Date.parse(date)}).length,0);
assert.equal(screen({manual:true,playerId:"77",gameDate:day,createdAt:stamp}).length,1);
// Each ranked row opens the quoted line, even if the top pick hasn't changed.
ctx.element = (tag, cls, text) => ({
  tag, cls, text, dataset:{}, children:[], setAttribute(){}, append(...children){ this.children.push(...children); }
});
for (const count of [1,2,3]) {
  const panel = ctx.guidePropFeature(bestLines.slice(0,count));
  const links = panel.children.slice(1);
  assert.equal(links.length,count);
  links.forEach((link,i) => {
    assert.equal(link.href,ctx.propResearchHref(bestLines[i]));
    assert.equal(link.children[1].children[0].text,bestLines[i].hits*10+"%");
    assert.equal(link.children[1].children[1].text,bestLines[i].hits+"/10");
  });
}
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
