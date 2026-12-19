import {it,expect,vi} from 'vitest';
import {seedState} from '../src/seeds';
import {suggestFirstSteps,goalsNeedingSteps} from '../src/goals/first-steps';
import {nextPiece} from '../src/goals/goals';
import type {ClaudeClient} from '../src/discovery/claude';
const at='2026-12-18T18:00:00Z',now=new Date(at);
it('only offers goals without a next piece and never sensitive ones',()=>{
 const s=seedState(at),need=goalsNeedingSteps(s,now);
 expect(need.length).toBeGreaterThan(3);
 expect(need.every(g=>!g.sensitive&&nextPiece(g,now).source==='none')).toBe(true);
 expect(need.some(g=>g.months.length)).toBe(false);
});
it('sends no private notes, drops unknown goals, and saves nothing',async()=>{
 const s=seedState(at),need=goalsNeedingSteps(s,now),before=JSON.stringify(s.goals);
 const complete=vi.fn(async(_p:boolean,_sys:string,msgs:{content:string}[])=>{
  const input=JSON.parse(msgs[0].content);expect(JSON.stringify(input)).not.toMatch(/DIARY_SECRET/);
  return JSON.stringify({steps:[{goal_id:need[0].id,step:'List three projects for the site.',minutes:15,why:'Builds on the goal.'},{goal_id:'goal-invented',step:'x'},{goal_id:need[0].id,step:'duplicate'}]});});
 const notes=[{path:'Diary/2026-12-01.md',read:async()=>'DIARY_SECRET '+need[0].title}];
 const out=await suggestFirstSteps(s,notes,{complete} as unknown as ClaudeClient,now);
 expect(out).toEqual([{goal_id:need[0].id,goal:need[0].title,step:'List three projects for the site.',minutes:15,why:'Builds on the goal.'}]);
 expect(JSON.stringify(s.goals)).toBe(before);
});
